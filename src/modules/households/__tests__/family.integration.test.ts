// Family self-service against a real database: household grown-ups update
// their children and add a child; nobody else can.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { getPerson } from "@/modules/people/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _addChildToHousehold, _updateFamilyMember } from "../family-actions";
import { getHouseholdForFamily } from "../queries";

// Real user row (for the audit log), acting as the given person.
const as = (personId: string): AppUser => ({
	id: "seed-user-member",
	clerkId: null,
	role: "member",
	firstName: "M",
	lastName: "M",
	email: "member@dev.local",
	campusId: "seed-campus-main",
	personId,
});
const mike = as("seed-person-mike"); // head
const sarah = as("seed-person-sarah"); // spouse
const ellie = as("seed-person-ellie"); // child
const pat = as("seed-person-pat"); // not in the household
const today = new Date("2026-12-10T12:00:00Z");

async function hid() {
	return (
		await db.person.findUniqueOrThrow({ where: { id: "seed-person-mike" } })
	).householdId as string;
}

beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2015-03-01T00:00:00Z") },
	});
});
afterAll(disconnectTestDb);

describe("updating a child", () => {
	it("a parent updates their child's details (audit: scope family)", async () => {
		await _updateFamilyMember(sarah, {
			id: "seed-person-ellie",
			firstName: "Eleanor",
			nickname: "Ellie",
			lastName: "Thompson",
			birthdate: "2015-03-01",
		});
		const row = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-ellie" },
		});
		expect(row.firstName).toBe("Eleanor");
		const log = await db.auditLog.findFirst({
			where: { action: "person.updated", entityId: "seed-person-ellie" },
		});
		expect(log?.metadata).toMatchObject({ scope: "family" });
	});

	it("a parent can't edit another adult in the household this way", async () => {
		await expect(
			_updateFamilyMember(mike, {
				id: "seed-person-sarah",
				firstName: "S",
				lastName: "T",
			}),
		).rejects.toThrow(NotFoundError);
	});

	it("a child can't edit a sibling or parent", async () => {
		await expect(
			_updateFamilyMember(ellie, {
				id: "seed-person-ellie",
				firstName: "E",
				lastName: "T",
			}),
		).rejects.toThrow(ForbiddenError);
	});

	it("someone outside the household is refused", async () => {
		await expect(
			_updateFamilyMember(pat, {
				id: "seed-person-ellie",
				firstName: "E",
				lastName: "T",
			}),
		).rejects.toThrow(ForbiddenError);
	});

	it("church-side fields sent anyway are ignored", async () => {
		await _updateFamilyMember(mike, {
			id: "seed-person-ellie",
			firstName: "Ellie",
			lastName: "Thompson",
			membershipStatusId: "seed-status-member",
			campusId: "seed-campus-north",
		});
		const row = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-ellie" },
		});
		expect(row.membershipStatusId).toBeNull();
		expect(row.campusId).toBe("seed-campus-main");
	});
});

describe("adding a child", () => {
	it("a parent adds a child to their household", async () => {
		const h = await hid();
		const { id } = await _addChildToHousehold(mike, {
			householdId: h,
			firstName: "Sam",
			lastName: "Thompson",
			birthdate: "2022-09-09",
		});
		const row = await db.person.findUniqueOrThrow({ where: { id } });
		expect(row.householdId).toBe(h);
		expect(
			await db.householdMember.findFirst({ where: { personId: id } }),
		).toMatchObject({ role: "child" });
		// The parent can see the new child on their profile.
		const seen = await getPerson(mike, id, { today });
		expect(seen?.firstName).toBe("Sam");
	});

	it("outsiders and children can't add", async () => {
		const h = await hid();
		const input = { householdId: h, firstName: "X", lastName: "Y" };
		await expect(_addChildToHousehold(pat, input)).rejects.toThrow(
			ForbiddenError,
		);
		await expect(_addChildToHousehold(ellie, input)).rejects.toThrow(
			ForbiddenError,
		);
	});

	it("the add-child page is only for the household's grown-ups", async () => {
		const h = await hid();
		expect(await getHouseholdForFamily(sarah, h)).toMatchObject({
			lastName: "Thompson",
		});
		expect(await getHouseholdForFamily(pat, h)).toBeNull();
		expect(await getHouseholdForFamily(ellie, h)).toBeNull();
	});
});
