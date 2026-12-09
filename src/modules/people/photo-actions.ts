// Profile photos (docs/07 § 4). Anyone who may edit a profile (People
// editors, the person themselves, a parent for their child) may change its
// photo. The phone shrinks the picture to a small JPEG first, which also
// drops hidden location data; the server checks it's really a JPEG and
// stores it in the private bucket. The database keeps the object key only.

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
import { db } from "@/lib/db";
import { deleteObject, isStorageConfigured, putObject } from "@/lib/storage/s3";
import { resolveProfileEditAccess } from "./edit-access";
import { MAX_PHOTO_BYTES } from "./photo-limits";

const personIdSchema = z.object({ personId: z.string().min(1) });

function isJpeg(bytes: Uint8Array): boolean {
	return (
		bytes.length > 3 &&
		bytes[0] === 0xff &&
		bytes[1] === 0xd8 &&
		bytes[2] === 0xff
	);
}

async function requireAccess(user: AppUser, personId: string, today?: Date) {
	const access = await resolveProfileEditAccess(user, personId, today);
	if (!access) throw new NotFoundError("Person", personId);
	if (!isStorageConfigured())
		throw new ForbiddenError("Photo storage isn't set up yet.");
}

export async function _setPersonPhoto(
	user: AppUser,
	input: { personId: string; bytes: Uint8Array },
	{
		today,
		store = putObject,
		remove = deleteObject,
	}: {
		today?: Date;
		store?: typeof putObject;
		remove?: typeof deleteObject;
	} = {},
): Promise<{ key: string }> {
	const { personId } = personIdSchema.parse(input);
	if (
		input.bytes.length === 0 ||
		input.bytes.length > MAX_PHOTO_BYTES ||
		!isJpeg(input.bytes)
	) {
		throw new ValidationError(
			"That photo couldn't be used. Try a different one.",
			[{ path: ["photo"], message: "JPEG up to 900 KB" }],
		);
	}
	await requireAccess(user, personId, today);

	const before = await db.person.findUniqueOrThrow({
		where: { id: personId },
		select: { photoR2Key: true },
	});
	const key = `people/${personId}/${randomUUID()}.jpg`;
	await store(key, input.bytes, "image/jpeg");
	await db.$transaction(async (tx) => {
		await tx.person.update({
			where: { id: personId },
			data: { photoR2Key: key },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "person.photo_changed",
				entityType: "Person",
				entityId: personId,
			},
			tx,
		);
	});
	if (before.photoR2Key) await remove(before.photoR2Key);
	return { key };
}

export async function _removePersonPhoto(
	user: AppUser,
	input: unknown,
	{
		today,
		remove = deleteObject,
	}: { today?: Date; remove?: typeof deleteObject } = {},
): Promise<void> {
	const { personId } = personIdSchema.parse(input);
	await requireAccess(user, personId, today);
	const before = await db.person.findUniqueOrThrow({
		where: { id: personId },
		select: { photoR2Key: true },
	});
	if (!before.photoR2Key) return;
	await db.$transaction(async (tx) => {
		await tx.person.update({
			where: { id: personId },
			data: { photoR2Key: null },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "person.photo_removed",
				entityType: "Person",
				entityId: personId,
			},
			tx,
		);
	});
	await remove(before.photoR2Key);
}

// ─── Called from the photo picker ───────────────────────────────────────────

export async function uploadPersonPhotoAction(
	formData: FormData,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		const personId = String(formData.get("personId") ?? "");
		const file = formData.get("photo");
		if (!(file instanceof Blob))
			throw new ValidationError("Choose a photo first.", []);
		const bytes = new Uint8Array(await file.arrayBuffer());
		await _setPersonPhoto(user, { personId, bytes });
		revalidatePath(`/people/${personId}`);
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}

export async function removePersonPhotoAction(
	personId: string,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		await _removePersonPhoto(user, { personId });
		revalidatePath(`/people/${personId}`);
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}
