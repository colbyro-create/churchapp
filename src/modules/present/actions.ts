// Heart City Present (docs/07 § 125) — building slides in the leader app.
//
// Permissions: every change here is `present.edit` (admin, staff, Present
// editors). Song lyrics, this week's slides, backdrops. Files go straight
// from the browser to private storage (signed link) and are checked before
// saving; object keys only, never URLs.

"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import { type AppUser, getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	deleteObject,
	headObject,
	isStorageConfigured,
	signUpload,
} from "@/lib/storage/s3";
import {
	backdropKey,
	backdropType,
	checkBackdropFile,
	isBackdropKey,
	MAX_BACKDROP_BYTES,
} from "./backdrop-rules";
import {
	defaultBackdropSchema,
	idSchema,
	itemSlidesSchema,
	linkSongSchema,
	planBackdropSchema,
	renameBackdropSchema,
	saveBackdropSchema,
	songSchema,
	startBackdropSchema,
	updateSongSchema,
} from "./schema";

export type BackdropStorage = {
	sign: typeof signUpload;
	head: typeof headObject;
	remove: typeof deleteObject;
	configured: () => boolean;
};
const realStorage: BackdropStorage = {
	sign: signUpload,
	head: headObject,
	remove: deleteObject,
	configured: isStorageConfigured,
};

// ─── Songs ─────────────────────────────────────────────────────────────────

export async function _createSong(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = songSchema.parse(input);
	return db.song.create({ data: v, select: { id: true } });
}

export async function _updateSong(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const { id, ...v } = updateSongSchema.parse(input);
	const r = await db.song.updateMany({
		where: { id, deletedAt: null },
		data: v,
	});
	if (r.count === 0) throw new NotFoundError("Song", id);
	return { id };
}

export async function _deleteSong(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const { id } = idSchema.parse(input);
	const r = await db.song.updateMany({
		where: { id, deletedAt: null },
		data: { deletedAt: new Date() },
	});
	if (r.count === 0) throw new NotFoundError("Song", id);
	await audit({
		actorUserId: user.id,
		action: "song.deleted",
		entityType: "Song",
		entityId: id,
	});
	return { id };
}

async function livePlanItem(planItemId: string) {
	const item = await db.servicePlanItem.findFirst({
		where: { id: planItemId, plan: { deletedAt: null } },
		select: { id: true, planId: true, itemType: true },
	});
	if (!item) throw new NotFoundError("ServicePlanItem", planItemId);
	return item;
}

async function checkBackdrop(id: string | null) {
	if (!id) return;
	const b = await db.presentBackdrop.findFirst({
		where: { id, archivedAt: null },
		select: { id: true },
	});
	if (!b) throw new ValidationError("Pick a backdrop from the list.", []);
}

/** Tie a song item in the plan to a song in the library (or untie it). */
export async function _linkItemSong(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = linkSongSchema.parse(input);
	const item = await livePlanItem(v.planItemId);
	if (item.itemType !== "song")
		throw new ValidationError("Only songs can use the song library.", []);
	if (v.songId) {
		const s = await db.song.findFirst({
			where: { id: v.songId, deletedAt: null },
			select: { id: true },
		});
		if (!s) throw new NotFoundError("Song", v.songId);
	}
	await db.servicePlanItem.update({
		where: { id: item.id },
		data: { refSongId: v.songId },
	});
	return { planId: item.planId };
}

/** Make a library song from a plan item's title and tie it in one go. */
export async function _createSongForItem(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const { id } = idSchema.parse(input);
	const item = await livePlanItem(id);
	if (item.itemType !== "song")
		throw new ValidationError("Only songs can use the song library.", []);
	const full = await db.servicePlanItem.findUniqueOrThrow({
		where: { id },
		select: { title: true },
	});
	const song = await _createSong(user, { title: full.title.slice(0, 120) });
	await db.servicePlanItem.update({
		where: { id },
		data: { refSongId: song.id },
	});
	return { songId: song.id, planId: item.planId };
}

// ─── This week's slides ────────────────────────────────────────────────────

export async function _saveItemSlides(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = itemSlidesSchema.parse(input);
	const item = await livePlanItem(v.planItemId);
	await checkBackdrop(v.backdropId);
	const data = {
		sequence: item.itemType === "song" ? v.sequence : null,
		body: item.itemType === "song" ? null : v.body,
		translation: item.itemType === "scripture" ? v.translation : null,
		backdropId: v.backdropId,
		stageNote: v.stageNote,
		hidden: v.hidden,
		updatedByUserId: user.id,
	};
	await db.presentItem.upsert({
		where: { planItemId: item.id },
		create: { planItemId: item.id, ...data },
		update: data,
	});
	return { planId: item.planId };
}

