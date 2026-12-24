// Heart City Present media library against a real database (docs/07 § 126):
// folders, the announcements loop, and items that show a video or the loop
// with Ready → Show.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addAnnouncement,
	_archiveBackdrop,
	_createFolder,
	_deleteFolder,
	_moveAnnouncement,
	_moveMedia,
	_renameFolder,
	_saveBackdrop,
	_saveItemSlides,
	_setAnnouncementUntil,
	_setAnnounceSeconds,
	type BackdropStorage,
} from "../actions";
import { positions } from "../frame";
import { getDeck, getMediaLibrary, listBackdrops } from "../queries";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const viewer: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { present: "view" },
};

const key = (n: number) =>
	`present/backdrops/0b0e7c1a-6d5e-4c83-9d0c-2a1f2a3b4c${String(n).padStart(2, "0")}.mp4`;

const storage: BackdropStorage = {
	sign: (async (k: string) => `https://upload/${k}`) as BackdropStorage["sign"],
	head: (async () => ({
		size: 1000,
		contentType: "video/mp4",
	})) as unknown as BackdropStorage["head"],
	remove: (async () => {}) as BackdropStorage["remove"],
	configured: () => true,
};

async function upload(n: number, folderId?: string) {
	return _saveBackdrop(
		admin,
		{ key: key(n), name: `File ${n}`, folderId },
		storage,
	);
}

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("folders", () => {
	it("has the four built-in folders; uploads land where they're put", async () => {
		const a = await upload(1); // no folder → Backdrops
		const b = await upload(2, "folder-announcements");
		const lib = await getMediaLibrary(viewer);
		expect(lib.folders.map((f) => f.name)).toEqual([
			"Announcements",
			"Graphics",
			"Videos",
			"Backdrops",
			"Props",
		]);
		expect(lib.rows.find((r) => r.id === a.id)?.folderId).toBe(
			"folder-backdrops",
		);
		expect(lib.rows.find((r) => r.id === b.id)?.folderId).toBe(
			"folder-announcements",
		);
		// Only the Backdrops folder is offered behind the words.
		const bd = await listBackdrops(viewer);
		expect(bd.backdrops.map((r) => r.id)).toEqual([a.id]);
		await expect(
			_saveBackdrop(admin, { key: key(3), folderId: "nope" }, storage),
		).rejects.toThrow(ValidationError);
	});

	it("editors add, rename, move and remove their own folders", async () => {
		await expect(_createFolder(viewer, { name: "Easter" })).rejects.toThrow(
			ForbiddenError,
		);
		const { id } = await _createFolder(admin, { name: "Easter" });
		await expect(_createFolder(admin, { name: "easter" })).rejects.toThrow(
			ValidationError,
		);
		await _renameFolder(admin, { id, name: "Easter 2027" });
		await expect(
			_renameFolder(admin, { id: "folder-videos", name: "X" }),
		).rejects.toThrow(ValidationError);

		const m = await upload(4);
		await _moveMedia(admin, { id: m.id, folderId: id });
		// Not empty → can't remove.
		await expect(_deleteFolder(admin, { id })).rejects.toThrow(ValidationError);
		await _moveMedia(admin, { id: m.id, folderId: "folder-graphics" });
		await _deleteFolder(admin, { id });
		expect(
			await db.presentMediaFolder.findUnique({ where: { id } }),
		).toBeNull();
		await expect(
			_deleteFolder(admin, { id: "folder-graphics" }),
		).rejects.toThrow(ValidationError);
	});
});

describe("announcements loop", () => {
	it("keeps order, drops ended ones, and leaves when the file is removed", async () => {
		const a = await upload(5, "folder-announcements");
		const b = await upload(6, "folder-announcements");
		const c = await upload(7, "folder-announcements");
		await expect(_addAnnouncement(viewer, { mediaId: a.id })).rejects.toThrow(
			ForbiddenError,
		);
		const la = await _addAnnouncement(admin, { mediaId: a.id });
		await _addAnnouncement(admin, { mediaId: b.id });
		const lc = await _addAnnouncement(admin, { mediaId: c.id });
		// Adding twice is fine.
		await _addAnnouncement(admin, { mediaId: a.id });
		await _moveAnnouncement(admin, { id: lc.id, by: -1 });
		await _setAnnouncementUntil(admin, { id: la.id, showUntil: "2020-01-01" });
		await _setAnnounceSeconds(admin, { seconds: 12 });

		const lib = await getMediaLibrary(admin);
		expect(lib.announcements.map((x) => x.mediaId)).toEqual([a.id, c.id, b.id]);
		expect(lib.announcements[0].ended).toBe(true);
		expect(lib.announceSeconds).toBe(12);

		const deck = await getDeck(admin, "seed-plan-sunday");
		expect(deck?.announcements.map((x) => x.id)).toEqual([c.id, b.id]);
		expect(deck?.loopSeconds).toBe(12);

		await _archiveBackdrop(admin, { id: c.id }, storage);
		expect(await db.presentAnnouncement.count()).toBe(2);
		await expect(_setAnnounceSeconds(admin, { seconds: 1 })).rejects.toThrow();
	});
});

describe("Ready → Show items", () => {
	it("an item can show a video or the loop instead of words", async () => {
		const v = await upload(8, "folder-videos");
		await _saveItemSlides(admin, {
			planItemId: "seed-item-scripture",
			body: "Words",
			mediaId: v.id,
		});
		await _saveItemSlides(admin, {
			planItemId: "seed-item-closing",
			announcements: true,
			mediaId: v.id, // the loop wins
		});
		const deck = await getDeck(admin, "seed-plan-sunday");
		const scripture = deck?.cues.find((c) => c.id === "seed-item-scripture");
		const closing = deck?.cues.find((c) => c.id === "seed-item-closing");
		expect(scripture?.media?.id).toBe(v.id);
		expect(scripture?.media?.sound).toBe(true);
		expect(scripture?.media?.end).toBe("logo");
		expect(closing?.loop).toBe(true);
		expect(closing?.media).toBeNull();
		// Next/Back skip them — they go up with Show.
		const stops = positions(deck?.cues ?? []).map((p) => deck?.cues[p.cue].id);
		expect(stops).not.toContain("seed-item-scripture");
		expect(stops).not.toContain("seed-item-closing");
		// The library lists it for the left panel.
		expect(
			deck?.library
				.find((f) => f.id === "folder-videos")
				?.items.map((i) => i.id),
		).toEqual([v.id]);
		// A used video is archived, not deleted.
		await _archiveBackdrop(admin, { id: v.id }, storage);
		expect(
			(await db.presentBackdrop.findUnique({ where: { id: v.id } }))
				?.archivedAt,
		).not.toBeNull();
	});
});
