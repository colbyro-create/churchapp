// Stations, labels, allergy notes and the checked-in People list against a
// real database (docs/07 § 73).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _saveMedical } from "@/modules/medical/actions";
import { getMedical } from "@/modules/medical/queries";
import { _mergePeople } from "@/modules/people-merge/merge";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _checkIn, getFamily, getTags, todaySession } from "../checkin";
import { checkinPeople } from "../people-report";
import { churchToday } from "../queries";
import {
	_launchStation,
	_removeStation,
	_saveLabel,
	_saveStation,
	getLabels,
	listStations,
} from "../stations";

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
const staff: AppUser = { ...admin, id: "seed-user-planner", role: "staff" };
const volunteer: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "volunteer",
	personId: "seed-person-planner",
	grants: { checkins: "edit" },
};
const leader: AppUser = {
	...volunteer,
	role: "leader",
	grants: { checkins: "manage" },
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const SUNDAY = "checkin-sunday";

async function makeFamily(last: string) {
	const today = await churchToday();
	const [y, m] = today.split("-").map(Number) as [number, number];
	const schoolYear = m >= 8 ? y : y - 1;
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
				birthdate: birth ? new Date(`${birth}T00:00:00Z`) : null,
				householdId: h.id,
			},
		});
		await db.householdMember.create({
			data: { householdId: h.id, personId: p.id, role },
		});
		return p.id;
	};
	const parent = await mk("Dana", "1985-04-01", "head");
	const kid = await mk("Kit", `${schoolYear - 5}-06-01`, "child");
	const parentUser: AppUser = {
		...base,
		id: `user-${last}`,
		role: "member",
		personId: parent,
	};
	await db.user.create({
		data: {
			id: parentUser.id,
			email: `${last.toLowerCase()}@example.test`,
			firstName: "Dana",
			lastName: last,
			role: "member",
		},
	});
	await db.person.update({
		where: { id: parent },
		data: { userId: parentUser.id },
	});
	return { householdId: h.id, parent, kid, parentUser };
}

beforeEach(async () => {
	await resetTestDb();
	await db.servicePlan.updateMany({ data: { checkinsOn: false } });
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
		},
	});
});
afterAll(async () => {
	await disconnectTestDb();
});

const note = { allergies: "Peanuts", medicalNotes: "  EpiPen   in bag " };

