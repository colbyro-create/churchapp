// Registration pictures (docs/07 § 97). Optional; set in the leader app's
// Set up → Basics (registration.manage). Its own picture wins over a
// connected event's. The phone crops and re-draws it as a JPEG; the server
// checks it really is a JPEG and stores only the object key.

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
import { MAX_EVENT_IMAGE_BYTES } from "@/modules/calendar/image-limits";

const regIdSchema = z.object({ registrationId: z.string().min(1) });

function isJpeg(b: Uint8Array): boolean {
	return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

async function loadReg(id: string) {
	const r = await db.registration.findFirst({
		where: { id, deletedAt: null },
		select: { id: true, imageKey: true },
	});
	if (!r) throw new NotFoundError("Registration", id);
	return r;
}

export async function _setRegistrationImage(
	user: AppUser,
	input: { registrationId: string; bytes: Uint8Array },
	{
		store = putObject,
		remove = deleteObject,
		configured = isStorageConfigured,
	}: {
		store?: typeof putObject;
		remove?: typeof deleteObject;
		configured?: () => boolean;
	} = {},
): Promise<{ key: string }> {
	const { registrationId } = regIdSchema.parse(input);
	requirePermission(user, "registration.manage");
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
	const r = await loadReg(registrationId);
	if (!configured())
		throw new ForbiddenError("Picture storage isn't set up yet.");
	const key = `registrations/${registrationId}/${randomUUID()}.jpg`;
	await store(key, input.bytes, "image/jpeg");
	await db.$transaction(async (tx) => {
		await tx.registration.update({
			where: { id: registrationId },
			data: { imageKey: key },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.image_changed",
				entityType: "Registration",
				entityId: registrationId,
			},
			tx,
		);
	});
	if (r.imageKey) await remove(r.imageKey);
	return { key };
}

export async function _removeRegistrationImage(
	user: AppUser,
	input: unknown,
	{ remove = deleteObject }: { remove?: typeof deleteObject } = {},
): Promise<void> {
	const { registrationId } = regIdSchema.parse(input);
	requirePermission(user, "registration.manage");
	const r = await loadReg(registrationId);
	if (!r.imageKey) return;
	await db.$transaction(async (tx) => {
		await tx.registration.update({
			where: { id: registrationId },
			data: { imageKey: null },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.image_removed",
				entityType: "Registration",
				entityId: registrationId,
			},
			tx,
		);
	});
	await remove(r.imageKey);
}

function refresh(id: string) {
	revalidatePath("/registrations");
	revalidatePath(`/registrations/${id}`, "layout");
	revalidatePath("/my", "layout");
}

export async function uploadRegistrationImageAction(
	formData: FormData,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		const registrationId = String(formData.get("registrationId") ?? "");
		const file = formData.get("image");
		if (!(file instanceof Blob))
			throw new ValidationError("Choose a picture first.", []);
		await _setRegistrationImage(user, {
			registrationId,
			bytes: new Uint8Array(await file.arrayBuffer()),
		});
		refresh(registrationId);
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}

export async function removeRegistrationImageAction(
	registrationId: string,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		await _removeRegistrationImage(user, { registrationId });
		refresh(registrationId);
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}
