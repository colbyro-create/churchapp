// Kids take-home lessons against a real database (docs/07 § 139).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addKidsLink,
	_createKidsWeek,
	_deleteKidsWeek,
	_moveKidsItem,
	_saveKidsFile,
	_startKidsUpload,
	_updateKidsWeek,
	type KidsStorage,
} from "../actions";
import {
	getKidsFileForDownload,
	getKidsWeek,
	listKidsWeeksForLeaders,
	listKidsWeeksForParents,
} from "../queries";
import { addWeeks, sundayOf, todayIn } from "../rules";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
};
const staff: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "staff",
	personId: "seed-person-admin",
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const leader: AppUser = { ...member, role: "leader" };
const kidsEditor: AppUser = { ...leader, grants: { kids: "edit" } };

const removed: string[] = [];
const fakeStorage = (contentType = "application/pdf"): KidsStorage => ({
	configured: () => true,
	sign: async (key) => `https://upload.test/${key}`,
	head: async () => ({ size: 1234, contentType }),
	remove: async (key) => {
		removed.push(key);
	},
});

const thisSunday = () => sundayOf(todayIn("America/Chicago")) ?? "2026-12-27";

beforeEach(async () => {
	await resetTestDb();
	removed.length = 0;
});
afterAll(disconnectTestDb);

const fill = (id: string, weekOf: string, ready: boolean) => ({
	id,
	weekOf,
	title: "Jesus Feeds 5,000",
	bigIdea: "God can do a lot with a little.",
	memoryVerse: "",
	verseRef: "",
	body: "Ask: what do you have to share?",
	ready,
});

describe("kids lessons", () => {
	it("only admins, staff and Kids editors can add lessons", async () => {
		await expect(
			_createKidsWeek(member, { weekOf: thisSunday(), title: "X" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_createKidsWeek(leader, { weekOf: thisSunday(), title: "X" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const { id } = await _createKidsWeek(kidsEditor, {
			weekOf: thisSunday(),
			title: "X",
		});
		expect(id).toBeTruthy();
		await expect(listKidsWeeksForLeaders(member)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("moves the date to Sunday, one lesson per week, and audits", async () => {
		const sun = thisSunday();
		const { id } = await _createKidsWeek(staff, {
			// The Wednesday after next Sunday.
			weekOf: new Date(Date.parse(`${addWeeks(sun, 1)}T00:00:00Z`) + 3 * 864e5)
				.toISOString()
				.slice(0, 10),
			title: "Next",
		});
		const row = await db.kidsWeek.findUniqueOrThrow({ where: { id } });
		expect(row.weekOf.toISOString().slice(0, 10)).toBe(addWeeks(sun, 1));
		await expect(
			_createKidsWeek(staff, { weekOf: addWeeks(sun, 1), title: "Again" }),
		).rejects.toBeInstanceOf(ConflictError);
		const log = await db.auditLog.findFirst({
			where: { action: "kids.week_created", entityId: id },
		});
		expect(log).not.toBeNull();
	});

	it("parents see Ready weeks once their Sunday comes; drafts and future weeks stay hidden", async () => {
		const sun = thisSunday();
		const now = await _createKidsWeek(staff, { weekOf: sun, title: "Now" });
		const draft = await _createKidsWeek(staff, {
			weekOf: addWeeks(sun, -1),
			title: "Draft",
		});
		const later = await _createKidsWeek(staff, {
			weekOf: addWeeks(sun, 1),
			title: "Later",
		});
		await _updateKidsWeek(staff, fill(now.id, sun, true));
		await _updateKidsWeek(staff, fill(later.id, addWeeks(sun, 1), true));

		const { weeks } = await listKidsWeeksForParents(member);
		expect(weeks.map((w) => w.id)).toEqual([now.id]);
		expect(await getKidsWeek(member, draft.id)).toBeNull();
		expect(await getKidsWeek(member, later.id)).toBeNull();
		expect((await getKidsWeek(member, now.id))?.bigIdea).toBe(
			"God can do a lot with a little.",
		);
		// Leaders can preview anything.
		expect((await getKidsWeek(staff, later.id))?.status).toBe("scheduled");
		const all = await listKidsWeeksForLeaders(staff);
		expect(all.weeks).toHaveLength(3);
	});

	it("files: checked after upload, hidden with the week, removed on delete", async () => {
		const sun = thisSunday();
		const { id } = await _createKidsWeek(staff, { weekOf: sun, title: "W" });
		const store = fakeStorage();
		const start = await _startKidsUpload(
			staff,
			{ weekId: id, fileName: "Parent page.pdf", size: 1234 },
			store,
		);
		expect(start.key.startsWith(`kids/${id}/`)).toBe(true);
		const file = await _saveKidsFile(
			staff,
			{
				weekId: id,
				key: start.key,
				fileName: "Parent page.pdf",
				title: "Parent page",
			},
			store,
		);
		// Draft: parents can't open the file.
		expect(await getKidsFileForDownload(member, file.id)).toBeNull();
		expect(await getKidsFileForDownload(staff, file.id)).not.toBeNull();
		await _updateKidsWeek(staff, fill(id, sun, true));
		expect((await getKidsFileForDownload(member, file.id))?.key).toBe(
			start.key,
		);

		// A stored object of the wrong type is refused and removed.
		const other = await _startKidsUpload(
			staff,
			{ weekId: id, fileName: "x.pdf", size: 10 },
			store,
		);
		await expect(
			_saveKidsFile(
				staff,
				{ weekId: id, key: other.key, fileName: "x.pdf" },
				fakeStorage("text/html"),
			),
		).rejects.toThrow("didn't work");
		expect(removed).toContain(other.key);

		await _deleteKidsWeek(staff, { id }, store);
		expect(removed).toContain(start.key);
		expect(await getKidsWeek(staff, id)).toBeNull();
		expect(await getKidsFileForDownload(member, file.id)).toBeNull();
	});

	it("links: only web links; items can be reordered", async () => {
		const { id } = await _createKidsWeek(staff, {
			weekOf: thisSunday(),
			title: "W",
		});
		await expect(
			_addKidsLink(staff, {
				weekId: id,
				title: "Bad",
				url: "javascript:alert(1)",
			}),
		).rejects.toThrow("doesn't look right");
		const a = await _addKidsLink(staff, {
			weekId: id,
			title: "Video",
			url: "https://youtu.be/dQw4w9WgXcQ",
		});
		const b = await _addKidsLink(staff, {
			weekId: id,
			title: "Song",
			url: "https://example.com/song",
		});
		await _moveKidsItem(staff, { itemId: b.id, dir: "up" });
		const w = await getKidsWeek(staff, id);
		expect(w?.items.map((i) => i.id)).toEqual([b.id, a.id]);
		await expect(
			_moveKidsItem(member, { itemId: a.id, dir: "up" }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});
