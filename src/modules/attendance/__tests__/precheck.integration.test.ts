// Parent pre-check from the members app against a real database (docs/07 § 70).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _checkIn, getFamily, getStation, pickupList } from "../checkin";
import { _cancelPrecheck, _precheck, getMyPrecheck } from "../precheck";
import { churchToday } from "../queries";

const base = {
	clerkId: null,
	firstName: "Pat",
	lastName: "U",
	email: "x@example.test",
	campusId: "seed-campus-main",
};
const parent: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const stranger: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "member",
	personId: "seed-person-planner",
};
const volunteer: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "volunteer",
	personId: "seed-person-planner",
	grants: { checkins: "edit" },
};

const SUNDAY = "checkin-sunday";
const PLAN = "plan-precheck";

/** A Sunday service plan starting `hours` from now. */
async function makePlan(hours: number) {
	await db.event.create({
		data: {
			id: `event-${PLAN}`,
			name: "Sunday Service",
			eventType: "service",
			campusId: "seed-campus-main",
			startsAt: new Date(Date.now() + hours * 3_600_000),
			createdByUserId: "seed-user-admin",
		},
	});
	await db.servicePlan.create({
		data: {
			id: PLAN,
			eventId: `event-${PLAN}`,
			title: "Sunday Service",
			serviceTypeId: "service-type-sunday",
			createdByUserId: "seed-user-admin",
		},
	});
}

/** seed-person-member heads a household with a toddler, a 2nd grader and a teen. */
async function makeFamily() {
	const today = await churchToday();
	const [y, m] = today.split("-").map(Number) as [number, number];
	const schoolYear = m >= 8 ? y : y - 1;
	const h = await db.household.create({
		data: { name: "Precheck Household", campusId: "seed-campus-main" },
	});
	await db.householdMember.create({
		data: { householdId: h.id, personId: "seed-person-member", role: "head" },
	});
	const kid = async (firstName: string, birth: string) => {
		const p = await db.person.create({
			data: {
				campusId: "seed-campus-main",
				firstName,
				lastName: "Precheck",
				birthdate: new Date(`${birth}T00:00:00Z`),
				householdId: h.id,
			},
		});
		await db.householdMember.create({
			data: { householdId: h.id, personId: p.id, role: "child" },
		});
		return p.id;
	};
	return {
		householdId: h.id,
		baby: await kid("Bo", `${y - 1}-${String(m).padStart(2, "0")}-01`),
		second: await kid("Sam", `${schoolYear - 7}-06-01`),
		teen: await kid("Tess", `${schoolYear - 15}-06-01`),
	};
}

async function myService() {
	const screen = await getMyPrecheck(parent);
	const s = screen.services.find(
		(x) =>
			x.eventId === SUNDAY && x.startsAt > new Date(Date.now() + 3_600_000),
	);
	if (!s) throw new Error("service not open");
	return s;
}

