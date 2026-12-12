// Kids check-in against a real database (docs/07 § 69).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addFamily,
	_addRoom,
	_checkIn,
	_checkOut,
	_undoCheckin,
	_updateRoom,
	getFamily,
	getTags,
	pickupList,
	roomRosters,
	searchFamilies,
	stationEvents,
	todaySession,
} from "../checkin";
import { _saveHeadcounts } from "../core";
import { churchToday } from "../queries";

const base = {
	clerkId: null,
	firstName: "Pat",
	lastName: "U",
	email: "x@example.test",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const volunteer: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "volunteer",
	personId: "seed-person-planner",
	grants: { checkins: "edit" },
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

const SUNDAY = "checkin-sunday";

/** Birthdays relative to today's school year. */
async function births() {
	const today = await churchToday();
	const [y, m] = today.split("-").map(Number) as [number, number];
	const schoolYear = m >= 8 ? y : y - 1;
	return {
		today,
		baby: `${y - 1}-${String(m).padStart(2, "0")}-01`,
		kinder: `${schoolYear - 5}-06-01`,
		second: `${schoolYear - 7}-06-01`,
		teen: `${schoolYear - 15}-06-01`,
	};
}

async function makeFamily(last: string, phone: string) {
	const b = await births();
	const h = await db.household.create({
		data: { name: `${last} Household`, campusId: "seed-campus-main" },
	});
	const mk = async (
		firstName: string,
		birth: string | null,
		role: "head" | "child",
	) => {
		const p = await db.person.create({
			data: {
				campusId: "seed-campus-main",
				firstName,
				lastName: last,
				phone: role === "head" ? phone : null,
				birthdate: birth ? new Date(`${birth}T00:00:00Z`) : null,
				householdId: h.id,
			},
		});
		await db.householdMember.create({
			data: { householdId: h.id, personId: p.id, role },
		});
		return p.id;
	};
	return {
		householdId: h.id,
		parent: await mk("Dana", null, "head"),
		baby: await mk("Bo", b.baby, "child"),
		kinder: await mk("Kit", b.kinder, "child"),
		second: await mk("Sam", b.second, "child"),
		teen: await mk("Tess", b.teen, "child"),
	};
}

async function checkInAll(f: Awaited<ReturnType<typeof makeFamily>>) {
	const s = await todaySession(SUNDAY);
	return _checkIn(volunteer, {
		eventId: SUNDAY,
		householdId: f.householdId,
		key: s.key,
		picks: [
			{ personId: f.baby, roomId: "room-nursery" },
			{ personId: f.kinder, roomId: "room-preschool" },
			{ personId: f.second, roomId: "room-elementary" },
		],
	});
}

const autoCounts = async (sessionId: string) =>
	Object.fromEntries(
		(
			await db.headcount.findMany({
				where: { sessionId },
				select: { categoryId: true, total: true, fromCheckins: true },
			})
		).map((h) => [h.categoryId, `${h.total}${h.fromCheckins ? "a" : ""}`]),
	);

/** Today's Sunday Service plan (check-ins on unless told otherwise). */
async function todayPlan(checkinsOn = true) {
	await db.event.create({
		data: {
			id: "event-plan-today",
			name: "Sunday Service",
			eventType: "service",
			campusId: "seed-campus-main",
			startsAt: new Date(),
			createdByUserId: "seed-user-admin",
		},
	});
	await db.servicePlan.create({
		data: {
			id: "plan-today",
			eventId: "event-plan-today",
			title: "Sunday Service",
			serviceTypeId: "service-type-sunday",
			createdByUserId: "seed-user-admin",
			checkinsOn,
		},
	});
}

beforeEach(async () => {
	await resetTestDb();
	// Check-in only opens for a planned service with check-ins on (§ 71).
	await db.servicePlan.updateMany({ data: { checkinsOn: false } });
	await todayPlan();
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("kids check-in", () => {
	it("is seeded with Nursery, Preschool (through K) and Elementary (1st–5th)", async () => {
		const events = await stationEvents(admin);
		expect(events).toEqual([{ id: SUNDAY, name: "Sunday Morning", rooms: 3 }]);
	});

	it("only check-in volunteers, leaders with the grant, staff and admins run a station", async () => {
		await expect(stationEvents(member)).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			stationEvents({ ...volunteer, grants: { checkins: "view" } }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(searchFamilies(member, "Rivera")).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		expect(await stationEvents(volunteer)).toHaveLength(1);
	});

	it("finds a family by the last digits of a phone or by last name — never by a too-short search", async () => {
		const f = await makeFamily("Rivera", "(979) 555-0142");
		const byPhone = await searchFamilies(volunteer, "0142");
		expect(byPhone.map((h) => h.householdId)).toEqual([f.householdId]);
		expect(byPhone[0]?.adults).toEqual(["Dana Rivera"]);
		expect(byPhone[0]?.children.sort()).toEqual(["Bo", "Kit", "Sam", "Tess"]);
		expect((await searchFamilies(volunteer, "riv")).length).toBe(1);
		expect(await searchFamilies(volunteer, "r")).toEqual([]);
		expect(await searchFamilies(volunteer, "014")).toEqual([]);
	});

	it("suggests rooms from age and grade", async () => {
		const f = await makeFamily("Rivera", "9795550142");
		const fam = await getFamily(volunteer, SUNDAY, f.householdId);
		const room = Object.fromEntries(
			fam.children.map((c) => [c.firstName, c.suggestedRoomId]),
		);
		expect(room).toEqual({
			Bo: "room-nursery",
			Kit: "room-preschool",
			Sam: "room-elementary",
			Tess: null,
		});
		expect(fam.adults).toEqual(["Dana Rivera"]);
	});

	it("checks siblings in with one code and fills in the kids headcounts", async () => {
		const f = await makeFamily("Rivera", "9795550142");
		const r = await checkInAll(f);
		expect(r.code).toMatch(/^[A-Z0-9]{4}$/);
		expect(await autoCounts(r.sessionId)).toEqual({
			"att-nursery": "1a",
			"att-preschool": "1a",
			"att-kids": "1a",
		});
		const tags = await getTags(volunteer, SUNDAY, r.sessionId, r.code);
		expect(tags.children.map((c) => c.room)).toEqual([
			"Nursery",
			"Preschool",
			"Elementary",
		]);
		expect(tags.familyName).toBe("Rivera Household");
		// Checking in again (e.g. the teen, by hand) keeps the family's code.
		const again = await _checkIn(volunteer, {
			eventId: SUNDAY,
			householdId: f.householdId,
			key: `s_${r.sessionId}`,
			picks: [{ personId: f.teen, roomId: "room-elementary" }],
		});
		expect(again.code).toBe(r.code);
		expect((await autoCounts(r.sessionId))["att-kids"]).toBe("2a");
	});

	it("gives another family a different code", async () => {
		const a = await checkInAll(await makeFamily("Rivera", "9795550142"));
		const b = await checkInAll(await makeFamily("Nguyen", "9795550199"));
		expect(b.sessionId).toBe(a.sessionId);
		expect(b.code).not.toBe(a.code);
	});

	it("won't check in grown-ups, another family's child, or a turned-off room", async () => {
		const f = await makeFamily("Rivera", "9795550142");
		const g = await makeFamily("Nguyen", "9795550199");
		const s = await todaySession(SUNDAY);
		const go = (personId: string, roomId = "room-nursery") =>
			_checkIn(volunteer, {
				eventId: SUNDAY,
				householdId: f.householdId,
				key: s.key,
				picks: [{ personId, roomId }],
			});
		await expect(go(f.parent)).rejects.toBeInstanceOf(ValidationError);
		await expect(go(g.baby)).rejects.toBeInstanceOf(ValidationError);
		await _updateRoom(admin, { roomId: "room-nursery", isActive: "off" });
		await expect(go(f.baby)).rejects.toBeInstanceOf(ValidationError);
		// Only today.
		await expect(
			_checkIn(volunteer, {
				eventId: SUNDAY,
				householdId: f.householdId,
				key: "d_2020-01-05_1000",
				picks: [{ personId: f.second, roomId: "room-elementary" }],
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("ushers can't type over numbers that came from check-in", async () => {
		const r = await checkInAll(await makeFamily("Rivera", "9795550142"));
		await _saveHeadcounts(admin, {
			eventId: SUNDAY,
			key: `s_${r.sessionId}`,
			counts: { "att-sanctuary": "120", "att-nursery": "40", "att-kids": "" },
		});
		expect(await autoCounts(r.sessionId)).toEqual({
			"att-sanctuary": "120",
			"att-nursery": "1a",
			"att-preschool": "1a",
			"att-kids": "1a",
		});
	});

	it("picks up by code; numbers stay, room lists show who left", async () => {
		const f = await makeFamily("Rivera", "9795550142");
		const r = await checkInAll(f);
		expect(await pickupList(volunteer, SUNDAY, "zz")).toBeNull();
		const list = await pickupList(volunteer, SUNDAY, r.code.toLowerCase());
		expect(list?.rows).toHaveLength(3);
		const out = await _checkOut(volunteer, {
			eventId: SUNDAY,
			ids: list?.rows.map((x) => x.id) ?? [],
		});
		expect(out.count).toBe(3);
		expect(
			(
				await _checkOut(volunteer, {
					eventId: SUNDAY,
					ids: list?.rows.map((x) => x.id) ?? [],
				})
			).count,
		).toBe(0);
		expect((await autoCounts(r.sessionId))["att-nursery"]).toBe("1a");
		const rosters = await roomRosters(volunteer, SUNDAY);
		const nursery = rosters.rooms.find((x) => x.id === "room-nursery");
		expect(nursery?.rows[0]?.name).toBe("Bo R.");
		expect(nursery?.rows[0]?.checkedOutAt).not.toBeNull();
		// A code nobody has today finds nothing.
		expect((await pickupList(volunteer, SUNDAY, "XXXX"))?.rows).toEqual([]);
	});

	it("undo removes a mistaken check-in and its count", async () => {
		const f = await makeFamily("Rivera", "9795550142");
		const r = await checkInAll(f);
		const baby = await db.checkin.findFirstOrThrow({
			where: { sessionId: r.sessionId, personId: f.baby },
		});
		await _undoCheckin(volunteer, { eventId: SUNDAY, checkinId: baby.id });
		const c = await autoCounts(r.sessionId);
		expect(c["att-nursery"]).toBeUndefined();
		expect(c["att-kids"]).toBe("1a");
	});

	it("adds a first-time family as Visitors, ready to check in", async () => {
		const b = await births();
		const { householdId } = await _addFamily(volunteer, {
			parentFirst: "Jo",
			parentLast: "Park",
			phone: "(979) 555-7788",
			kids: [{ firstName: "Mia", birthdate: b.kinder }],
		});
		const fam = await getFamily(volunteer, SUNDAY, householdId);
		expect(fam.adults).toEqual(["Jo Park"]);
		expect(fam.children.map((c) => [c.firstName, c.suggestedRoomId])).toEqual([
			["Mia", "room-preschool"],
		]);
		const people = await db.person.findMany({
			where: { householdId },
			select: {
				createdVia: true,
				membershipStatus: { select: { name: true } },
			},
		});
		expect(people.every((p) => p.createdVia === "checkin")).toBe(true);
		expect(
			await db.auditLog.count({ where: { action: "checkin.family_added" } }),
		).toBe(1);
		await expect(
			_addFamily(volunteer, {
				parentFirst: "Jo",
				parentLast: "Park",
				phone: "555",
				kids: [{ firstName: "Mia", birthdate: b.kinder }],
			}),
		).rejects.toThrow();
		await expect(
			_addFamily(member, {
				parentFirst: "Jo",
				parentLast: "Park",
				phone: "9795557788",
				kids: [{ firstName: "Mia", birthdate: b.kinder }],
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("rooms are managed in settings, with checks", async () => {
		await expect(
			_addRoom(volunteer, { eventId: SUNDAY, name: "Toddlers" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_addRoom(admin, {
				eventId: SUNDAY,
				name: "Odd",
				minMonths: "48",
				maxMonths: "12",
			}),
		).rejects.toThrow();
		await expect(
			_addRoom(admin, {
				eventId: SUNDAY,
				name: "Odd",
				categoryId: "att-youth",
			}),
		).rejects.toBeInstanceOf(ValidationError);
		const { id } = await _addRoom(admin, {
			eventId: SUNDAY,
			name: "Toddlers",
			minMonths: "12",
			maxMonths: "23",
			categoryId: "att-nursery",
		});
		const room = await db.checkinRoom.findUniqueOrThrow({ where: { id } });
		expect(room.sortOrder).toBe(3);
		expect(
			await db.auditLog.count({ where: { action: "checkin.room_added" } }),
		).toBe(1);
	});
});

describe("no planned service today (docs/07 § 71)", () => {
	it("the station is closed and check-in is refused when today's plan has check-ins off", async () => {
		await db.servicePlan.update({
			where: { id: "plan-today" },
			data: { checkinsOn: false },
		});
		const f = await makeFamily("Rivera", "9795550142");
		const s = await todaySession(SUNDAY);
		expect(s.closed).toBe(true);
		await expect(
			_checkIn(volunteer, {
				eventId: SUNDAY,
				householdId: f.householdId,
				key: s.key,
				picks: [{ personId: f.baby, roomId: "room-nursery" }],
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await db.servicePlan.update({
			where: { id: "plan-today" },
			data: { checkinsOn: true },
		});
		const open = await todaySession(SUNDAY);
		expect(open.closed).toBe(false);
		expect(open.key).toBe("p_plan-today");
	});
});
