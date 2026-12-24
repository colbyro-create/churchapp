// Heart City Present against a real database (docs/07 § 125): only Present
// editors change songs, slides and backdrops; viewers can read; uploads are
// checked before they're saved; used backdrops are archived, not deleted.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_archiveBackdrop,
	_createSong,
	_createSongForItem,
	_linkItemSong,
	_saveBackdrop,
	_saveItemSlides,
	_setDefaultBackdrop,
	_setPlanBackdrop,
	_startBackdropUpload,
	_updateSong,
	type BackdropStorage,
} from "../actions";
import { getDeck, listPresentPlans, listSongs } from "../queries";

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
const leader = (level?: "view" | "edit"): AppUser => ({
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: level ? { present: level } : {},
});
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

const KEY = "present/backdrops/0b0e7c1a-6d5e-4c83-9d0c-2a1f2a3b4c5d.mp4";

function fakeStorage(head?: { size: number; contentType: string } | null) {
	const removed: string[] = [];
	const storage: BackdropStorage = {
		sign: (async (key: string) =>
			`https://upload/${key}`) as BackdropStorage["sign"],
		head: (async () => head ?? null) as unknown as BackdropStorage["head"],
		remove: (async (key: string) => {
			removed.push(key);
		}) as BackdropStorage["remove"],
		configured: () => true,
	};
	return { storage, removed };
}

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("permissions", () => {
	it("viewers read, editors change, others are refused", async () => {
		await expect(_createSong(leader("view"), { title: "X" })).rejects.toThrow(
			ForbiddenError,
		);
		await expect(_createSong(member, { title: "X" })).rejects.toThrow(
			ForbiddenError,
		);
		await expect(listSongs(leader())).rejects.toThrow(ForbiddenError);
		await expect(getDeck(member, "seed-plan-sunday")).rejects.toThrow(
			ForbiddenError,
		);
		const { id } = await _createSong(leader("edit"), {
			title: "Amazing Grace",
		});
		const rows = await listSongs(leader("view"));
		expect(rows.map((r) => r.id)).toContain(id);
		expect(await listPresentPlans(leader("view"))).not.toHaveLength(0);
	});
});

describe("songs and slides", () => {
	it("a linked song's lyrics become this week's slides, in this week's order", async () => {
		const { id } = await _createSong(admin, {
			title: "Amazing Grace",
			author: "John Newton",
			ccliNumber: "22025",
			lyrics:
				"[Verse 1]\nAmazing grace! How sweet the sound\nThat saved a wretch like me!\n\n[Verse 2]\n'Twas grace that taught my heart to fear,\nAnd grace my fears relieved;",
			sequence: "V1, V2",
		});
		await _linkItemSong(admin, {
			planItemId: "seed-item-opening",
			songId: id,
		});
		let deck = await getDeck(admin, "seed-plan-sunday");
		const song = deck?.cues.find((c) => c.id === "seed-item-opening");
		expect(song?.slides.map((s) => s.label)).toEqual(["Verse 1", "Verse 2"]);
		expect(song?.credit).toBe("Amazing Grace · John Newton · CCLI Song #22025");

		await _saveItemSlides(admin, {
			planItemId: "seed-item-opening",
			sequence: "V2, V1, V2",
			body: "ignored for songs",
			stageNote: "Soft start",
		});
		deck = await getDeck(admin, "seed-plan-sunday");
		const again = deck?.cues.find((c) => c.id === "seed-item-opening");
		expect(again?.slides.map((s) => s.label)).toEqual([
			"Verse 2",
			"Verse 1",
			"Verse 2",
		]);
		expect(again?.stageNote).toBe("Soft start");
		const row = await db.presentItem.findUniqueOrThrow({
			where: { planItemId: "seed-item-opening" },
		});
		expect(row.body).toBeNull();

		await _updateSong(admin, { id, title: "Amazing Grace", lyrics: "" });
		deck = await getDeck(admin, "seed-plan-sunday");
		expect(deck?.cues.find((c) => c.id === "seed-item-opening")?.empty).toBe(
			"No lyrics yet.",
		);
	});

	it("scripture gets its passage and translation; hidden items drop out", async () => {
		await _saveItemSlides(admin, {
			planItemId: "seed-item-scripture",
			body: "In the beginning was the Word\n\nand the Word was with God",
			translation: "ESV",
		});
		let deck = await getDeck(admin, "seed-plan-sunday");
		const s = deck?.cues.find((c) => c.id === "seed-item-scripture");
		expect(s?.slides).toHaveLength(2);
		expect(s?.slides[0].caption).toBe("John 1:1-14 (ESV)");
		await _saveItemSlides(admin, {
			planItemId: "seed-item-scripture",
			hidden: true,
		});
		deck = await getDeck(admin, "seed-plan-sunday");
		expect(deck?.cues.some((c) => c.id === "seed-item-scripture")).toBe(false);
	});

	it("only songs use the library; a new song can be made from the item", async () => {
		await expect(
			_linkItemSong(admin, { planItemId: "seed-item-scripture", songId: null }),
		).rejects.toThrow(ValidationError);
		const r = await _createSongForItem(admin, { id: "seed-item-closing" });
		const item = await db.servicePlanItem.findUniqueOrThrow({
			where: { id: "seed-item-closing" },
			include: { refSong: true },
		});
		expect(item.refSongId).toBe(r.songId);
		expect(item.refSong?.title).toBe("Closing Song — Doxology");
	});
});

