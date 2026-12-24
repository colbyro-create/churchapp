// Heart City Present (docs/07 §§ 125–126) — building slides in the leader app.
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
} from "./backdrop-rules";
import { ensureMediaFolders } from "./folders";
import {
	BACKDROPS_FOLDER,
	MAX_FOLDERS,
	maxUploadBytes,
	moveInOrder,
} from "./library-rules";
import {
	announcementSchema,
	announcementUntilSchema,
	announceSecondsSchema,
	createFolderSchema,
	defaultBackdropSchema,
	idSchema,
	itemSlidesSchema,
	linkSongSchema,
	moveAnnouncementSchema,
	moveMediaSchema,
	planBackdropSchema,
	renameBackdropSchema,
	renameFolderSchema,
	saveBackdropSchema,
	songSchema,
	songWordsSchema,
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

/** Change only a song's words, from the operator screen (docs/07 § 128). */
export async function _saveSongWords(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const { id, lyrics } = songWordsSchema.parse(input);
	const r = await db.song.updateMany({
		where: { id, deletedAt: null },
		data: { lyrics },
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
	await checkBackdrop(v.mediaId);
	// One thing on screen per item: the loop wins over a picked video.
	const announcements = item.itemType !== "header" && v.announcements;
	const mediaId = announcements ? null : v.mediaId;
	const data = {
		mediaId,
		announcements,
		sequence: item.itemType === "song" ? v.sequence : null,
		body: item.itemType === "song" ? null : v.body,
		translation: item.itemType === "scripture" ? v.translation : null,
		backdropId: v.backdropId,
		stageNote: v.stageNote,
		hidden: v.hidden,
		// Left out (leader-app form) = keep what the operator set.
		...(v.advanceSeconds !== undefined
			? { advanceSeconds: v.advanceSeconds }
			: {}),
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
	const check = checkBackdropFile(
		f.fileName,
		f.size,
		maxUploadBytes(process.env.PRESENT_MAX_UPLOAD_MB),
	);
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
	const folderId = await folderOrDefault(f.folderId ?? null);
	const stored = await storage.head(f.key);
	if (
		!stored ||
		stored.size <= 0 ||
		stored.size > maxUploadBytes(process.env.PRESENT_MAX_UPLOAD_MB) ||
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
			folderId,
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
			_count: {
				select: {
					plans: true,
					items: true,
					settings: true,
					shownByItems: true,
				},
			},
		},
	});
	if (!b) throw new NotFoundError("PresentBackdrop", id);
	const inUse =
		b._count.plans +
			b._count.items +
			b._count.settings +
			b._count.shownByItems >
		0;
	// Out of the announcements loop either way.
	await db.presentAnnouncement.deleteMany({ where: { mediaId: id } });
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

// ─── Media library folders (docs/07 § 126) ─────────────────────────────────

async function folderOrDefault(folderId: string | null): Promise<string> {
	await ensureMediaFolders();
	if (!folderId) return BACKDROPS_FOLDER;
	const f = await db.presentMediaFolder.findUnique({
		where: { id: folderId },
		select: { id: true },
	});
	if (!f) throw new ValidationError("Pick a folder from the list.", []);
	return f.id;
}

export async function _createFolder(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = createFolderSchema.parse(input);
	await ensureMediaFolders();
	const count = await db.presentMediaFolder.count();
	if (count >= MAX_FOLDERS)
		throw new ValidationError(`You can have up to ${MAX_FOLDERS} folders.`, []);
	const clash = await db.presentMediaFolder.findFirst({
		where: { name: { equals: v.name, mode: "insensitive" } },
		select: { id: true },
	});
	if (clash)
		throw new ValidationError("There's already a folder with that name.", []);
	return db.presentMediaFolder.create({
		data: { name: v.name, kind: "custom" },
		select: { id: true },
	});
}

export async function _renameFolder(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = renameFolderSchema.parse(input);
	const f = await db.presentMediaFolder.findUnique({ where: { id: v.id } });
	if (!f) throw new NotFoundError("PresentMediaFolder", v.id);
	if (f.kind !== "custom")
		throw new ValidationError("The built-in folders keep their names.", []);
	await db.presentMediaFolder.update({
		where: { id: v.id },
		data: { name: v.name },
	});
	return { id: v.id };
}

/** Only an empty folder you made can go. */
export async function _deleteFolder(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const { id } = idSchema.parse(input);
	const f = await db.presentMediaFolder.findUnique({
		where: { id },
		select: {
			kind: true,
			_count: { select: { media: { where: { archivedAt: null } } } },
		},
	});
	if (!f) throw new NotFoundError("PresentMediaFolder", id);
	if (f.kind !== "custom")
		throw new ValidationError("The built-in folders can't be removed.", []);
	if (f._count.media > 0)
		throw new ValidationError("Move or remove what's in it first.", []);
	// Archived media in it fall back to Backdrops.
	await db.presentBackdrop.updateMany({
		where: { folderId: id },
		data: { folderId: BACKDROPS_FOLDER },
	});
	await db.presentMediaFolder.delete({ where: { id } });
	return { id };
}

export async function _moveMedia(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = moveMediaSchema.parse(input);
	const folderId = await folderOrDefault(v.folderId);
	const r = await db.presentBackdrop.updateMany({
		where: { id: v.id, archivedAt: null },
		data: { folderId },
	});
	if (r.count === 0) throw new NotFoundError("PresentBackdrop", v.id);
	return { id: v.id };
}

// ─── Announcements loop (docs/07 § 126) ────────────────────────────────────

export async function _addAnnouncement(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = announcementSchema.parse(input);
	await checkBackdrop(v.mediaId);
	const last = await db.presentAnnouncement.aggregate({
		_max: { sortOrder: true },
	});
	return db.presentAnnouncement.upsert({
		where: { mediaId: v.mediaId },
		create: { mediaId: v.mediaId, sortOrder: (last._max.sortOrder ?? 0) + 1 },
		update: {},
		select: { id: true },
	});
}

export async function _removeAnnouncement(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const { id } = idSchema.parse(input);
	const r = await db.presentAnnouncement.deleteMany({ where: { id } });
	if (r.count === 0) throw new NotFoundError("PresentAnnouncement", id);
	return { id };
}

export async function _moveAnnouncement(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = moveAnnouncementSchema.parse(input);
	await db.$transaction(async (tx) => {
		const rows = await tx.presentAnnouncement.findMany({
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			select: { id: true },
		});
		if (!rows.some((r) => r.id === v.id))
			throw new NotFoundError("PresentAnnouncement", v.id);
		const order = moveInOrder(
			rows.map((r) => r.id),
			v.id,
			v.by,
		);
		for (const [i, rid] of order.entries()) {
			await tx.presentAnnouncement.update({
				where: { id: rid },
				data: { sortOrder: i + 1 },
			});
		}
	});
	return { id: v.id };
}

export async function _setAnnouncementUntil(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = announcementUntilSchema.parse(input);
	const r = await db.presentAnnouncement.updateMany({
		where: { id: v.id },
		data: {
			showUntil: v.showUntil ? new Date(`${v.showUntil}T00:00:00Z`) : null,
		},
	});
	if (r.count === 0) throw new NotFoundError("PresentAnnouncement", v.id);
	return { id: v.id };
}

export async function _setAnnounceSeconds(user: AppUser, input: unknown) {
	requirePermission(user, "present.edit");
	const v = announceSecondsSchema.parse(input);
	await db.presentSettings.upsert({
		where: { id: "main" },
		create: { id: "main", announceSeconds: v.seconds },
		update: { announceSeconds: v.seconds },
	});
	return v;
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
	if (msg) redirect(`/slides/songs/new?msg=${encodeURIComponent(msg)}`);
	revalidatePath("/slides/songs");
	redirect(`/slides/songs/${id}?done=${encodeURIComponent("Song added.")}`);
}

export async function updateSongFormAction(formData: FormData) {
	const id = str(formData, "id");
	return run(
		formData,
		`/slides/songs/${id}`,
		(user) => _updateSong(user, { id, ...songInput(formData) }),
		"Saved.",
	);
}

export async function deleteSongFormAction(formData: FormData) {
	return run(
		formData,
		"/slides/songs",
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
				mediaId:
					str(formData, "show") === "media"
						? str(formData, "mediaId") || null
						: null,
				announcements: str(formData, "show") === "announcements",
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
		"/slides/media",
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
		"/slides/media",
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
		"/slides/media",
		(user) => _archiveBackdrop(user, { id: str(formData, "id") }),
		"Backdrop removed.",
	);
}

export async function createFolderFormAction(formData: FormData) {
	return run(
		formData,
		"/slides/media",
		(user) => _createFolder(user, { name: str(formData, "name") }),
		"Folder added.",
	);
}

export async function renameFolderFormAction(formData: FormData) {
	return run(
		formData,
		"/slides/media",
		(user) =>
			_renameFolder(user, {
				id: str(formData, "id"),
				name: str(formData, "name"),
			}),
		"Saved.",
	);
}

export async function deleteFolderFormAction(formData: FormData) {
	return run(
		formData,
		"/slides/media",
		(user) => _deleteFolder(user, { id: str(formData, "id") }),
		"Folder removed.",
	);
}

export async function moveMediaFormAction(formData: FormData) {
	return run(
		formData,
		"/slides/media",
		(user) =>
			_moveMedia(user, {
				id: str(formData, "id"),
				folderId: str(formData, "folderId"),
			}),
		"Moved.",
	);
}

export async function addAnnouncementFormAction(formData: FormData) {
	return run(
		formData,
		"/slides/media/announcements",
		(user) => _addAnnouncement(user, { mediaId: str(formData, "mediaId") }),
		"Added to the announcements loop.",
	);
}

export async function removeAnnouncementFormAction(formData: FormData) {
	return run(
		formData,
		"/slides/media/announcements",
		(user) => _removeAnnouncement(user, { id: str(formData, "id") }),
		"Taken out of the loop.",
	);
}

export async function moveAnnouncementFormAction(formData: FormData) {
	return run(formData, "/slides/media/announcements", (user) =>
		_moveAnnouncement(user, {
			id: str(formData, "id"),
			by: str(formData, "by") === "up" ? -1 : 1,
		}),
	);
}

export async function setAnnouncementUntilFormAction(formData: FormData) {
	return run(
		formData,
		"/slides/media/announcements",
		(user) =>
			_setAnnouncementUntil(user, {
				id: str(formData, "id"),
				showUntil: str(formData, "showUntil") || null,
			}),
		"Saved.",
	);
}

export async function setAnnounceSecondsFormAction(formData: FormData) {
	return run(
		formData,
		"/slides/media/announcements",
		(user) => _setAnnounceSeconds(user, { seconds: str(formData, "seconds") }),
		"Saved.",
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
	folderId?: string | null;
}): Promise<ActionResult<{ id: string }>> {
	try {
		const user = await getCurrentUser();
		const r = await _saveBackdrop(user, input);
		revalidatePath("/slides/media");
		return { ok: true, data: r };
	} catch (err) {
		return toActionError(err);
	}
}
