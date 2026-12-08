// Identity writes.
//
// MVP: only `_updateUserRole`. User rows are created/linked on first
// Supabase sign-in (see src/lib/auth/auth-link.ts); invites come next.
//
// Self-lockout protection: an admin cannot change their own role. The check
// is at the module boundary — if an admin demotes themselves and they're the
// only admin, nobody can promote them back. Better to make them ask another
// admin.

"use server";

import { revalidatePath } from "next/cache";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { inviteExpiry, isInvitePending } from "@/lib/auth/invites";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	APP_MODULES,
	type CreateInviteInput,
	createInviteSchema,
	revokeInviteSchema,
	type SetModuleGrantsInput,
	setModuleGrantsSchema,
	type UpdateUserRoleInput,
	updateUserRoleSchema,
} from "./schema";

// ─── Internal helpers ───────────────────────────────────────────────────────

export async function _updateUserRole(
	user: AppUser,
	input: unknown,
): Promise<{ id: string; changed: boolean }> {
	requirePermission(user, "user.role_change");
	const parsed: UpdateUserRoleInput = updateUserRoleSchema.parse(input);

	if (parsed.userId === user.id) {
		throw new ValidationError(
			"You cannot change your own role. Ask another admin to make the change.",
			[{ path: ["userId"], message: "Cannot target self" }],
		);
	}

	const target = await db.user.findFirst({
		where: { id: parsed.userId, deletedAt: null },
		select: { id: true, role: true, email: true },
	});
	if (!target) throw new NotFoundError("User", parsed.userId);

	// No-op if the role is already what we'd set it to — skip both the DB
	// write and the audit entry. Keeps the audit log signal-rich.
	if (target.role === parsed.newRole) {
		return { id: target.id, changed: false };
	}

	return db.$transaction(async (tx) => {
		const row = await tx.user.update({
			where: { id: parsed.userId },
			data: { role: parsed.newRole },
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "user.role_changed",
				entityType: "User",
				entityId: parsed.userId,
				metadata: {
					fromRole: target.role,
					toRole: parsed.newRole,
					email: target.email,
				},
			},
			tx,
		);

		return { id: row.id, changed: true };
	});
}

/**
 * Replace a user's module grants with the given levels ("none" removes).
 * Admin-only (gated on `user.role_change`, same as role changes). Writes one
 * audit entry listing what changed; no entry when nothing changed.
 */
export async function _setModuleGrants(
	user: AppUser,
	input: unknown,
): Promise<{ id: string; changed: boolean }> {
	requirePermission(user, "user.role_change");
	const parsed: SetModuleGrantsInput = setModuleGrantsSchema.parse(input);

	const target = await db.user.findFirst({
		where: { id: parsed.userId, deletedAt: null },
		select: {
			id: true,
			email: true,
			moduleGrants: { select: { module: true, level: true } },
		},
	});
	if (!target) throw new NotFoundError("User", parsed.userId);

	const before = Object.fromEntries(
		target.moduleGrants.map((g) => [g.module, g.level]),
	) as Record<string, string>;
	const changes = APP_MODULES.flatMap((module) => {
		const from = before[module] ?? "none";
		const to = parsed.grants[module];
		return from === to ? [] : [{ module, from, to }];
	});
	if (changes.length === 0) return { id: target.id, changed: false };

	await db.$transaction(async (tx) => {
		for (const { module, to } of changes) {
			if (to === "none") {
				await tx.moduleGrant.deleteMany({
					where: { userId: target.id, module },
				});
			} else {
				await tx.moduleGrant.upsert({
					where: { userId_module: { userId: target.id, module } },
					create: { userId: target.id, module, level: to },
					update: { level: to },
				});
			}
		}
		await audit(
			{
				actorUserId: user.id,
				action: "user.grants_changed",
				entityType: "User",
				entityId: target.id,
				metadata: { email: target.email, changes },
			},
			tx,
		);
	});
	return { id: target.id, changed: true };
}

/**
 * Invite someone to a leader-app role. They join by signing in with this
 * email; their account is created with the invited role (provision-user.ts).
 * A newer invite for the same email replaces any pending one.
 */
export async function _createInvite(
	user: AppUser,
	input: unknown,
	now: Date = new Date(),
): Promise<{ id: string }> {
	requirePermission(user, "user.invite");
	const parsed: CreateInviteInput = createInviteSchema.parse(input);

	const existing = await db.user.findFirst({
		where: { email: { equals: parsed.email, mode: "insensitive" } },
		select: { id: true },
	});
	if (existing) {
		throw new ConflictError(
			"That email already has an account. Change their role on this page instead.",
		);
	}

	return db.$transaction(async (tx) => {
		// Only one live invite per email.
		await tx.invite.updateMany({
			where: { email: parsed.email, acceptedAt: null, revokedAt: null },
			data: { revokedAt: now },
		});
		const invite = await tx.invite.create({
			data: {
				email: parsed.email,
				role: parsed.role,
				invitedByUserId: user.id,
				expiresAt: inviteExpiry(now),
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "user.invited",
				entityType: "Invite",
				entityId: invite.id,
				metadata: { email: parsed.email, role: parsed.role },
			},
			tx,
		);
		return invite;
	});
}

export async function _revokeInvite(
	user: AppUser,
	input: unknown,
	now: Date = new Date(),
): Promise<{ id: string }> {
	requirePermission(user, "user.invite");
	const { inviteId } = revokeInviteSchema.parse(input);
	const invite = await db.invite.findUnique({ where: { id: inviteId } });
	if (!invite || !isInvitePending(invite, now)) {
		throw new NotFoundError("Invite", inviteId);
	}
	await db.$transaction(async (tx) => {
		await tx.invite.update({
			where: { id: inviteId },
			data: { revokedAt: now },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "user.invite_revoked",
				entityType: "Invite",
				entityId: inviteId,
				metadata: { email: invite.email },
			},
			tx,
		);
	});
	return { id: inviteId };
}

// ─── Server action wrappers ─────────────────────────────────────────────────

function stringField(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

export async function updateUserRoleFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _updateUserRole(user, {
		userId: stringField(formData, "userId"),
		newRole: stringField(formData, "newRole"),
	});
	revalidatePath("/admin/users");
}

export async function setModuleGrantsFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _setModuleGrants(user, {
		userId: stringField(formData, "userId"),
		grants: Object.fromEntries(
			APP_MODULES.map((m) => [
				m,
				stringField(formData, `grant_${m}`) || "none",
			]),
		),
	});
	revalidatePath("/admin/users");
}

export type InviteFormState = {
	status: "idle" | "ok" | "error";
	message?: string;
	email?: string;
};

export async function createInviteFormAction(
	_prev: InviteFormState,
	formData: FormData,
): Promise<InviteFormState> {
	try {
		const user = await getCurrentUser();
		await _createInvite(user, {
			email: stringField(formData, "email"),
			role: stringField(formData, "role"),
		});
	} catch (err) {
		const { error } = toActionError(err);
		return {
			status: "error",
			message: error.issues?.[0]?.message ?? error.message,
		};
	}
	revalidatePath("/admin/users");
	return {
		status: "ok",
		email: stringField(formData, "email").trim().toLowerCase(),
	};
}

export async function revokeInviteFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _revokeInvite(user, { inviteId: stringField(formData, "inviteId") });
	revalidatePath("/admin/users");
}
