// The members app Home's Sunday card background (docs/07 § 90): a photo
// (cropped on the device, JPEG up to 1.5 MB, sent through the server like
// other pictures) and/or a short silent video (MP4 / MOV up to 30 MB,
// sent straight from the browser to private storage with a signed link,
// then checked). Admin only (home.manage). Object keys only, never URLs.

"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	deleteObject,
	headObject,
	isStorageConfigured,
	putObject,
	signUpload,
} from "@/lib/storage/s3";
import { MAX_EVENT_IMAGE_BYTES } from "@/modules/calendar/image-limits";
import {
	checkHeroVideo,
	heroKey,
	heroVideoType,
	isHeroVideoKey,
	MAX_HERO_VIDEO_BYTES,
} from "./home-rules";

export type HeroStorage = {
	put: typeof putObject;
	sign: typeof signUpload;
	head: typeof headObject;
	remove: typeof deleteObject;
	configured: () => boolean;
};
const realStorage: HeroStorage = {
	put: putObject,
	sign: signUpload,
	head: headObject,
	remove: deleteObject,
	configured: isStorageConfigured,
};

const startSchema = z.object({
	fileName: z.string().trim().min(1).max(200),
	size: z.number().int().positive(),
});
const saveSchema = z.object({ key: z.string().min(1).max(200) });
const kindSchema = z.enum(["photo", "video"]);
const focusSchema = z.object({
	x: z.number().int().min(0).max(100),
	y: z.number().int().min(0).max(100),
});

function isJpeg(b: Uint8Array): boolean {
	return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

async function current() {
	return db.homeHero.findUnique({
		where: { id: "main" },
		select: { imageKey: true, videoKey: true },
	});
}

async function save(
	user: AppUser,
	data: {
		imageKey?: string | null;
		videoKey?: string | null;
		focusX?: number;
		focusY?: number;
	},
	what: string,
) {
	await db.$transaction(async (tx) => {
		await tx.homeHero.upsert({
			where: { id: "main" },
			create: { id: "main", ...data, updatedByUserId: user.id },
			update: { ...data, updatedByUserId: user.id },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "home.hero_changed",
				entityType: "HomeHero",
				entityId: "main",
				metadata: { what },
			},
			tx,
		);
	});
}

export async function _setHomePhoto(
	user: AppUser,
	bytes: Uint8Array,
	storage: HeroStorage = realStorage,
): Promise<{ key: string }> {
	requirePermission(user, "home.manage");
	if (
		bytes.length === 0 ||
		bytes.length > MAX_EVENT_IMAGE_BYTES ||
		!isJpeg(bytes)
	) {
		throw new ValidationError(
			"That picture couldn't be used. Try a different one.",
			[{ path: ["image"], message: "JPEG up to 1.5 MB" }],
		);
	}
	if (!storage.configured()) {
		throw new ForbiddenError("Picture storage isn't set up yet.");
	}
	const old = await current();
	const key = heroKey("photo", randomUUID(), "jpg");
	await storage.put(key, bytes, "image/jpeg");
	// A new photo starts centred; the old spot was for the old photo.
	await save(user, { imageKey: key, focusX: 50, focusY: 50 }, "photo added");
	if (old?.imageKey) await storage.remove(old.imageKey);
	return { key };
}

/** Video step 1: check the file and hand back a signed upload link. */
export async function _startHomeVideoUpload(
	user: AppUser,
	input: unknown,
	storage: HeroStorage = realStorage,
): Promise<{ key: string; uploadUrl: string; contentType: string }> {
	requirePermission(user, "home.manage");
	const f = startSchema.parse(input);
	if (!storage.configured()) {
		throw new ForbiddenError("File storage isn't set up yet.");
	}
	const check = checkHeroVideo(f.fileName, f.size);
	if (!check.ok) throw new ValidationError(check.message, []);
	const key = heroKey("video", randomUUID(), check.ext);
	const uploadUrl = await storage.sign(key, check.contentType, f.size);
	return { key, uploadUrl, contentType: check.contentType };
}

/** Video step 2: it's in storage — check it, then use it. */
export async function _saveHomeVideo(
	user: AppUser,
	input: unknown,
	storage: HeroStorage = realStorage,
): Promise<void> {
	requirePermission(user, "home.manage");
	const f = saveSchema.parse(input);
	const fail = () =>
		new ValidationError("That upload didn't work. Try again.", []);
	if (!isHeroVideoKey(f.key)) throw fail();
	const stored = await storage.head(f.key);
	if (
		!stored ||
		stored.size <= 0 ||
		stored.size > MAX_HERO_VIDEO_BYTES ||
		stored.contentType !== heroVideoType(f.key)
	) {
		if (stored) await storage.remove(f.key);
		throw fail();
	}
	const old = await current();
	if (old?.videoKey === f.key) return;
	await save(user, { videoKey: f.key }, "video added");
	if (old?.videoKey) await storage.remove(old.videoKey);
}

export async function _removeHomeMedia(
	user: AppUser,
	kind: unknown,
	storage: HeroStorage = realStorage,
): Promise<void> {
	requirePermission(user, "home.manage");
	const k = kindSchema.parse(kind);
	const old = await current();
	const key = k === "photo" ? old?.imageKey : old?.videoKey;
	if (!key) return;
	await save(
		user,
		k === "photo" ? { imageKey: null } : { videoKey: null },
		`${k} removed`,
	);
	await storage.remove(key);
}

/** The spot kept in view when the Sunday card crops the photo / video. */
export async function _setHomeFocus(
	user: AppUser,
	input: unknown,
): Promise<{ x: number; y: number }> {
	requirePermission(user, "home.manage");
	const f = focusSchema.parse(input);
	await save(user, { focusX: f.x, focusY: f.y }, "focus moved");
	return f;
}

function refresh() {
	revalidatePath("/my");
	revalidatePath("/admin/home");
}

async function wrap<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
	try {
		const data = await fn();
		refresh();
		return { ok: true, data };
	} catch (err) {
		return toActionError(err);
	}
}

export async function uploadHomePhotoAction(
	formData: FormData,
): Promise<ActionResult<null>> {
	return wrap(async () => {
		const user = await getCurrentUser();
		const file = formData.get("image");
		if (!(file instanceof Blob)) {
			throw new ValidationError("Choose a picture first.", []);
		}
		await _setHomePhoto(user, new Uint8Array(await file.arrayBuffer()));
		return null;
	});
}

export async function removeHomePhotoAction(
	_id: string,
): Promise<ActionResult<null>> {
	return wrap(async () => {
		await _removeHomeMedia(await getCurrentUser(), "photo");
		return null;
	});
}

export async function startHomeVideoUploadAction(input: {
	fileName: string;
	size: number;
}): Promise<
	ActionResult<{ key: string; uploadUrl: string; contentType: string }>
> {
	try {
		const user = await getCurrentUser();
		return { ok: true, data: await _startHomeVideoUpload(user, input) };
	} catch (err) {
		return toActionError(err);
	}
}

export async function saveHomeVideoAction(input: {
	key: string;
}): Promise<ActionResult<null>> {
	return wrap(async () => {
		await _saveHomeVideo(await getCurrentUser(), input);
		return null;
	});
}

export async function removeHomeVideoAction(): Promise<ActionResult<null>> {
	return wrap(async () => {
		await _removeHomeMedia(await getCurrentUser(), "video");
		return null;
	});
}

export async function setHomeFocusAction(input: {
	x: number;
	y: number;
}): Promise<ActionResult<{ x: number; y: number }>> {
	return wrap(async () => _setHomeFocus(await getCurrentUser(), input));
}
