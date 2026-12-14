// Guest sign-ups and guest "ask to join" against a real database (docs/07
// § 55): no account, a Visitor record made (or reused), public things only.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createEvent } from "@/modules/calendar/actions";
import { _createGroup, _guestJoinGroup } from "@/modules/groups/actions";
import { getPublicGroup } from "@/modules/groups/queries";
import {
	_addQuestion,
	_addSelectionType,
	_createRegistration,
	_guestSignUp,
	_setRegistrationClosed,
} from "@/modules/registrations/actions";
import { getGuestSignupPage } from "@/modules/registrations/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { GUEST_HOURLY_LIMIT } from "../rules";

const admin: AppUser = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "",
	campusId: "seed-campus-main",
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};

const ann = {
	firstName: "Ann",
	lastName: "Guest",
	email: "ann.guest@example.com",
	phone: "979-555-0199",
	adult: true,
};

async function regOn(calendarId: string, name = "Picnic") {
	const e = await _createEvent(admin, {
		name,
		calendarId,
		allDay: false,
		startDate: "2027-01-09",
		startTime: "11:00",
		endTime: "14:00",
	});
	const { id } = await _createRegistration(admin, { eventId: e.id });
	await db.registration.update({
		where: { id },
		data: { publishedAt: new Date() },
	});
	return id;
}

const now = new Date("2026-12-11T15:00:00Z");

let groupId: string;

beforeEach(async () => {
	await resetTestDb();
	await db.calendar.update({
		where: { id: "seed-calendar-church" },
		data: { isPublic: true },
	});
	({ id: groupId } = await _createGroup(admin, {
		name: "Young Adults",
		joinMode: "open",
	}));
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("guest event sign-up", () => {
	it("picks a selection type (never a leaders-only one) and gets a number", async () => {
		const regId = await regOn("seed-calendar-church");
		const adult = await _addSelectionType(admin, {
			registrationId: regId,
			name: "Adult",
			price: "$10",
		});
		const staff = await _addSelectionType(admin, {
			registrationId: regId,
			name: "Staff",
			leadersOnly: true,
		});
		await expect(
			_guestSignUp({ registrationId: regId, guest: ann, answers: {} }, now),
		).rejects.toThrow();
		await expect(
			_guestSignUp(
				{
					registrationId: regId,
					guest: ann,
					answers: {},
					selectionTypeId: staff.id,
				},
				now,
			),
		).rejects.toThrow();
		expect(await db.person.count({ where: { createdVia: "guest" } })).toBe(0);
		const r = await _guestSignUp(
			{
				registrationId: regId,
				guest: ann,
				answers: {},
				selectionTypeId: adult.id,
			},
			now,
		);
		expect(r).toMatchObject({ confirmed: ["Ann Guest"], totalCents: 1000 });
		expect(r.number).toBeGreaterThanOrEqual(1001);
		const row = await db.registrant.findFirstOrThrow({
			where: { registrationId: regId },
		});
		expect(row).toMatchObject({ selectionTypeId: adult.id, priceCents: 1000 });
	});

	it("makes a Visitor record with no account and signs them up", async () => {
		const regId = await regOn("seed-calendar-church");
		const r = await _guestSignUp(
			{ registrationId: regId, guest: ann, answers: {} },
			now,
		);
		expect(r.confirmed).toEqual(["Ann Guest"]);
		const p = await db.person.findFirstOrThrow({
			where: { email: ann.email },
			include: { membershipStatus: true },
		});
		expect(p.createdVia).toBe("guest");
		expect(p.userId).toBeNull();
		expect(p.membershipStatus?.name).toBe("Visitor");
		const reg = await db.registrant.findFirstOrThrow({
			where: { registrationId: regId, personId: p.id },
		});
		expect(reg.signedUpByUserId).toBeNull();
		expect(reg.status).toBe("confirmed");
	});

	it("reuses their guest record next time, and says if they're already in", async () => {
		const a = await regOn("seed-calendar-church", "A");
		const b = await regOn("seed-calendar-church", "B");
		await _guestSignUp({ registrationId: a, guest: ann, answers: {} }, now);
		await _guestSignUp(
			{
				registrationId: b,
				guest: { ...ann, email: "ANN.GUEST@example.com", firstName: "ann" },
				answers: {},
			},
			now,
		);
		expect(await db.person.count({ where: { createdVia: "guest" } })).toBe(1);
		await expect(
			_guestSignUp({ registrationId: a, guest: ann, answers: {} }, now),
		).rejects.toThrow(/already signed up/);
	});

	it("never attaches to a member's record by typing their email", async () => {
		const regId = await regOn("seed-calendar-church");
		const mike = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-mike" },
		});
		await _guestSignUp(
			{
				registrationId: regId,
				guest: {
					...ann,
					firstName: mike.firstName,
					lastName: mike.lastName,
					email: mike.email ?? "mike@example.com",
				},
				answers: {},
			},
			now,
		);
		expect(
			await db.registrant.count({
				where: { registrationId: regId, personId: "seed-person-mike" },
			}),
		).toBe(0);
	});

	it("only for events the public can see", async () => {
		const regId = await regOn("seed-calendar-ministries");
		expect(await getGuestSignupPage(regId, now)).toBeNull();
		await expect(
			_guestSignUp({ registrationId: regId, guest: ann, answers: {} }, now),
		).rejects.toBeInstanceOf(NotFoundError);
		expect(await db.person.count({ where: { createdVia: "guest" } })).toBe(0);
	});

	it("respects the sign-up window", async () => {
		const regId = await regOn("seed-calendar-church");
		await _setRegistrationClosed(admin, { id: regId, isClosed: true });
		await expect(
			_guestSignUp({ registrationId: regId, guest: ann, answers: {} }, now),
		).rejects.toBeInstanceOf(ConflictError);
	});

	it("checks answers before making any record", async () => {
		const regId = await regOn("seed-calendar-church");
		await _addQuestion(admin, {
			registrationId: regId,
			label: "T-shirt size",
			kind: "text",
			options: "",
			required: true,
		});
		await expect(
			_guestSignUp({ registrationId: regId, guest: ann, answers: {} }, now),
		).rejects.toThrow();
		expect(await db.person.count({ where: { createdVia: "guest" } })).toBe(0);
		const q = await db.registrationQuestion.findFirstOrThrow({
			where: { registrationId: regId },
		});
		await _guestSignUp(
			{
				registrationId: regId,
				guest: ann,
				answers: { guest: { [q.id]: "M" } },
			},
			now,
		);
		expect(await db.registrationAnswer.count()).toBe(1);
	});

	it("requires the 18+ box", async () => {
		const regId = await regOn("seed-calendar-church");
		await expect(
			_guestSignUp(
				{ registrationId: regId, guest: { ...ann, adult: false }, answers: {} },
				now,
			),
		).rejects.toThrow();
	});

	it("stops a flood of new guest records", async () => {
		const regId = await regOn("seed-calendar-church");
		await db.person.createMany({
			data: Array.from({ length: GUEST_HOURLY_LIMIT }, (_, i) => ({
				campusId: "seed-campus-main",
				firstName: "Bot",
				lastName: `${i}`,
				email: `bot${i}@example.com`,
				createdVia: "guest",
				createdAt: new Date(now.getTime() - 60_000),
			})),
		});
		await expect(
			_guestSignUp({ registrationId: regId, guest: ann, answers: {} }, now),
		).rejects.toBeInstanceOf(ConflictError);
	});
});

