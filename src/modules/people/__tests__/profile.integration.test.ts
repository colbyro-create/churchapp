// Step 4 profile rules against a real database (docs/07 § 4):
//   • People editors can set every field, including status and join date.
//   • Someone on their own profile can change personal fields only.
//   • Leaders with People:edit can't edit children (18 and under).

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _updatePerson } from "../actions";
import { getPerson, listMembershipStatuses } from "../queries";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@dev.local",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const leader: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { people: "edit" },
};

const today = new Date("2026-12-10T12:00:00Z");

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("membership statuses", () => {
	it("seeds Visitor, Member, Serve Team, Staff in order", async () => {
		const names = (await listMembershipStatuses(admin)).map((s) => s.name);
		expect(names).toEqual(["Visitor", "Member", "Serve Team", "Staff"]);
	});
	it("are not listed for members (no directory)", async () => {
		await expect(listMembershipStatuses(member)).rejects.toThrow(
			ForbiddenError,
		);
	});
});

describe("full edit (admin)", () => {
	it("saves every new field", async () => {
		const member = await db.membershipStatus.findUniqueOrThrow({
			where: { name: "Member" },
		});
		await _updatePerson(admin, {
			id: "seed-person-pat",
			firstName: "Patricia",
			nickname: "Pat",
			middleName: "Ann",
			lastName: "Nguyen",
			email: "PAT@Example.com",
			phone: "979-555-0100",
			campusId: "seed-campus-main",
			birthdate: "1985-04-02",
			gender: "female",
			maritalStatus: "married",
			anniversary: "2010-06-12",
			addressLine1: "123 Main St",
			city: "Angleton",
			state: "TX",
			postalCode: "77515",
			membershipStatusId: member.id,
			joinDate: "2024-01-07",
		});
		const p = await getPerson(admin, "seed-person-pat", { today });
		expect(p).toMatchObject({
			nickname: "Pat",
			middleName: "Ann",
			email: "pat@example.com",
			gender: "female",
			maritalStatus: "married",
			city: "Angleton",
			membershipStatus: { name: "Member" },
		});
		expect(p?.anniversary?.toISOString().slice(0, 10)).toBe("2010-06-12");
		expect(p?.joinDate?.toISOString().slice(0, 10)).toBe("2024-01-07");
	});

	it("rejects an unknown status", async () => {
		await expect(
			_updatePerson(admin, {
				id: "seed-person-pat",
				firstName: "Pat",
				lastName: "Nguyen",
				campusId: "seed-campus-main",
				membershipStatusId: "nope",
			}),
		).rejects.toThrow(/Status not found/);
	});
});

describe("own profile (member)", () => {
	it("updates personal fields but ignores status, join date and location", async () => {
		const serve = await db.membershipStatus.findUniqueOrThrow({
			where: { name: "Serve Team" },
		});
		await _updatePerson(member, {
			id: "seed-person-member",
			firstName: "Dana",
			lastName: "Member",
			city: "Angleton",
			anniversary: "2015-05-05",
			membershipStatusId: serve.id,
			joinDate: "2000-01-01",
			campusId: "seed-campus-north",
		});
		const row = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-member" },
		});
		expect(row.firstName).toBe("Dana");
		expect(row.city).toBe("Angleton");
		expect(row.membershipStatusId).toBeNull();
		expect(row.joinDate).toBeNull();
		expect(row.campusId).toBe("seed-campus-main");
		const log = await db.auditLog.findFirst({
			where: { action: "person.updated", entityId: "seed-person-member" },
		});
		expect(log?.metadata).toMatchObject({ scope: "own_profile" });
	});

	it("cannot edit someone else", async () => {
		await expect(
			_updatePerson(member, {
				id: "seed-person-pat",
				firstName: "X",
				lastName: "Y",
			}),
		).rejects.toThrow(ForbiddenError);
	});
});

describe("children (18 and under)", () => {
	beforeEach(async () => {
		await db.person.update({
			where: { id: "seed-person-ellie" },
			data: { birthdate: new Date("2015-03-01T00:00:00Z") },
		});
	});

	it("a leader with People:edit can't edit a child — looks like it doesn't exist", async () => {
		await expect(
			_updatePerson(
				leader,
				{
					id: "seed-person-ellie",
					firstName: "E",
					lastName: "T",
					campusId: "seed-campus-main",
				},
				{ today },
			),
		).rejects.toThrow(NotFoundError);
	});

	it("an admin can", async () => {
		await _updatePerson(
			admin,
			{
				id: "seed-person-ellie",
				firstName: "Ellie",
				lastName: "Thompson",
				campusId: "seed-campus-main",
				city: "Angleton",
			},
			{ today },
		);
		const row = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-ellie" },
		});
		expect(row.city).toBe("Angleton");
	});

	it("a leader with People:edit can still edit adults", async () => {
		await _updatePerson(
			leader,
			{
				id: "seed-person-pat",
				firstName: "Pat",
				lastName: "Nguyen",
				campusId: "seed-campus-main",
				city: "Lake Jackson",
			},
			{ today },
		);
		const row = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-pat" },
		});
		expect(row.city).toBe("Lake Jackson");
	});
});
