// Order-of-service item writes.
//
// Permission: all four actions require `serviceplan.edit_order` (staff, plus
// leaders of teams that edit plans — docs/07 § 95).
// No resource-scoped permission in MVP — any user who can edit a plan can
// manage its items.
//
// Order index is server-owned:
//   • Add: appended at max(orderIndex)+1. Clients never submit it.
//   • Remove: hard-delete (per docs/02 § Soft delete strategy — child rows
//     are hard-deleted, not soft). Gaps in the integer sequence are fine;
//     `findFirst ... orderBy desc` finds neighbors by value, not index.
//   • Reorder: swaps a pair via a temporary negative index to avoid the
//     (planId, orderIndex) unique-constraint conflict. "up" means swap
//     with the nearest lower orderIndex; "down" with the nearest higher.
//   • Move (drag, docs/07 § 113): puts one item at a new place and
//     renumbers the plan 1..n, parking every row on a negative first.
//
// See docs/05 § 1.Service Planning for the UX and docs/02 for schema.

"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { moveInOrder, parseLength } from "../plan-rules";
import {
	type AddPlanItemInput,
	addPlanItemSchema,
	movePlanItemSchema,
	type RemovePlanItemInput,
	type ReorderPlanItemInput,
	removePlanItemSchema,
	reorderPlanItemSchema,
	type UpdatePlanItemInput,
	updatePlanItemSchema,
} from "./schema";

// ─── Internal helpers ───────────────────────────────────────────────────────

export async function _addPlanItem(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "serviceplan.edit_order");
	const parsed: AddPlanItemInput = addPlanItemSchema.parse(input);

	return db.$transaction(async (tx) => {
		const plan = await tx.servicePlan.findFirst({
			where: { id: parsed.planId, deletedAt: null },
			select: { id: true },
		});
		if (!plan) throw new NotFoundError("ServicePlan", parsed.planId);

		// Optional song reference must exist if provided.
		if (parsed.refSongId) {
			const song = await tx.song.findFirst({
				where: { id: parsed.refSongId, deletedAt: null },
				select: { id: true },
			});
			if (!song) {
				throw new ValidationError("Song not found", [
					{ path: ["refSongId"], message: "Song not found" },
				]);
			}
		}

		const agg = await tx.servicePlanItem.aggregate({
			where: { planId: parsed.planId },
			_max: { orderIndex: true },
		});
		const nextOrder = (agg._max.orderIndex ?? 0) + 1;

		const row = await tx.servicePlanItem.create({
			data: {
				planId: parsed.planId,
				orderIndex: nextOrder,
				itemType: parsed.itemType,
				title: parsed.title,
				notes: parsed.notes ?? null,
				durationSeconds: parsed.durationSeconds ?? null,
				refSongId: parsed.refSongId ?? null,
				refScripture: parsed.refScripture ?? null,
			},
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "serviceplan.item_added",
				entityType: "ServicePlanItem",
				entityId: row.id,
				metadata: {
					planId: parsed.planId,
					itemType: parsed.itemType,
					orderIndex: nextOrder,
				},
			},
			tx,
		);

		return row;
	});
}

export async function _updatePlanItem(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "serviceplan.edit_order");
	const parsed: UpdatePlanItemInput = updatePlanItemSchema.parse(input);

	return db.$transaction(async (tx) => {
		const existing = await tx.servicePlanItem.findFirst({
			where: { id: parsed.id },
			select: {
				id: true,
				planId: true,
				plan: { select: { deletedAt: true } },
			},
		});
		if (!existing || existing.plan.deletedAt !== null) {
			throw new NotFoundError("ServicePlanItem", parsed.id);
		}

		if (parsed.refSongId) {
			const song = await tx.song.findFirst({
				where: { id: parsed.refSongId, deletedAt: null },
				select: { id: true },
			});
			if (!song) {
				throw new ValidationError("Song not found", [
					{ path: ["refSongId"], message: "Song not found" },
				]);
			}
		}

		const row = await tx.servicePlanItem.update({
			where: { id: parsed.id },
			data: {
				itemType: parsed.itemType,
				title: parsed.title,
				notes: parsed.notes ?? null,
				durationSeconds: parsed.durationSeconds ?? null,
				refSongId: parsed.refSongId ?? null,
				refScripture: parsed.refScripture ?? null,
			},
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "serviceplan.item_updated",
				entityType: "ServicePlanItem",
				entityId: row.id,
				metadata: { planId: existing.planId, itemType: parsed.itemType },
			},
			tx,
		);

		return row;
	});
}

