// Save a profile's Permissions page (docs/07 § 137).
//
// Permission: user.role_change (admin only), like Users & roles. Audited:
// user.role_changed / user.grants_changed for accounts, user.invited for
// people who don't have an account yet (their levels wait on the invite and
// are given at first sign-in).

"use server";

import type { GrantLevel, Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { inviteExpiry } from "@/lib/auth/invites";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	type AccessRole,
	AREAS,
	effectiveRole,
	grantsToStore,
} from "./access-rules";
import { getPersonAccess } from "./person-access-queries";

const choice = z.enum(["none", "view", "edit", "manage"]);
const setPersonAccessSchema = z.object({
	personId: z.string().min(1),
	role: z.enum(["admin", "staff", "leader", "volunteer", "member"]),
	grants: z.object({
		people: choice,
		calendar: choice,
		checkins: choice,
		groups: choice,
		registrations: choice,
		services: choice,
		prayer: choice,
		present: choice,
	}),
});

export async function _setPersonAccess(
	user: AppUser,
	input: unknown,
	now: Date = new Date(),
): Promise<{ kind: "account" | "invite" | "none"; role: AccessRole }> {
	requirePermission(user, "user.role_change");
	const v = setPersonAccessSchema.parse(input);
	const info = await getPersonAccess(user, v.personId, now);
	if (!info) throw new NotFoundError("Person", v.personId);
	if (info.isChild) {
		throw new ValidationError(
			"People 18 and under can't have leader app permissions.",
		);
	}
	const role = effectiveRole(v.role, v.grants);
	const grants = grantsToStore(role, v.grants);

	if (info.account) {
		const acct = info.account;
		if (acct.isYou && role !== acct.role) {
			throw new ValidationError(
				"You can't change your own role. Ask another admin.",
			);
		}
		await db.$transaction(async (tx) => {
			if (role !== acct.role) {
				await tx.user.update({
					where: { id: acct.userId },
					data: { role },
				});
				await audit(
					{
						actorUserId: user.id,
						action: "user.role_changed",
						entityType: "User",
						entityId: acct.userId,
						metadata: { fromRole: acct.role, toRole: role, via: "profile" },
					},
					tx,
				);
			}
			const changes = AREAS.flatMap((module) => {
				const from = acct.grants[module] ?? "none";
				const to = grants[module] ?? "none";
				return from === to ? [] : [{ module, from, to }];
			});
			for (const { module, to } of changes) {
				if (to === "none") {
					await tx.moduleGrant.deleteMany({
						where: { userId: acct.userId, module },
					});
				} else {
					// `to` is a real level here (not "none").
					await tx.moduleGrant.upsert({
						where: { userId_module: { userId: acct.userId, module } },
						create: { userId: acct.userId, module, level: to as GrantLevel },
						update: { level: to as GrantLevel },
					});
				}
			}
			if (changes.length) {
				await audit(
					{
						actorUserId: user.id,
						action: "user.grants_changed",
						entityType: "User",
						entityId: acct.userId,
						metadata: { changes, via: "profile" },
					},
					tx,
				);
			}
		});
		return { kind: "account", role };
	}

	// No account yet: the levels wait on an invite for their email.
	if (!info.email) {
		throw new ValidationError(
			`${info.name} needs an email address before they can have permissions. Add one with Edit.`,
		);
	}
	if (info.emailTaken) {
		throw new ValidationError(
			"Someone already has an account with this email, but it isn't tied to this profile. Change their access in Settings → Users & roles, or merge the duplicate profiles first.",
		);
	}
	const email = info.email;
	return db.$transaction(async (tx) => {
		await tx.invite.updateMany({
			where: { email, acceptedAt: null, revokedAt: null },
			data: { revokedAt: now },
		});
		if (role === "member") {
			// Nothing to give: any waiting invite is cancelled.
			return { kind: "none" as const, role };
		}
		const inv = await tx.invite.create({
			data: {
				email,
				role,
				grants: grants as Prisma.InputJsonValue,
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
				entityId: inv.id,
				metadata: { role, grants, personId: info.personId, via: "profile" },
			},
			tx,
		);
		return { kind: "invite" as const, role };
	});
}

// ─── Form action ───────────────────────────────────────────────────────────

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

export async function setPersonAccessFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const personId = str(formData, "personId");
	const to = `/people/${encodeURIComponent(personId)}/permissions`;
	let msg: string | null = null;
	let done = "Saved.";
	try {
		const r = await _setPersonAccess(user, {
			personId,
			role: str(formData, "role") || "member",
			grants: Object.fromEntries(
				AREAS.map((a) => [a, str(formData, `area_${a}`) || "none"]),
			),
		});
		if (r.kind === "invite") {
			done =
				"Saved. These permissions start the first time they sign in with their email.";
		}
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/admin/users");
	revalidatePath(to);
	redirect(
		msg
			? `${to}?msg=${encodeURIComponent(msg)}`
			: `${to}?done=${encodeURIComponent(done)}`,
	);
}
