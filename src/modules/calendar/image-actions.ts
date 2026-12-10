// Event graphics (docs/07 § 36). Anyone who may edit events (event.update)
// may add, change or remove an event's picture. The phone crops it to 16:9
// and re-draws it as a JPEG first (which also drops hidden location data);
// the server checks it really is a JPEG and keeps it in the private bucket.
// The database stores the object key only. A repeating event shares one
// picture: every live row in the series gets the same key.

"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { deleteObject, isStorageConfigured, putObject } from "@/lib/storage/s3";
import { MAX_EVENT_IMAGE_BYTES } from "./image-limits";

const eventIdSchema = z.object({ eventId: z.string().min(1) });

function isJpeg(bytes: Uint8Array): boolean {
	return (
		bytes.length > 3 &&
		bytes[0] === 0xff &&
		bytes[1] === 0xd8 &&
		bytes[2] === 0xff
	);
}

/** The event plus every live row of its series. */
async function loadSeries(eventId: string) {
	const e = await db.event.findFirst({
		where: { id: eventId, deletedAt: null },
		select: {
			id: true,
			recurrenceRule: true,
			recurrenceParentId: true,
			imageKey: true,
		},
	});
	if (!e) throw new NotFoundError("Event", eventId);
	const seriesId = e.recurrenceParentId ?? (e.recurrenceRule ? e.id : null);
	const where = seriesId
		? {
				deletedAt: null,
				OR: [{ id: seriesId }, { recurrenceParentId: seriesId }],
			}
		: { id: e.id };
	const rows = await db.event.findMany({
		where,
		select: { id: true, imageKey: true },
	});
	return { event: e, where, rows };
}

/** Delete stored pictures nothing live points at any more. */
async function removeUnused(
	keys: (string | null)[],
	remove: typeof deleteObject,
): Promise<void> {
	for (const key of new Set(keys.filter((k): k is string => !!k))) {
		const still = await db.event.count({
			where: { imageKey: key, deletedAt: null },
		});
		if (still === 0) await remove(key);
	}
}

export async function _setEventImage(
	user: AppUser,
	input: { eventId: string; bytes: Uint8Array },
	{
		store = putObject,
		remove = deleteObject,
	}: { store?: typeof putObject; remove?: typeof deleteObject } = {},
): Promise<{ key: string }> {
	const { eventId } = eventIdSchema.parse(input);
	requirePermission(user, "event.update");
	if (
		input.bytes.length === 0 ||
		input.bytes.length > MAX_EVENT_IMAGE_BYTES ||
		!isJpeg(input.bytes)
	) {
		throw new ValidationError(
			"That picture couldn't be used. Try a different one.",
			[{ path: ["image"], message: "JPEG up to 1.5 MB" }],
		);
	}
	const { event, where, rows } = await loadSeries(eventId);
	if (!isStorageConfigured())
		throw new ForbiddenError("Picture storage isn't set up yet.");

	const key = `events/${event.recurrenceParentId ?? event.id}/${randomUUID()}.jpg`;
	await store(key, input.bytes, "image/jpeg");
	await db.$transaction(async (tx) => {
		await tx.event.updateMany({ where, data: { imageKey: key } });
		await audit(
			{
				actorUserId: user.id,
				action: "event.image_changed",
				entityType: "Event",
				entityId: event.id,
				metadata: { rows: rows.length },
			},
			tx,
		);
	});
	await removeUnused(
		rows.map((r) => r.imageKey),
		remove,
	);
	return { key };
}

export async function _removeEventImage(
	user: AppUser,
	input: unknown,
	{ remove = deleteObject }: { remove?: typeof deleteObject } = {},
): Promise<void> {
	const { eventId } = eventIdSchema.parse(input);
	requirePermission(user, "event.update");
	const { event, where, rows } = await loadSeries(eventId);
	if (!rows.some((r) => r.imageKey)) return;
	await db.$transaction(async (tx) => {
		await tx.event.updateMany({ where, data: { imageKey: null } });
		await audit(
			{
				actorUserId: user.id,
				action: "event.image_removed",
				entityType: "Event",
				entityId: event.id,
				metadata: { rows: rows.length },
			},
			tx,
		);
	});
	await removeUnused(
		rows.map((r) => r.imageKey),
		remove,
	);
}

// ─── Called from the picture picker ─────────────────────────────────────────

function refresh(eventId: string) {
	revalidatePath(`/calendar/events/${eventId}`);
	revalidatePath("/my", "layout");
	revalidatePath("/events", "layout");
}

export async function uploadEventImageAction(
	formData: FormData,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		const eventId = String(formData.get("eventId") ?? "");
		const file = formData.get("image");
		if (!(file instanceof Blob))
			throw new ValidationError("Choose a picture first.", []);
		const bytes = new Uint8Array(await file.arrayBuffer());
		await _setEventImage(user, { eventId, bytes });
		refresh(eventId);
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}

export async function removeEventImageAction(
	eventId: string,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		await _removeEventImage(user, { eventId });
		refresh(eventId);
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}