export async function _removePlanItem(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "serviceplan.edit_order");
	const parsed: RemovePlanItemInput = removePlanItemSchema.parse(input);

	return db.$transaction(async (tx) => {
		const existing = await tx.servicePlanItem.findFirst({
			where: { id: parsed.id },
			select: { id: true, planId: true, orderIndex: true },
		});
		if (!existing) throw new NotFoundError("ServicePlanItem", parsed.id);

		await tx.servicePlanItem.delete({ where: { id: parsed.id } });

		await audit(
			{
				actorUserId: user.id,
				action: "serviceplan.item_removed",
				entityType: "ServicePlanItem",
				entityId: parsed.id,
				metadata: {
					planId: existing.planId,
					formerOrderIndex: existing.orderIndex,
				},
			},
			tx,
		);

		return { id: parsed.id };
	});
}

export async function _reorderPlanItem(
	user: AppUser,
	input: unknown,
): Promise<{ id: string; swappedWith: string | null }> {
	requirePermission(user, "serviceplan.edit_order");
	const parsed: ReorderPlanItemInput = reorderPlanItemSchema.parse(input);

	return db.$transaction(async (tx) => {
		const current = await tx.servicePlanItem.findFirst({
			where: { id: parsed.id },
			select: { id: true, planId: true, orderIndex: true },
		});
		if (!current) throw new NotFoundError("ServicePlanItem", parsed.id);

		const adjacent = await tx.servicePlanItem.findFirst({
			where: {
				planId: current.planId,
				orderIndex:
					parsed.direction === "up"
						? { lt: current.orderIndex }
						: { gt: current.orderIndex },
			},
			orderBy: {
				orderIndex: parsed.direction === "up" ? "desc" : "asc",
			},
			select: { id: true, orderIndex: true },
		});

		// Already at the boundary — no-op, but success (not an error).
		if (!adjacent) return { id: parsed.id, swappedWith: null };

		// Two rows can't share (planId, orderIndex). Park current at a
		// negative sentinel (real orderIndexes are always positive), assign
		// its old index to the adjacent row, then give the adjacent's old
		// index to current.
		//
		// The parked value must fit in INT4 (Postgres `Int`). We use a random
		// negative in [-2^31+1, -1] — ample space to avoid collisions with
		// another concurrent reorder parking on the same plan.
		const parked = -(Math.floor(Math.random() * 2_000_000_000) + 1);
		await tx.servicePlanItem.update({
			where: { id: current.id },
			data: { orderIndex: parked },
		});
		await tx.servicePlanItem.update({
			where: { id: adjacent.id },
			data: { orderIndex: current.orderIndex },
		});
		await tx.servicePlanItem.update({
			where: { id: current.id },
			data: { orderIndex: adjacent.orderIndex },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "serviceplan.item_reordered",
				entityType: "ServicePlanItem",
				entityId: current.id,
				metadata: {
					planId: current.planId,
					direction: parsed.direction,
					swappedWith: adjacent.id,
				},
			},
			tx,
		);

		return { id: current.id, swappedWith: adjacent.id };
	});
}

