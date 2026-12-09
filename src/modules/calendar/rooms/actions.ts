// Rooms & equipment writes (docs/07 § 30). calendar.manage: admin, staff,
// leaders with Calendar: manage.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { ConflictError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "../queries";
import {
	resourceSchema,
	setResourceActiveSchema,
	updateResourceSchema,
} from "../schema";

async function assertNameFree(name: string, exceptId?: string) {
	const clash = await db.resource.findFirst({
		where: {
			name: { equals: name, mode: "insensitive" },
			...(exceptId ? { id: { not: exceptId } } : {}),
		},
		select: { id: true },
	});
	if (clash) throw new ConflictError(`There's already one called "${name}".`);
}

export async function _createResource(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = resourceSchema.parse(input);
	requirePermission(user, "calendar.manage");
	await assertNameFree(f.name);
	const { campusId } = await getChurchPlace();
	return db.$transaction(async (tx) => {
		const last = await tx.resource.aggregate({ _max: { sortOrder: true } });
		const r = await tx.resource.create({
			data: {
				campusId,
				name: f.name,
				kind: f.kind,
				capacity: f.capacity ?? null,
				notes: f.notes ?? null,
				sortOrder: (last._max.sortOrder ?? 0) + 1,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "resource.created",
				entityType: "Resource",
				entityId: r.id,
				metadata: { name: f.name, kind: f.kind },
			},
			tx,
		);
		return r;
	});
}

export async function _updateResource(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, ...f } = updateResourceSchema.parse(input);
	requirePermission(user, "calendar.manage");
	const r = await db.resource.findUnique({ where: { id } });
	if (!r) throw new NotFoundError("Resource", id);
	await assertNameFree(f.name, id);
	await db.$transaction(async (tx) => {
		await tx.resource.update({
			where: { id },
			data: {
				name: f.name,
				kind: f.kind,
				capacity: f.capacity ?? null,
				notes: f.notes ?? null,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "resource.updated",
				entityType: "Resource",
				entityId: id,
				metadata: { from: r.name, to: f.name },
			},
			tx,
		);
	});
}

/** Archive (hide from new bookings) or bring back. Bookings stay. */
export async function _setResourceActive(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, isActive } = setResourceActiveSchema.parse(input);
	requirePermission(user, "calendar.manage");
	const r = await db.resource.findUnique({ where: { id } });
	if (!r) throw new NotFoundError("Resource", id);
	await db.$transaction(async (tx) => {
		await tx.resource.update({ where: { id }, data: { isActive } });
		await audit(
			{
				actorUserId: user.id,
				action: isActive ? "resource.restored" : "resource.archived",
				entityType: "Resource",
				entityId: id,
				metadata: { name: r.name },
			},
			tx,
		);
	});
}

// ─── Form actions ──────────────────────────────────────────────────────────

export type ResourceFormState = { error?: string; attempt: number };

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

function read(formData: FormData) {
	return {
		name: str(formData, "name"),
		kind: str(formData, "kind") || "room",
		capacity: str(formData, "capacity"),
		notes: str(formData, "notes"),
	};
}

export async function saveResourceFormAction(
	prev: ResourceFormState,
	formData: FormData,
): Promise<ResourceFormState> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	try {
		if (id) await _updateResource(user, { id, ...read(formData) });
		else await _createResource(user, read(formData));
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		return {
			error: e.error.issues?.[0]?.message ?? e.error.message,
			attempt: (prev?.attempt ?? 0) + 1,
		};
	}
	revalidatePath("/calendar");
	redirect("/calendar/rooms");
}

export async function setResourceActiveFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _setResourceActive(user, {
		id: str(formData, "id"),
		isActive: str(formData, "isActive") === "true",
	});
	revalidatePath("/calendar");
	redirect("/calendar/rooms");
}