describe("allergies + medical notes", () => {
	it("parents read and change their own child's; other families can't", async () => {
		const f = await makeFamily("Rivera");
		await _saveMedical(f.parentUser, { personId: f.kid, ...note });
		const mine = await getMedical(f.parentUser, f.kid);
		expect(mine).toMatchObject({
			allergies: "Peanuts",
			medicalNotes: "EpiPen in bag",
		});
		expect(await getMedical(member, f.kid)).toBeNull();
		await expect(
			_saveMedical(member, { personId: f.kid, ...note }),
		).rejects.toBeInstanceOf(ForbiddenError);
		// Check-in grants don't open the notes outside the station.
		expect(await getMedical(volunteer, f.kid)).toBeNull();
		expect(await getMedical(leader, f.kid)).toBeNull();
		await expect(
			_saveMedical(leader, { personId: f.kid, ...note }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("every change is audited without the words; staff views are audited once per 30 min", async () => {
		const f = await makeFamily("Rivera");
		await _saveMedical(staff, { personId: f.kid, ...note });
		const changed = await db.auditLog.findFirst({
			where: { action: "medical.updated", entityId: f.kid },
		});
		expect(changed?.metadata).toEqual({ hasAllergies: true, hasNotes: true });
		expect(JSON.stringify(changed)).not.toContain("Peanuts");
		await getMedical(staff, f.kid);
		await getMedical(staff, f.kid);
		expect(
			await db.auditLog.count({
				where: { action: "medical.viewed", entityId: f.kid },
			}),
		).toBe(1);
		// Parents viewing their own child aren't logged.
		await getMedical(f.parentUser, f.kid);
		expect(
			await db.auditLog.count({
				where: { action: "medical.viewed", actorUserId: f.parentUser.id },
			}),
		).toBe(0);
		// Clearing both removes the row.
		await _saveMedical(staff, {
			personId: f.kid,
			allergies: " ",
			medicalNotes: "",
		});
		expect(await db.personMedical.count({ where: { personId: f.kid } })).toBe(
			0,
		);
	});

	it("the volunteer checking a child in sees the notes, and they print on the tag", async () => {
		const f = await makeFamily("Rivera");
		await _saveMedical(f.parentUser, { personId: f.kid, ...note });
		const fam = await getFamily(volunteer, SUNDAY, f.householdId);
		expect(fam.children[0]?.medical).toBe("Peanuts · EpiPen in bag");
		const s = await todaySession(SUNDAY);
		const r = await _checkIn(volunteer, {
			eventId: SUNDAY,
			householdId: f.householdId,
			key: s.key,
			picks: [{ personId: f.kid, roomId: "room-preschool" }],
		});
		const tags = await getTags(volunteer, SUNDAY, r.sessionId, r.code);
		expect(tags.children[0]).toMatchObject({
			firstName: "Kit",
			medical: "Peanuts · EpiPen in bag",
		});
	});

	it("merging two records keeps both sets of notes", async () => {
		const f = await makeFamily("Rivera");
		const { id: dup } = await db.person.create({
			data: {
				campusId: "seed-campus-main",
				firstName: "Kit",
				lastName: "Rivera",
			},
		});
		await db.personMedical.createMany({
			data: [
				{ personId: f.kid, allergies: "Peanuts" },
				{ personId: dup, allergies: "Dairy", medicalNotes: "Inhaler" },
			],
		});
		await _mergePeople(admin, { keepId: f.kid, otherId: dup, choices: {} });
		expect(
			await db.personMedical.findUnique({ where: { personId: f.kid } }),
		).toMatchObject({ allergies: "Peanuts; Dairy", medicalNotes: "Inhaler" });
		expect(await db.personMedical.count({ where: { personId: dup } })).toBe(0);
	});
});

describe("stations + labels", () => {
	it("managers set stations up; check-in volunteers see and launch them", async () => {
		await expect(
			_saveStation(volunteer, {
				name: "iPad",
				checkinEventId: SUNDAY,
				printMode: "airprint",
				labelStock: "brother_62x100",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		const { id } = await _saveStation(admin, {
			name: " Kids desk ",
			checkinEventId: SUNDAY,
			printMode: "airprint",
			labelStock: "brother_29x90",
		});
		const [row] = await listStations(volunteer);
		expect(row).toMatchObject({
			name: "Kids desk",
			eventName: "Sunday Morning",
			labelStock: "brother_29x90",
			lastUsedAt: null,
		});
		expect(await _launchStation(volunteer, id)).toEqual({ eventId: SUNDAY });
		expect((await listStations(volunteer))[0]?.lastUsedAt).not.toBeNull();
		await expect(listStations(member)).rejects.toBeInstanceOf(ForbiddenError);
		await expect(_launchStation(member, id)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await _removeStation(admin, id);
		expect(await listStations(admin)).toEqual([]);
	});

	it("labels start with everything on and save per kind", async () => {
		expect((await getLabels()).child.showAllergies).toBe(true);
		const input = {
			kind: "child" as const,
			showLastName: false,
			showRoom: true,
			showEvent: false,
			showDate: true,
			showAllergies: true,
			message: " Welcome! ",
		};
		await expect(_saveLabel(volunteer, input)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await _saveLabel(staff, input);
		const l = await getLabels();
		expect(l.child).toMatchObject({ showLastName: false, message: "Welcome!" });
		expect(l.parent.showLastName).toBe(true);
	});
});

describe("checked-in people", () => {
	it("staff see who came and how often; volunteers and leaders can't", async () => {
		const f = await makeFamily("Rivera");
		const s = await todaySession(SUNDAY);
		await _checkIn(volunteer, {
			eventId: SUNDAY,
			householdId: f.householdId,
			key: s.key,
			picks: [{ personId: f.kid, roomId: "room-preschool" }],
		});
		const r = await checkinPeople(staff, { days: 30 });
		expect(r.rows).toHaveLength(1);
		expect(r.rows[0]).toMatchObject({
			name: "Kit Rivera",
			times: 1,
			rooms: ["Preschool"],
			isNew: true,
		});
		expect(r.services).toBe(1);
		expect((await checkinPeople(staff, { days: 30, q: "zzz" })).rows).toEqual(
			[],
		);
		await expect(checkinPeople(volunteer, { days: 30 })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(checkinPeople(leader, { days: 30 })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});
});
