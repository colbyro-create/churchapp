// Sticker check-in against a real database (docs/07 § 138).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _checkIn, getFamily, pickupList } from "../checkin";
import { getMyPrecheck } from "../precheck";
import { churchToday } from "../queries";
import {
	_setCheckinStyle,
	_stickerCheckIn,
	getStickerScreen,
} from "../sticker";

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

const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};

const useStickers = () =>
	db.checkinEvent.update({
		where: { id: SUNDAY },
		data: { checkinStyle: "stickers" },
	});

async function ready(user: AppUser, code: string) {
	const screen = await getStickerScreen(user, code);
	if (screen.kind !== "ready") throw new Error(`screen is ${screen.kind}`);
	const s = screen.services.find((x) => x.eventId === SUNDAY);
	if (!s) throw new Error("no service");
	return s;
}

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("sticker check-in from a parent's phone", () => {
	it("checks a child straight in with the sticker number as pick-up code", async () => {
		const f = await makeFamily();
		await makePlan(1);
		await useStickers();
		const s = await ready(parent, "4827");
		expect(s.kids.find((k) => k.personId === f.baby)?.roomName).toBe("Nursery");
		const r = await _stickerCheckIn(parent, {
			code: "4827",
			eventId: s.eventId,
			key: s.key,
			personId: f.baby,
		});
		expect(r).toMatchObject({ code: "4827", roomName: "Nursery" });
		const row = await db.checkin.findFirstOrThrow({
			where: { personId: f.baby },
		});
		expect(row).toMatchObject({
			pending: false,
			securityCode: "4827",
			stickerCode: "4827",
			roomId: "room-nursery",
		});
		const counted = await db.headcount.findMany({
			where: { sessionId: row.sessionId, fromCheckins: true },
		});
		expect(counted.reduce((n, h) => n + h.total, 0)).toBe(1);

		// The parent's phone shows the code; the screen knows it's theirs.
		const again = await ready(parent, "4827");
		expect(again.stickerYours).toBe("Bo");
		const mine = await getMyPrecheck(parent);
		const kid = mine.services
			.find((x) => x.eventId === SUNDAY)
			?.kids.find((k) => k.personId === f.baby);
		expect(kid).toMatchObject({ status: "here", code: "4827" });

		// Pick-up by the sticker number at the station.
		const pick = await pickupList(volunteer, SUNDAY, "4827");
		expect(pick?.rows.map((x) => x.name)).toEqual(["Bo Precheck"]);
	});

	it("won't put one sticker on two children", async () => {
		const f = await makeFamily();
		await makePlan(1);
		await useStickers();
		const s = await ready(parent, "5100");
		await _stickerCheckIn(parent, {
			code: "5100",
			eventId: s.eventId,
			key: s.key,
			personId: f.baby,
		});
		await expect(
			_stickerCheckIn(parent, {
				code: "5100",
				eventId: s.eventId,
				key: s.key,
				personId: f.second,
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("only lets a parent check in their own children", async () => {
		const f = await makeFamily();
		await makePlan(1);
		await useStickers();
		const s = await ready(parent, "6000");
		await expect(
			_stickerCheckIn(stranger, {
				code: "6000",
				eventId: s.eventId,
				key: s.key,
				personId: f.baby,
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		// A teen too old for any room goes to the desk.
		await expect(
			_stickerCheckIn(parent, {
				code: "6000",
				eventId: s.eventId,
				key: s.key,
				personId: f.teen,
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("is closed for printer services and far-off services", async () => {
		await makeFamily();
		await makePlan(1);
		expect((await getStickerScreen(parent, "4827")).kind).toBe("closed");
		expect((await getStickerScreen(parent, "12")).kind).toBe("bad_code");
		expect((await getStickerScreen(parent, "0999")).kind).toBe("bad_code");
	});

	it("waits until 90 minutes before the service", async () => {
		await makeFamily();
		await makePlan(3);
		await useStickers();
		expect((await getStickerScreen(parent, "4827")).kind).toBe("closed");
	});
});

describe("sticker numbers at the kids desk", () => {
	it("checks in with typed sticker numbers (no tags) and keeps them unique", async () => {
		const f = await makeFamily();
		await makePlan(1);
		await useStickers();
		const fam = await getFamily(volunteer, SUNDAY, f.householdId);
		expect(fam.style).toBe("stickers");
		const r = await _checkIn(volunteer, {
			eventId: SUNDAY,
			householdId: f.householdId,
			key: fam.session.key,
			picks: [
				{ personId: f.baby, roomId: "room-nursery", sticker: "7001" },
				{ personId: f.second, roomId: "room-elementary", sticker: "7002" },
			],
		});
		expect(r.stickers).toBe(true);
		const rows = await db.checkin.findMany({
			where: { personId: { in: [f.baby, f.second] } },
			orderBy: { securityCode: "asc" },
		});
		expect(rows.map((x) => x.securityCode)).toEqual(["7001", "7002"]);

		await expect(
			_checkIn(volunteer, {
				eventId: SUNDAY,
				householdId: f.householdId,
				key: fam.session.key,
				picks: [
					{ personId: f.baby, roomId: "room-nursery", sticker: "7003" },
					{ personId: f.second, roomId: "room-elementary", sticker: "7003" },
				],
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_checkIn(volunteer, {
				eventId: SUNDAY,
				householdId: f.householdId,
				key: fam.session.key,
				picks: [{ personId: f.baby, roomId: "room-nursery", sticker: "12" }],
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("prints tags as usual for a child without a sticker", async () => {
		const f = await makeFamily();
		await makePlan(1);
		await useStickers();
		const fam = await getFamily(volunteer, SUNDAY, f.householdId);
		const r = await _checkIn(volunteer, {
			eventId: SUNDAY,
			householdId: f.householdId,
			key: fam.session.key,
			picks: [
				{ personId: f.baby, roomId: "room-nursery", sticker: "8001" },
				{ personId: f.second, roomId: "room-elementary" },
			],
		});
		expect(r.stickers).toBe(false);
		expect(r.code).not.toMatch(/^\d+$/);
		const sam = await db.checkin.findFirstOrThrow({
			where: { personId: f.second },
		});
		expect(sam).toMatchObject({ securityCode: r.code, stickerCode: null });
	});
});

describe("choosing printer labels or stickers", () => {
	it("lets check-in managers switch, audited", async () => {
		const r = await _setCheckinStyle(admin, {
			eventId: SUNDAY,
			style: "stickers",
		});
		expect(r.style).toBe("stickers");
		const e = await db.checkinEvent.findUniqueOrThrow({
			where: { id: SUNDAY },
		});
		expect(e.checkinStyle).toBe("stickers");
		const log = await db.auditLog.findFirst({
			where: { action: "checkin.style_changed", entityId: SUNDAY },
		});
		expect(log?.metadata).toMatchObject({ from: "printer", to: "stickers" });
	});

	it("refuses members and volunteers", async () => {
		await expect(
			_setCheckinStyle(parent, { eventId: SUNDAY, style: "stickers" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_setCheckinStyle(volunteer, { eventId: SUNDAY, style: "stickers" }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});
