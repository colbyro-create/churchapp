// Kids take-home lessons (docs/07 § 139): leaders add one lesson per week
// (Sunday – Saturday) with notes, a memory verse, files and links.
// Everything here needs kids.manage (admin, staff, Kids editors).
// Files go straight from the browser to private storage with a signed link,
// then saveKidsFile checks the stored object before the row is written.
// Only object keys are stored, never file URLs.

"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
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
	checkKidsFile,
	cleanLink,
	extOf,
	isKeyForWeek,
	KIDS_TYPES,
	kidsKey,
	MAX_KIDS_BYTES,
	sundayOf,
} from "./rules";
import {
	addLinkSchema,
	createWeekSchema,
	itemIdSchema,
	moveItemSchema,
	saveFileSchema,
	startUploadSchema,
	updateWeekSchema,
	weekIdSchema,
} from "./schema";

export type KidsStorage = {
	sign: typeof signUpload;
	head: typeof headObject;
	remove: typeof deleteObject;
	configured: () => boolean;
};
const realStorage: KidsStorage = {
	sign: signUpload,
	head: headObject,
	remove: deleteObject,
	configured: isStorageConfigured,
};

const asDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

function sunday(ymd: string): string {
	const s = sundayOf(ymd);
	if (!s) {
		throw new ValidationError("Pick a date.", [
			{ path: ["weekOf"], message: "Pick a date." },
		]);
	}
	return s;
}

async function requireWeek(id: string) {
	const w = await db.kidsWeek.findFirst({
		where: { id, deletedAt: null },
		select: { id: true, title: true },
	});
	if (!w) throw new NotFoundError("KidsWeek", id);
	return w;
}

async function weekTaken(weekOf: string, exceptId?: string) {
	const other = await db.kidsWeek.findFirst({
		where: {
			weekOf: asDate(weekOf),
			deletedAt: null,
			...(exceptId ? { id: { not: exceptId } } : {}),
		},
		select: { id: true },
	});
	if (other) {
		throw new ConflictError(
			"That week already has a lesson. Open it from the list instead.",
		);
	}
}