describe("backdrops", () => {
	it("checks the file before and after upload", async () => {
		const { storage } = fakeStorage();
		await expect(
			_startBackdropUpload(admin, { fileName: "x.gif", size: 10 }, storage),
		).rejects.toThrow(ValidationError);
		await expect(
			_startBackdropUpload(
				admin,
				{ fileName: "x.mp4", size: 60 * 1024 * 1024 },
				storage,
			),
		).rejects.toThrow(ValidationError);
		const ok = await _startBackdropUpload(
			admin,
			{ fileName: "Ocean.mp4", size: 1000 },
			storage,
		);
		expect(ok.key).toMatch(/^present\/backdrops\/[0-9a-f-]{36}\.mp4$/);
		expect(ok.contentType).toBe("video/mp4");

		const wrong = fakeStorage({ size: 1000, contentType: "image/png" });
		await expect(
			_saveBackdrop(admin, { key: KEY }, wrong.storage),
		).rejects.toThrow(ValidationError);
		expect(wrong.removed).toEqual([KEY]);
		await expect(
			_saveBackdrop(admin, { key: "people/photos/x.mp4" }, wrong.storage),
		).rejects.toThrow(ValidationError);
	});

	it("saves, shows behind the service, and is archived (not deleted) once used", async () => {
		const good = fakeStorage({ size: 1000, contentType: "video/mp4" });
		await expect(
			_saveBackdrop(leader("view"), { key: KEY }, good.storage),
		).rejects.toThrow(ForbiddenError);
		const { id } = await _saveBackdrop(
			admin,
			{ key: KEY, name: "Ocean" },
			good.storage,
		);
		// Saving the same upload twice gives the same backdrop.
		expect((await _saveBackdrop(admin, { key: KEY }, good.storage)).id).toBe(
			id,
		);
		const audit = await db.auditLog.count({
			where: { action: "present.backdrop_added", entityId: id },
		});
		expect(audit).toBe(1);

		await _setPlanBackdrop(admin, {
			planId: "seed-plan-sunday",
			backdropId: id,
		});
		await _saveItemSlides(admin, {
			planItemId: "seed-item-scripture",
			body: "Words",
		});
		const deck = await getDeck(admin, "seed-plan-sunday");
		expect(
			deck?.cues.find((c) => c.id === "seed-item-scripture")?.backdrop?.id,
		).toBe(id);
		expect(deck?.backdrops.map((b) => b.id)).toEqual([id]);

		await _archiveBackdrop(admin, { id }, good.storage);
		const row = await db.presentBackdrop.findUnique({ where: { id } });
		expect(row?.archivedAt).not.toBeNull();
		expect(good.removed).toEqual([]);
		// Archived backdrops can't be picked again.
		await expect(
			_setDefaultBackdrop(admin, { backdropId: id }),
		).rejects.toThrow(ValidationError);
	});

	it("an unused backdrop is deleted with its file", async () => {
		const good = fakeStorage({ size: 1000, contentType: "video/mp4" });
		const { id } = await _saveBackdrop(admin, { key: KEY }, good.storage);
		await _archiveBackdrop(admin, { id }, good.storage);
		expect(await db.presentBackdrop.findUnique({ where: { id } })).toBeNull();
		expect(good.removed).toEqual([KEY]);
	});
});
