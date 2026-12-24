// Heart City Present step 3 against a real database (docs/07 § 127): the
// live link (Present computer ↔ iPad / phone), the message bar + nursery
// calls, sermon notes, Pencil marks (own only), looks, CCLI report, song
// paste and ESV look-up — with who may do each.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addMessage,
	_callParent,
	_importSong,
	_lookUpEsv,
	_saveAnnotations,
	_saveSermon,
	_saveThemes,
	_sendCommand,
	_setCcliLicense,
	_setMessageStatus,
	_syncOperator,
	_syncRemote,
	getCcliReport,
	getMyAnnotations,
} from "../live";
import { getDeck } from "../queries";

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
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const PLAN = "seed-plan-sunday";

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("live link", () => {
	it("operator posts the screen, remote reads it, commands flow back", async () => {
		const first = await _syncOperator(viewer, {
			planId: PLAN,
			after: -1,
			state: { frame: { mode: "live" }, live: null, title: "Sunday" },
		});
		expect(first.commands).toEqual([]);
		const r1 = await _syncRemote(viewer, { planId: PLAN, version: 0 });
		expect(r1.version).toBe(1);
		expect(r1.state).toMatchObject({ title: "Sunday" });
		// Same version → nothing re-sent.
		const r2 = await _syncRemote(viewer, { planId: PLAN, version: 1 });
		expect(r2.state).toBeNull();

		await _sendCommand(viewer, { planId: PLAN, command: { kind: "next" } });
		await _sendCommand(viewer, {
			planId: PLAN,
			command: { kind: "goto", cueId: "seed-item-closing", slide: 0 },
		});
		const second = await _syncOperator(viewer, {
			planId: PLAN,
			after: first.lastId,
		});
		expect(second.commands.map((c) => c.command)).toEqual([
			{ kind: "next" },
			{ kind: "goto", cueId: "seed-item-closing", slide: 0 },
		]);
		expect(second.remoteSeenAt).not.toBeNull();
		// Already taken → not again.
		const third = await _syncOperator(viewer, {
			planId: PLAN,
			after: second.lastId,
		});
		expect(third.commands).toEqual([]);
	});

	it("a newly opened Present computer ignores old commands", async () => {
		await _sendCommand(viewer, { planId: PLAN, command: { kind: "next" } });
		const r = await _syncOperator(viewer, { planId: PLAN, after: -1 });
		expect(r.commands).toEqual([]);
		expect(r.lastId).toBeGreaterThan(0);
	});

	it("refuses bad commands, unknown plans and people without Present", async () => {
		await expect(
			_sendCommand(viewer, {
				planId: PLAN,
				command: { kind: "wipe" } as never,
			}),
		).rejects.toThrow();
		await expect(
			_sendCommand(viewer, { planId: "nope", command: { kind: "next" } }),
		).rejects.toBeInstanceOf(NotFoundError);
		await expect(
			_syncOperator(member, { planId: PLAN, after: -1 }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_syncRemote(member, { planId: PLAN, version: 0 }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_sendCommand(member, { planId: PLAN, command: { kind: "next" } }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_syncOperator(viewer, {
				planId: PLAN,
				after: 0,
				state: { big: "x".repeat(300_000) },
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});
});

describe("message bar + nursery calls", () => {
	async function checkedInChild() {
		const session = await db.checkinSession.create({
			data: { checkinEventId: "checkin-sunday", startsAt: new Date() },
		});
		const room = await db.checkinRoom.findFirst({
			select: { id: true, name: true },
		});
		return db.checkin.create({
			data: {
				sessionId: session.id,
				personId: "seed-person-ellie",
				roomId: room?.id ?? null,
				securityCode: "A4K7",
			},
			select: { id: true },
		});
	}

	it("station calls a parent by code only; operator shows it then clears it", async () => {
		const c = await checkedInChild();
		const msg = await _callParent(admin, { id: c.id });
		const row = await db.presentMessage.findUniqueOrThrow({
			where: { id: msg.id },
		});
		expect(row.text).toMatch(/^Parent of A4K7, please come to the kids area/);
		expect(row.text).not.toMatch(/Ellie/i);
		const audit = await db.auditLog.findFirst({
			where: { action: "present.parent_called", entityId: c.id },
		});
		expect(audit).not.toBeNull();
		// Not twice in two minutes.
		await expect(_callParent(admin, { id: c.id })).rejects.toBeInstanceOf(
			ValidationError,
		);

		const sync = await _syncOperator(viewer, { planId: PLAN, after: -1 });
		expect(sync.messages).toEqual([
			expect.objectContaining({
				id: msg.id,
				status: "waiting",
				fromStation: true,
			}),
		]);
		await _setMessageStatus(viewer, { id: msg.id, status: "shown" });
		await _setMessageStatus(viewer, { id: msg.id, status: "done" });
		await expect(
			_setMessageStatus(viewer, { id: msg.id, status: "done" }),
		).rejects.toBeInstanceOf(NotFoundError);
		const after = await _syncOperator(viewer, { planId: PLAN, after: 0 });
		expect(after.messages).toEqual([]);
	});

	it("only check-in people can call; picked-up children can't be called", async () => {
		const c = await checkedInChild();
		await expect(_callParent(viewer, { id: c.id })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(_callParent(member, { id: c.id })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await db.checkin.update({
			where: { id: c.id },
			data: { checkedOutAt: new Date() },
		});
		await expect(_callParent(admin, { id: c.id })).rejects.toBeInstanceOf(
			NotFoundError,
		);
	});

	it("typed messages are cleaned and kept", async () => {
		const m = await _addMessage(viewer, "  Lights   on  ");
		expect(m.text).toBe("Lights on");
		await expect(_addMessage(viewer, "   ")).rejects.toBeInstanceOf(
			ValidationError,
		);
		await expect(_addMessage(member, "hi")).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});
});

describe("sermon notes + Pencil marks", () => {
	it("editors write notes; they become the item's slides with notes", async () => {
		const r = await _saveSermon(admin, {
			planItemId: "seed-item-scripture",
			sermon: {
				steps: [
					{ screen: "Point one", notes: "Say this", ref: "" },
					{ screen: "", notes: "Story", ref: "" },
				],
			},
		});
		expect(r.steps).toBe(2);
		const deck = await getDeck(admin, PLAN);
		const cue = deck?.cues.find((c) => c.id === "seed-item-scripture");
		expect(cue?.hasNotes).toBe(true);
		expect(cue?.slides.map((s) => s.notes)).toEqual(["Say this", "Story"]);
		// Empty list clears them.
		await _saveSermon(admin, {
			planItemId: "seed-item-scripture",
			sermon: { steps: [] },
		});
		const row = await db.presentItem.findUnique({
			where: { planItemId: "seed-item-scripture" },
		});
		expect(row?.sermon).toBeNull();
	});

	it("viewers can't write notes; songs can't have notes", async () => {
		await expect(
			_saveSermon(viewer, {
				planItemId: "seed-item-scripture",
				sermon: { steps: [] },
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_saveSermon(admin, {
				planItemId: "seed-item-opening",
				sermon: { steps: [] },
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("Pencil marks are per person and private", async () => {
		const data = {
			strokes: [
				{
					at: "seed-item-closing:0",
					tool: "pen",
					color: "#F26B4F",
					pts: [[0.1, 0.2]],
				},
			],
		};
		await _saveAnnotations(viewer, { planItemId: "seed-item-closing", data });
		expect(Object.keys(await getMyAnnotations(viewer, PLAN))).toEqual([
			"seed-item-closing",
		]);
		expect(await getMyAnnotations(admin, PLAN)).toEqual({});
		await expect(
			_saveAnnotations(member, { planItemId: "seed-item-closing", data }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("looks, licence, songs, ESV", () => {
	it("saves looks and the CCLI licence (editors only); credits show it", async () => {
		await _saveThemes(admin, {
			themes: { lyrics: { size: 120, place: "lower" } },
		});
		await _setCcliLicense(admin, { license: "1234567" });
		const deck = await getDeck(admin, PLAN);
		expect(deck?.themes.lyrics).toMatchObject({ size: 120, place: "lower" });
		expect(deck?.ccliLicense).toBe("1234567");
		await expect(_setCcliLicense(admin, { license: "12ab" })).rejects.toThrow();
		await expect(_saveThemes(viewer, { themes: {} })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("pastes a song once (same CCLI number refused)", async () => {
		const text =
			"Amazing Grace\n\nVerse 1\nAmazing grace how sweet the sound\n\nCCLI Song # 99000001\nJohn Newton";
		const s = await _importSong(admin, { text });
		const song = await db.song.findUniqueOrThrow({ where: { id: s.id } });
		expect(song).toMatchObject({
			title: "Amazing Grace",
			ccliNumber: "99000001",
			author: "John Newton",
		});
		await expect(_importSong(admin, { text })).rejects.toBeInstanceOf(
			ValidationError,
		);
		await expect(_importSong(viewer, { text })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("CCLI report counts songs in services in range", async () => {
		const song = await db.song.create({
			data: { title: "Doxology", ccliNumber: "99000002" },
		});
		await db.servicePlanItem.update({
			where: { id: "seed-item-opening" },
			data: { refSongId: song.id },
		});
		const rows = await getCcliReport(admin, {
			from: "2000-01-01",
			to: "2100-01-01",
		});
		expect(rows).toEqual([
			expect.objectContaining({
				title: "Doxology",
				ccliNumber: "99000002",
				times: 1,
			}),
		]);
		expect(
			await getCcliReport(admin, { from: "2000-01-01", to: "2000-01-02" }),
		).toEqual([]);
		await expect(
			getCcliReport(viewer, { from: "2000-01-01", to: "2100-01-01" }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("ESV look-up needs a key and uses it only server-side", async () => {
		await expect(
			_lookUpEsv(admin, { ref: "John 3:16" }, fetch, ""),
		).rejects.toBeInstanceOf(ValidationError);
		let sent = "";
		const fake = async (url: string, init: RequestInit) => {
			sent = String((init.headers as Record<string, string>).Authorization);
			expect(url).toContain("q=John+3%3A16");
			return new Response(
				JSON.stringify({
					canonical: "John 3:16",
					passages: ["[16] For God so loved the world…\n"],
				}),
			);
		};
		const r = await _lookUpEsv(admin, { ref: "John 3:16" }, fake, "k123");
		expect(sent).toBe("Token k123");
		expect(r).toEqual({
			text: "16 For God so loved the world…",
			reference: "John 3:16",
		});
		await expect(
			_lookUpEsv(viewer, { ref: "John 3:16" }, fake, "k"),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_lookUpEsv(admin, { ref: "<script>" }, fake, "k"),
		).rejects.toThrow();
	});
});