/** Start a week's lesson. The date moves to that week's Sunday. */
export async function _createKidsWeek(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = createWeekSchema.parse(input);
	requirePermission(user, "kids.manage");
	const weekOf = sunday(f.weekOf);
	await weekTaken(weekOf);
	return db.$transaction(async (tx) => {
		const { id } = await tx.kidsWeek.create({
			data: {
				weekOf: asDate(weekOf),
				title: f.title,
				updatedByUserId: user.id,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "kids.week_created",
				entityType: "KidsWeek",
				entityId: id,
				metadata: { weekOf, title: f.title },
			},
			tx,
		);
		return { id };
	});
}

/** Change a week's words, date or Ready setting. */
export async function _updateKidsWeek(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = updateWeekSchema.parse(input);
	requirePermission(user, "kids.manage");
	await requireWeek(f.id);
	const weekOf = sunday(f.weekOf);
	await weekTaken(weekOf, f.id);
	await db.kidsWeek.update({
		where: { id: f.id },
		data: {
			weekOf: asDate(weekOf),
			title: f.title,
			bigIdea: f.bigIdea,
			memoryVerse: f.memoryVerse,
			verseRef: f.verseRef,
			body: f.body,
			ready: f.ready,
			updatedByUserId: user.id,
		},
	});
	return { id: f.id };
}

/** Delete a week and its files. */
export async function _deleteKidsWeek(
	user: AppUser,
	input: unknown,
	storage: KidsStorage = realStorage,
): Promise<void> {
	const { id } = weekIdSchema.parse(input);
	requirePermission(user, "kids.manage");
	const w = await requireWeek(id);
	const files = await db.kidsWeekItem.findMany({
		where: { weekId: id, fileKey: { not: null } },
		select: { fileKey: true },
	});
	await db.$transaction(async (tx) => {
		await tx.kidsWeekItem.deleteMany({ where: { weekId: id } });
		await tx.kidsWeek.update({
			where: { id },
			data: { deletedAt: new Date(), ready: false },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "kids.week_deleted",
				entityType: "KidsWeek",
				entityId: id,
				metadata: { title: w.title },
			},
			tx,
		);
	});
	for (const f of files) {
		if (f.fileKey) await storage.remove(f.fileKey).catch(() => undefined);
	}
}

async function nextSort(weekId: string): Promise<number> {
	const last = await db.kidsWeekItem.findFirst({
		where: { weekId },
		orderBy: { sortOrder: "desc" },
		select: { sortOrder: true },
	});
	return (last?.sortOrder ?? -1) + 1;
}

/** Add a link (YouTube videos play right on the page). */
export async function _addKidsLink(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = addLinkSchema.parse(input);
	requirePermission(user, "kids.manage");
	await requireWeek(f.weekId);
	const url = cleanLink(f.url);
	if (!url) {
		throw new ValidationError("That link doesn't look right.", [
			{ path: ["url"], message: "Paste a link that starts with https://" },
		]);
	}
	const { id } = await db.kidsWeekItem.create({
		data: {
			weekId: f.weekId,
			kind: "link",
			title: f.title,
			description: f.description,
			url,
			sortOrder: await nextSort(f.weekId),
			createdByUserId: user.id,
		},
		select: { id: true },
	});
	return { id };
}

/** Step 1 of a file: check it and hand back a signed upload link. */
export async function _startKidsUpload(
	user: AppUser,
	input: unknown,
	storage: KidsStorage = realStorage,
): Promise<{ key: string; uploadUrl: string; contentType: string }> {
	const f = startUploadSchema.parse(input);
	requirePermission(user, "kids.manage");
	await requireWeek(f.weekId);
	if (!storage.configured()) {
		throw new ForbiddenError("File storage isn't set up yet.");
	}
	const check = checkKidsFile(f.fileName, f.size);
	if (!check.ok) throw new ValidationError(check.message, []);
	const key = kidsKey(f.weekId, randomUUID(), check.ext);
	const uploadUrl = await storage.sign(key, check.contentType, f.size);
	return { key, uploadUrl, contentType: check.contentType };
}

/** Step 2 of a file: it's in storage — check it, then save the row. */
export async function _saveKidsFile(
	user: AppUser,
	input: unknown,
	storage: KidsStorage = realStorage,
): Promise<{ id: string }> {
	const f = saveFileSchema.parse(input);
	requirePermission(user, "kids.manage");
	await requireWeek(f.weekId);
	if (!isKeyForWeek(f.key, f.weekId)) {
		throw new ValidationError("That upload didn't work. Try again.", []);
	}
	const expectedType = KIDS_TYPES[extOf(f.key)];
	const stored = await storage.head(f.key);
	if (
		!stored ||
		stored.size <= 0 ||
		stored.size > MAX_KIDS_BYTES ||
		stored.contentType !== expectedType
	) {
		if (stored) await storage.remove(f.key);
		throw new ValidationError("That upload didn't work. Try again.", []);
	}
	if (await db.kidsWeekItem.findFirst({ where: { fileKey: f.key } })) {
		throw new ValidationError("That file was already added.", []);
	}
	const { id } = await db.kidsWeekItem.create({
		data: {
			weekId: f.weekId,
			kind: "file",
			title: f.title || f.fileName,
			description: f.description,
			fileKey: f.key,
			fileName: f.fileName,
			fileType: expectedType,
			fileSize: stored.size,
			sortOrder: await nextSort(f.weekId),
			createdByUserId: user.id,
		},
		select: { id: true },
	});
	return { id };
}

/** Remove a file or link (and the file from storage). */
export async function _removeKidsItem(
	user: AppUser,
	input: unknown,
	storage: KidsStorage = realStorage,
): Promise<{ weekId: string }> {
	const { itemId } = itemIdSchema.parse(input);
	requirePermission(user, "kids.manage");
	const item = await db.kidsWeekItem.findFirst({
		where: { id: itemId, week: { deletedAt: null } },
		select: { id: true, weekId: true, fileKey: true },
	});
	if (!item) throw new NotFoundError("KidsWeekItem", itemId);
	await db.kidsWeekItem.delete({ where: { id: item.id } });
	if (item.fileKey) await storage.remove(item.fileKey).catch(() => undefined);
	return { weekId: item.weekId };
}

/** Move a file or link one place up or down. */
export async function _moveKidsItem(
	user: AppUser,
	input: unknown,
): Promise<{ weekId: string }> {
	const f = moveItemSchema.parse(input);
	requirePermission(user, "kids.manage");
	const item = await db.kidsWeekItem.findFirst({
		where: { id: f.itemId, week: { deletedAt: null } },
		select: { id: true, weekId: true },
	});
	if (!item) throw new NotFoundError("KidsWeekItem", f.itemId);
	await db.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM kids_weeks WHERE id = ${item.weekId} FOR UPDATE`;
		const all = await tx.kidsWeekItem.findMany({
			where: { weekId: item.weekId },
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			select: { id: true },
		});
		const i = all.findIndex((x) => x.id === item.id);
		const j = f.dir === "up" ? i - 1 : i + 1;
		if (i < 0 || j < 0 || j >= all.length) return;
		[all[i], all[j]] = [all[j], all[i]];
		for (const [n, x] of all.entries()) {
			await tx.kidsWeekItem.update({
				where: { id: x.id },
				data: { sortOrder: n },
			});
		}
	});
	return { weekId: item.weekId };
}

// ─── Wrappers ──────────────────────────────────────────────────────────────

function refresh() {
	revalidatePath("/kids", "layout");
	revalidatePath("/my/kids", "layout");
}

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

function msgOf(err: unknown): string {
	const e = toActionError(err);
	if (e.error.code === "UNKNOWN") throw err;
	return e.error.issues?.[0]?.message ?? e.error.message;
}

export async function createKidsWeekFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let id: string;
	try {
		({ id } = await _createKidsWeek(user, {
			weekOf: str(formData, "weekOf"),
			title: str(formData, "title"),
		}));
	} catch (err) {
		redirect(`/kids/new?msg=${encodeURIComponent(msgOf(err))}`);
	}
	refresh();
	redirect(`/kids/${id}`);
}

export async function updateKidsWeekFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	try {
		await _updateKidsWeek(user, {
			id,
			weekOf: str(formData, "weekOf"),
			title: str(formData, "title"),
			bigIdea: str(formData, "bigIdea"),
			memoryVerse: str(formData, "memoryVerse"),
			verseRef: str(formData, "verseRef"),
			body: str(formData, "body"),
			ready: formData.get("ready") === "on",
		});
	} catch (err) {
		redirect(`/kids/${id}?msg=${encodeURIComponent(msgOf(err))}`);
	}
	refresh();
	redirect(`/kids/${id}?done=${encodeURIComponent("Saved.")}`);
}

export async function deleteKidsWeekFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	try {
		await _deleteKidsWeek(user, { id });
	} catch (err) {
		redirect(`/kids/${id}?msg=${encodeURIComponent(msgOf(err))}`);
	}
	refresh();
	redirect(`/kids?done=${encodeURIComponent("Lesson deleted.")}`);
}

export async function addKidsLinkFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const weekId = str(formData, "weekId");
	try {
		await _addKidsLink(user, {
			weekId,
			title: str(formData, "title"),
			url: str(formData, "url"),
			description: str(formData, "description"),
		});
	} catch (err) {
		redirect(`/kids/${weekId}?msg=${encodeURIComponent(msgOf(err))}#add`);
	}
	refresh();
	redirect(`/kids/${weekId}?done=${encodeURIComponent("Link added.")}#items`);
}

export async function removeKidsItemFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const { weekId } = await _removeKidsItem(user, {
		itemId: str(formData, "itemId"),
	});
	refresh();
	redirect(`/kids/${weekId}#items`);
}

export async function moveKidsItemFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const { weekId } = await _moveKidsItem(user, {
		itemId: str(formData, "itemId"),
		dir: str(formData, "dir"),
	});
	refresh();
	redirect(`/kids/${weekId}#items`);
}

export async function startKidsUploadAction(input: {
	weekId: string;
	fileName: string;
	size: number;
}): Promise<
	ActionResult<{ key: string; uploadUrl: string; contentType: string }>
> {
	try {
		const user = await getCurrentUser();
		return { ok: true, data: await _startKidsUpload(user, input) };
	} catch (err) {
		return toActionError(err);
	}
}

export async function saveKidsFileAction(input: {
	weekId: string;
	key: string;
	fileName: string;
	title: string;
	description: string;
}): Promise<ActionResult<{ id: string }>> {
	try {
		const user = await getCurrentUser();
		const data = await _saveKidsFile(user, input);
		refresh();
		return { ok: true, data };
	} catch (err) {
		return toActionError(err);
	}
}