export async function _setPlanBackdrop(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = planBackdropSchema.parse(input);
	await checkBackdrop(v.backdropId);
	const r = await db.servicePlan.updateMany({
		where: { id: v.planId, deletedAt: null },
		data: { presentBackdropId: v.backdropId },
	});
	if (r.count === 0) throw new NotFoundError("ServicePlan", v.planId);
	return { planId: v.planId };
}

export async function _setDefaultBackdrop(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = defaultBackdropSchema.parse(input);
	await checkBackdrop(v.backdropId);
	await db.presentSettings.upsert({
		where: { id: "main" },
		create: { id: "main", defaultBackdropId: v.backdropId },
		update: { defaultBackdropId: v.backdropId },
	});
	return v;
}

// ─── Backdrops ─────────────────────────────────────────────────────────────

/** Upload step 1: check the file and hand back a signed upload link. */
export async function _startBackdropUpload(
	user: AppUser,
	input: unknown,
	storage: BackdropStorage = realStorage,
): Promise<{ key: string; uploadUrl: string; contentType: string }> {
	requirePermission(user, "present.edit");
	const f = startBackdropSchema.parse(input);
	if (!storage.configured())
		throw new ForbiddenError("File storage isn't set up yet.");
	const check = checkBackdropFile(f.fileName, f.size);
	if (!check.ok) throw new ValidationError(check.message, []);
	const key = backdropKey(randomUUID(), check.ext);
	const uploadUrl = await storage.sign(key, check.contentType, f.size);
	return { key, uploadUrl, contentType: check.contentType };
}

/** Upload step 2: it's in storage — check it, then add it to the library. */
export async function _saveBackdrop(
	user: AppUser,
	input: unknown,
	storage: BackdropStorage = realStorage,
): Promise<{ id: string }> {
	requirePermission(user, "present.edit");
	const f = saveBackdropSchema.parse(input);
	const fail = () =>
		new ValidationError("That upload didn't work. Try again.", []);
	const type = backdropType(f.key);
	if (!isBackdropKey(f.key) || !type) throw fail();
	const existing = await db.presentBackdrop.findUnique({
		where: { storageKey: f.key },
		select: { id: true },
	});
	if (existing) return existing;
	const stored = await storage.head(f.key);
	if (
		!stored ||
		stored.size <= 0 ||
		stored.size > MAX_BACKDROP_BYTES ||
		stored.contentType !== type.contentType
	) {
		if (stored) await storage.remove(f.key);
		throw fail();
	}
	const row = await db.presentBackdrop.create({
		data: {
			name: f.name?.trim() || "Backdrop",
			kind: type.kind,
			storageKey: f.key,
			contentType: type.contentType,
			sizeBytes: stored.size,
			createdByUserId: user.id,
		},
		select: { id: true },
	});
	await audit({
		actorUserId: user.id,
		action: "present.backdrop_added",
		entityType: "PresentBackdrop",
		entityId: row.id,
	});
	return row;
}

export async function _renameBackdrop(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = renameBackdropSchema.parse(input);
	const r = await db.presentBackdrop.updateMany({
		where: { id: v.id },
		data: { name: v.name },
	});
	if (r.count === 0) throw new NotFoundError("PresentBackdrop", v.id);
	return { id: v.id };
}

/**
 * Remove from the library. The file stays in storage (past services may
 * still show it) until it's no longer used anywhere.
 */
export async function _archiveBackdrop(
	user: AppUser,
	input: unknown,
	storage: BackdropStorage = realStorage,
) {
	requirePermission(user, "present.edit");
	const { id } = idSchema.parse(input);
	const b = await db.presentBackdrop.findUnique({
		where: { id },
		select: {
			id: true,
			storageKey: true,
			_count: { select: { plans: true, items: true, settings: true } },
		},
	});
	if (!b) throw new NotFoundError("PresentBackdrop", id);
	const inUse = b._count.plans + b._count.items + b._count.settings > 0;
	if (inUse) {
		await db.presentBackdrop.update({
			where: { id },
			data: { archivedAt: new Date() },
		});
	} else {
		await db.presentBackdrop.delete({ where: { id } });
		await storage.remove(b.storageKey).catch(() => {});
	}
	await audit({
		actorUserId: user.id,
		action: "present.backdrop_removed",
		entityType: "PresentBackdrop",
		entityId: id,
		metadata: { kept: inUse },
	});
	return { id };
}

// ─── Form actions ──────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

