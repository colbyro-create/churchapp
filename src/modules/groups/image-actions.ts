// Group pictures (docs/07 § 37). Optional, like event pictures: changed in
// the leader app only (group.edit). The phone crops and re-draws the
// picture; the server checks it's a JPEG and stores only the object key.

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

const groupIdSchema = z.object({ groupId: z.string().min(1) });

function isJpeg(b: Uint8Array): boolean {
	return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

async function loadGroup(groupId: string) {
	const g = await db.group.findFirst({
		where: { id: groupId, deletedAt: null },
		select: { id: true, imageKey: true },
	});
	if (!g) throw new NotFoundError("Group", groupId);
	return g;
}

export async function _setGroupImage(
	user: AppUser,
	input: { groupId: string; bytes: Uint8Array },
	{
		store = putObject,
		remove = deleteObject,
	}: { store?: typeof putObject; remove?: typeof deleteObject } = {},
): Promise<{ key: string }> {
	const { groupId } = groupIdSchema.parse(input);
	requirePermission(user, "group.edit");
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
	const g = await loadGroup(groupId);
	if (!isStorageConfigured())
		throw new ForbiddenError("Picture storage isn't set up yet.");
	const key = `groups/${groupId}/${randomUUID()}.jpg`;
	await store(key, input.bytes, "image/jpeg");
	await db.$transaction(async (tx) => {
		await tx.group.update({ where: { id: groupId }, data: { imageKey: key } });
		await audit(
			{
				actorUserId: user.id,
				action: "group.image_changed",
				entityType: "Group",
				entityId: groupId,
			},
			tx,
		);
	});
	if (g.imageKey) await remove(g.imageKey);
	return { key };
}

export async function _removeGroupImage(
	user: AppUser,
	input: unknown,
	{ remove = deleteObject }: { remove?: typeof deleteObject } = {},
): Promise<void> {
	const { groupId } = groupIdSchema.parse(input);
	requirePermission(user, "group.edit");
	const g = await loadGroup(groupId);
	if (!g.imageKey) return;
	await db.$transaction(async (tx) => {
		await tx.group.update({ where: { id: groupId }, data: { imageKey: null } });
		await audit(
			{
				actorUserId: user.id,
				action: "group.image_removed",
				entityType: "Group",
				entityId: groupId,
			},
			tx,
		);
	});
	await remove(g.imageKey);
}

function refresh(groupId: string) {
	revalidatePath(`/groups/${groupId}`);
	revalidatePath("/my", "layout");
}

export async function uploadGroupImageAction(
	formData: FormData,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		const groupId = String(formData.get("groupId") ?? "");
		const file = formData.get("image");
		if (!(file instanceof Blob))
			throw new ValidationError("Choose a picture first.", []);
		await _setGroupImage(user, {
			groupId,
			bytes: new Uint8Array(await file.arrayBuffer()),
		});
		refresh(groupId);
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}

export async function removeGroupImageAction(
	groupId: string,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		await _removeGroupImage(user, { groupId });
		refresh(groupId);
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}