describe("guest ask to join a group", () => {
	async function openGroup(id: string, over: Record<string, unknown> = {}) {
		await db.group.update({
			where: { id: id },
			data: {
				visibility: "public",
				joinMode: "open",
				closeAtCount: null,
				autoCloseOn: null,
				...over,
			},
		});
	}

	it("is always a request, even for anyone-can-join groups", async () => {
		await openGroup(groupId);
		const r = await _guestJoinGroup({ groupId: groupId, guest: ann }, now);
		expect(r.status).toBe("pending");
		const p = await db.person.findFirstOrThrow({ where: { email: ann.email } });
		const m = await db.groupMember.findUniqueOrThrow({
			where: {
				groupId_personId: {
					groupId: groupId,
					personId: p.id,
				},
			},
		});
		expect(m.status).toBe("pending");
		expect(m.addedByUserId).toBeNull();
		const again = await _guestJoinGroup({ groupId: groupId, guest: ann }, now);
		expect(again.status).toBe("already");
	});

	it("not for private groups, closed groups or the church prayer group", async () => {
		await openGroup(groupId, { visibility: "private" });
		await expect(
			_guestJoinGroup({ groupId: groupId, guest: ann }, now),
		).rejects.toBeInstanceOf(NotFoundError);
		expect(await getPublicGroup(groupId, now)).toBeNull();

		await openGroup(groupId, { joinMode: "closed" });
		await expect(
			_guestJoinGroup({ groupId: groupId, guest: ann }, now),
		).rejects.toBeInstanceOf(ConflictError);

		const prayer = await db.group.findFirst({ where: { everyone: true } });
		if (prayer) {
			await expect(
				_guestJoinGroup({ groupId: prayer.id, guest: ann }, now),
			).rejects.toBeInstanceOf(NotFoundError);
		}
		await db.group.update({
			where: { id: groupId },
			data: { everyone: true, joinMode: "open" },
		});
		await expect(
			_guestJoinGroup({ groupId, guest: ann }, now),
		).rejects.toBeInstanceOf(NotFoundError);
		expect(await db.person.count({ where: { createdVia: "guest" } })).toBe(0);
	});

	it("the public page never shows the street address", async () => {
		await openGroup(groupId, {
			address: "123 Main St, Angleton",
			location: "Smith home",
		});
		const g = await getPublicGroup(groupId, now);
		expect(g?.location).toBe("Smith home");
		expect(JSON.stringify(g)).not.toContain("123 Main");
	});
});