const kidsCount = async (sessionId: string) =>
	(
		await db.headcount.findMany({
			where: { sessionId, fromCheckins: true },
			select: { total: true },
		})
	).reduce((n, h) => n + h.total, 0);

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("parent pre-check", () => {
	it("shows a parent their children for services open in the next 36 hours", async () => {
		const f = await makeFamily();
		await makePlan(2);
		const s = await myService();
		const kids = Object.fromEntries(s.kids.map((k) => [k.firstName, k]));
		expect(kids.Bo?.roomName).toBe("Nursery");
		expect(kids.Sam?.roomName).toBe("Elementary");
		expect(kids.Tess?.roomId).toBeNull(); // too old for a kids room
		expect(kids.Bo?.status).toBe("none");
		expect(s.kids.map((k) => k.personId)).toContain(f.second);
	});

	it("shows nothing for a service more than 36 hours away", async () => {
		await makeFamily();
		await makePlan(40);
		const screen = await getMyPrecheck(parent);
		expect(screen.hasChildren).toBe(true);
		expect(
			screen.services.filter(
				(x) => x.startsAt > new Date(Date.now() + 36 * 3_600_000),
			),
		).toEqual([]);
	});

	it("pre-checked children are pending: not counted, no pick-up, shown at the desk", async () => {
		const f = await makeFamily();
		await makePlan(2);
		const s = await myService();
		const r = await _precheck(parent, {
			eventId: SUNDAY,
			key: s.key,
			personIds: [f.baby, f.second],
		});
		expect(r.count).toBe(2);
		expect(r.codes).toHaveLength(1);
		expect(r.codes[0]).toMatch(/^[A-Z0-9]{4}$/);

		const after = await myService();
		expect(after.sessionId).toBeTruthy();
		const sessionId = after.sessionId as string;
		expect(after.kids.find((k) => k.personId === f.baby)?.status).toBe(
			"pending",
		);
		expect(await kidsCount(sessionId)).toBe(0);
		expect((await pickupList(volunteer, SUNDAY, r.codes[0]))?.rows).toEqual([]);

		const fam = await getFamily(volunteer, SUNDAY, f.householdId);
		const bo = fam.children.find((c) => c.personId === f.baby);
		expect(bo?.checkedIn?.pending).toBe(true);
		expect(bo?.suggestedRoomId).toBe("room-nursery");

		// The desk confirms on arrival → counted, same code.
		const done = await _checkIn(volunteer, {
			eventId: SUNDAY,
			householdId: f.householdId,
			key: `s_${sessionId}`,
			picks: [
				{ personId: f.baby, roomId: "room-nursery" },
				{ personId: f.second, roomId: "room-elementary" },
			],
		});
		expect(done.code).toBe(r.codes[0]);
		expect(await kidsCount(sessionId)).toBe(2);
		expect(
			(await myService()).kids.find((k) => k.personId === f.baby)?.status,
		).toBe("here");
	});

	it("the station lists pre-checked families waiting to be confirmed", async () => {
		const f = await makeFamily();
		await makePlan(2);
		const s = await myService();
		await _precheck(parent, {
			eventId: SUNDAY,
			key: s.key,
			personIds: [f.baby],
		});
		const station = await getStation(volunteer, SUNDAY);
		expect(station.prechecked.map((p) => p.householdId)).toEqual([
			f.householdId,
		]);
		expect(station.rooms.reduce((n, r) => n + r.here, 0)).toBe(0);
	});

	it("a parent can cancel a pre-check, but not a child already at the desk", async () => {
		const f = await makeFamily();
		await makePlan(2);
		const s = await myService();
		await _precheck(parent, {
			eventId: SUNDAY,
			key: s.key,
			personIds: [f.baby, f.second],
		});
		const sessionId = (await myService()).sessionId as string;
		await _checkIn(volunteer, {
			eventId: SUNDAY,
			householdId: f.householdId,
			key: `s_${sessionId}`,
			picks: [{ personId: f.second, roomId: "room-elementary" }],
		});
		const r = await _cancelPrecheck(parent, { sessionId });
		expect(r.count).toBe(1);
		const left = await db.checkin.findMany({ where: { sessionId } });
		expect(left.map((c) => c.personId)).toEqual([f.second]);
		expect(await kidsCount(sessionId)).toBe(1);
	});

	it("only a grown-up in the child's household can pre-check", async () => {
		const f = await makeFamily();
		await makePlan(2);
		const s = await myService();
		await expect(
			_precheck(stranger, { eventId: SUNDAY, key: s.key, personIds: [f.baby] }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_precheck(parent, {
				eventId: SUNDAY,
				key: s.key,
				personIds: ["seed-person-admin"],
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("refuses a child with no room for their age, and a closed service", async () => {
		const f = await makeFamily();
		await makePlan(2);
		const s = await myService();
		await expect(
			_precheck(parent, { eventId: SUNDAY, key: s.key, personIds: [f.teen] }),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_precheck(
				parent,
				{ eventId: SUNDAY, key: s.key, personIds: [f.baby] },
				new Date(Date.now() + 5 * 3_600_000),
			),
		).rejects.toBeInstanceOf(ValidationError);
	});
});