/** Back to a Services / Present page only. */
function back(formData: FormData, fallback: string): string {
	const b = str(formData, "back");
	return /^\/(services|present)(\/[\w-]+)*(\?[\w=&%.-]*)?(#[\w-]+)?$/.test(b)
		? b
		: fallback;
}

async function run(
	formData: FormData,
	fallback: string,
	fn: (user: AppUser) => Promise<unknown>,
	done?: string,
): Promise<never> {
	const user = await getCurrentUser();
	const to = back(formData, fallback);
	let msg: string | null = null;
	try {
		await fn(user);
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/services", "layout");
	revalidatePath("/present", "layout");
	const [path, hash] = to.split("#");
	const sep = path.includes("?") ? "&" : "?";
	const tail = hash ? `#${hash}` : "";
	if (msg) redirect(`${path}${sep}msg=${encodeURIComponent(msg)}${tail}`);
	redirect(done ? `${path}${sep}done=${encodeURIComponent(done)}${tail}` : to);
}

const songInput = (formData: FormData) => ({
	title: str(formData, "title"),
	author: str(formData, "author"),
	ccliNumber: str(formData, "ccliNumber"),
	defaultKey: str(formData, "defaultKey"),
	lyrics: str(formData, "lyrics"),
	sequence: str(formData, "sequence"),
});

export async function createSongFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let id: string | null = null;
	let msg: string | null = null;
	try {
		id = (await _createSong(user, songInput(formData))).id;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	if (msg) redirect(`/services/songs/new?msg=${encodeURIComponent(msg)}`);
	revalidatePath("/services/songs");
	redirect(`/services/songs/${id}?done=${encodeURIComponent("Song added.")}`);
}

export async function updateSongFormAction(formData: FormData) {
	const id = str(formData, "id");
	return run(
		formData,
		`/services/songs/${id}`,
		(user) => _updateSong(user, { id, ...songInput(formData) }),
		"Saved.",
	);
}

export async function deleteSongFormAction(formData: FormData) {
	return run(
		formData,
		"/services/songs",
		(user) => _deleteSong(user, { id: str(formData, "id") }),
		"Song removed.",
	);
}

export async function linkItemSongFormAction(formData: FormData) {
	return run(
		formData,
		"/services",
		(user) =>
			_linkItemSong(user, {
				planItemId: str(formData, "planItemId"),
				songId: str(formData, "songId") || null,
			}),
		"Song linked.",
	);
}

export async function createSongForItemFormAction(formData: FormData) {
	return run(
		formData,
		"/services",
		(user) => _createSongForItem(user, { id: str(formData, "planItemId") }),
		"Song added to the library. Paste its lyrics next.",
	);
}

export async function saveItemSlidesFormAction(formData: FormData) {
	return run(
		formData,
		"/services",
		(user) =>
			_saveItemSlides(user, {
				planItemId: str(formData, "planItemId"),
				sequence: str(formData, "sequence"),
				body: str(formData, "body"),
				translation: str(formData, "translation") || null,
				backdropId: str(formData, "backdropId") || null,
				stageNote: str(formData, "stageNote"),
				hidden: str(formData, "hidden") === "on",
			}),
		"Saved.",
	);
}

export async function setPlanBackdropFormAction(formData: FormData) {
	return run(
		formData,
		"/services",
		(user) =>
			_setPlanBackdrop(user, {
				planId: str(formData, "planId"),
				backdropId: str(formData, "backdropId") || null,
			}),
		"Backdrop saved.",
	);
}

export async function setDefaultBackdropFormAction(formData: FormData) {
	return run(
		formData,
		"/services/backdrops",
		(user) =>
			_setDefaultBackdrop(user, {
				backdropId: str(formData, "backdropId") || null,
			}),
		"Default backdrop saved.",
	);
}

export async function renameBackdropFormAction(formData: FormData) {
	return run(
		formData,
		"/services/backdrops",
		(user) =>
			_renameBackdrop(user, {
				id: str(formData, "id"),
				name: str(formData, "name"),
			}),
		"Saved.",
	);
}

export async function archiveBackdropFormAction(formData: FormData) {
	return run(
		formData,
		"/services/backdrops",
		(user) => _archiveBackdrop(user, { id: str(formData, "id") }),
		"Backdrop removed.",
	);
}

export async function startBackdropUploadAction(input: {
	fileName: string;
	size: number;
}): Promise<
	ActionResult<{ key: string; uploadUrl: string; contentType: string }>
> {
	try {
		const user = await getCurrentUser();
		return { ok: true, data: await _startBackdropUpload(user, input) };
	} catch (err) {
		return toActionError(err);
	}
}

export async function saveBackdropAction(input: {
	key: string;
	name?: string;
}): Promise<ActionResult<{ id: string }>> {
	try {
		const user = await getCurrentUser();
		const r = await _saveBackdrop(user, input);
		revalidatePath("/services/backdrops");
		return { ok: true, data: r };
	} catch (err) {
		return toActionError(err);
	}
}