/** Drag an item to a new place in its plan (docs/07 § 113). */
export async function _movePlanItem(
	user: AppUser,
	input: unknown,
): Promise<{ id: string; planId: string; moved: boolean }> {
	requirePermission(user, "serviceplan.edit_order");
	const v = movePlanItemSchema.parse(input);
	return db.$transaction(async (tx) => {
		const item = await tx.servicePlanItem.findFirst({
			where: { id: v.id },
			select: { id: true, planId: true },
		});
		if (!item) throw new NotFoundError("ServicePlanItem", v.id);
		// Lock the plan so two drags at once can't interleave.
		await tx.$executeRaw`SELECT id FROM service_plans WHERE id = ${item.planId} FOR UPDATE`;
		const rows = await tx.servicePlanItem.findMany({
			where: { planId: item.planId },
			orderBy: { orderIndex: "asc" },
			select: { id: true, orderIndex: true },
		});
		const before = rows.map((r) => r.id);
		const after = moveInOrder(before, item.id, v.toIndex);
		if (after.join() === before.join()) {
			return { id: item.id, planId: item.planId, moved: false };
		}
		// Park everything out of the way, then number 1..n.
		await tx.servicePlanItem.updateMany({
			where: { planId: item.planId },
			data: { orderIndex: { multiply: -1 } },
		});
		for (const [i, id] of after.entries()) {
			await tx.servicePlanItem.update({
				where: { id },
				data: { orderIndex: i + 1 },
			});
		}
		await audit(
			{
				actorUserId: user.id,
				action: "serviceplan.item_reordered",
				entityType: "ServicePlanItem",
				entityId: item.id,
				metadata: { planId: item.planId, toIndex: after.indexOf(item.id) },
			},
			tx,
		);
		return { id: item.id, planId: item.planId, moved: true };
	});
}

/** Called by the drag handle on the plan's Order tab. */
export async function movePlanItemAction(input: {
	id: string;
	toIndex: number;
}): Promise<{ ok: boolean; message?: string }> {
	const user = await getCurrentUser();
	try {
		const r = await _movePlanItem(user, input);
		revalidatePath(`/services/${r.planId}`);
		return { ok: true };
	} catch (err) {
		if (err instanceof NotFoundError) {
			return { ok: false, message: "That item is gone. Refresh the page." };
		}
		throw err;
	}
}

/** "length" typed as 5:00 (docs/07 § 59), else the older seconds field. */
function lengthField(formData: FormData): number | null {
	if (formData.has("length")) {
		const v = parseLength(String(formData.get("length") ?? ""));
		if (v === undefined) {
			throw new ValidationError("Use a length like 5:00.", [
				{ path: ["durationSeconds"], message: "Use a length like 5:00." },
			]);
		}
		return v;
	}
	return optionalIntField(formData, "durationSeconds");
}

// ─── Server action wrappers ─────────────────────────────────────────────────

function stringField(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

function optionalStringField(formData: FormData, name: string): string | null {
	const v = formData.get(name);
	return typeof v === "string" && v.length > 0 ? v : null;
}

function optionalIntField(formData: FormData, name: string): number | null {
	const v = formData.get(name);
	if (typeof v !== "string" || v.length === 0) return null;
	const n = Number.parseInt(v, 10);
	return Number.isFinite(n) ? n : null;
}

export async function addPlanItemFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	const planId = stringField(formData, "planId");
	await _addPlanItem(user, {
		planId,
		itemType: stringField(formData, "itemType"),
		title: stringField(formData, "title"),
		notes: optionalStringField(formData, "notes"),
		durationSeconds: lengthField(formData),
		refScripture: optionalStringField(formData, "refScripture"),
		refSongId: optionalStringField(formData, "refSongId"),
	});
	revalidatePath(`/services/${planId}`);
}

export async function updatePlanItemFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const id = stringField(formData, "id");
	const planId = stringField(formData, "planId");
	await _updatePlanItem(user, {
		id,
		itemType: stringField(formData, "itemType"),
		title: stringField(formData, "title"),
		notes: optionalStringField(formData, "notes"),
		durationSeconds: lengthField(formData),
		refScripture: optionalStringField(formData, "refScripture"),
		refSongId: optionalStringField(formData, "refSongId"),
	});
	revalidatePath(`/services/${planId}`);
	// Return the caller to the plan detail; redirect is in the page after submit.
}

export async function removePlanItemFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const planId = stringField(formData, "planId");
	await _removePlanItem(user, { id: stringField(formData, "id") });
	revalidatePath(`/services/${planId}`);
}

export async function reorderPlanItemFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const planId = stringField(formData, "planId");
	await _reorderPlanItem(user, {
		id: stringField(formData, "id"),
		direction: stringField(formData, "direction"),
	});
	revalidatePath(`/services/${planId}`);
}
