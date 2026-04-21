// Campus writes.
//
// Pattern (applies to every module's actions.ts):
//   • An internal helper `_verbNoun(user, input)` — takes user explicitly,
//     throws typed errors, does the work. This is what tests call.
//   • A server action wrapper with `"use server"` — resolves the current user,
//     parses FormData, delegates to the internal helper, handles redirects.
//
// Admin-only throughout: `campus.manage`. See docs/04 § permission matrix.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit/log";
import { ConflictError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	type SetDefaultCampusInput,
	setDefaultCampusSchema,
	type ToggleCampusActiveInput,
	toggleCampusActiveSchema,
	type UpdateCampusInput,
	updateCampusSchema,
} from "./schema";

// ─── Internal helpers (called by tests + by the server action wrappers) ─────

export async function _updateCampus(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "campus.manage");
	const parsed: UpdateCampusInput = updateCampusSchema.parse(input);

	const updated = await db.$transaction(async (tx) => {
		const existing = await tx.campus.findUnique({
			where: { id: parsed.id },
			select: { id: true },
		});
		if (!existing) throw new NotFoundError("Campus", parsed.id);

		const row = await tx.campus.update({
			where: { id: parsed.id },
			data: {
				name: parsed.name,
				slug: parsed.slug,
				address: parsed.address ?? null,
				timezone: parsed.timezone,
			},
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "campus.updated",
				entityType: "Campus",
				entityId: row.id,
				metadata: {
					name: parsed.name,
					slug: parsed.slug,
					timezone: parsed.timezone,
				},
			},
			tx,
		);

		return row;
	});

	return { id: updated.id };
}

export async function _setDefaultCampus(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "campus.manage");
	const parsed: SetDefaultCampusInput = setDefaultCampusSchema.parse(input);

	const updated = await db.$transaction(async (tx) => {
		const target = await tx.campus.findUnique({
			where: { id: parsed.id },
			select: { id: true, isActive: true },
		});
		if (!target) throw new NotFoundError("Campus", parsed.id);
		if (!target.isActive) {
			throw new ConflictError(
				"Cannot set an inactive campus as default. Activate it first.",
			);
		}

		// Clear default on any other campus, then set on target.
		await tx.campus.updateMany({
			where: { isDefault: true, id: { not: parsed.id } },
			data: { isDefault: false },
		});
		const row = await tx.campus.update({
			where: { id: parsed.id },
			data: { isDefault: true },
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "campus.set_default",
				entityType: "Campus",
				entityId: row.id,
			},
			tx,
		);

		return row;
	});

	return { id: updated.id };
}

export async function _toggleCampusActive(
	user: AppUser,
	input: unknown,
): Promise<{ id: string; isActive: boolean }> {
	requirePermission(user, "campus.manage");
	const parsed: ToggleCampusActiveInput = toggleCampusActiveSchema.parse(input);

	const updated = await db.$transaction(async (tx) => {
		const existing = await tx.campus.findUnique({
			where: { id: parsed.id },
			select: { id: true, isDefault: true },
		});
		if (!existing) throw new NotFoundError("Campus", parsed.id);

		// Don't orphan the "default" status by deactivating the default campus.
		if (!parsed.isActive && existing.isDefault) {
			throw new ConflictError(
				"Cannot deactivate the default campus. Set another campus as default first.",
			);
		}

		const row = await tx.campus.update({
			where: { id: parsed.id },
			data: { isActive: parsed.isActive },
			select: { id: true, isActive: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: parsed.isActive ? "campus.activated" : "campus.deactivated",
				entityType: "Campus",
				entityId: row.id,
			},
			tx,
		);

		return row;
	});

	return updated;
}

// ─── Server action wrappers (called from forms) ─────────────────────────────
// FormData values arrive as strings or File. We coerce to plain objects here
// and hand off to the internal helpers. Errors propagate — Next.js renders its
// error boundary. Richer UX (useActionState + inline error display) lands in
// Phase 3b when people-edit needs it.

export async function updateCampusFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const address = formData.get("address");
	await _updateCampus(user, {
		id: String(formData.get("id") ?? ""),
		name: String(formData.get("name") ?? ""),
		slug: String(formData.get("slug") ?? ""),
		timezone: String(formData.get("timezone") ?? ""),
		address: typeof address === "string" && address.length > 0 ? address : null,
	});
	revalidatePath("/admin/campuses");
	redirect("/admin/campuses");
}

export async function setDefaultCampusFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _setDefaultCampus(user, { id: String(formData.get("id") ?? "") });
	revalidatePath("/admin/campuses");
}

export async function toggleCampusActiveFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _toggleCampusActive(user, {
		id: String(formData.get("id") ?? ""),
		isActive: formData.get("isActive") === "true",
	});
	revalidatePath("/admin/campuses");
}
