// Congregation app Family tab against a real database: you see yourself and
// your own household only; grown-ups get edit links for children.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { getMyFamily } from "../queries";

const as = (personId: string | null): AppUser => ({
	id: "seed-user-member",
	clerkId: null,
	role: "member",
	firstName: "M",
	lastName: "M",
	email: "member@dev.local",
	campusId: "seed-campus-main",
	personId,
});
const today = new Date("2026-12-10T12:00:00Z");

beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2015-03-01T00:00:00Z") },
	});
});
afterAll(disconnectTestDb);

describe("getMyFamily", () => {
	it("a parent sees their household, can edit the child and add a child", async () => {
		const f = await getMyFamily(as("seed-person-mike"), { today });
		expect(f?.household?.id).toBe("seed-household-thompson");
		expect(f?.members.map((m) => m.id)).toEqual([
			"seed-person-mike",
			"seed-person-sarah",
			"seed-person-ellie",
		]);
		expect(f?.members[0].isMe).toBe(true);
		const ellie = f?.members.find((m) => m.id === "seed-person-ellie");
		expect(ellie).toMatchObject({
			isChild: true,
			age: 11,
			editHref: "/my/family/seed-person-ellie/edit",
		});
		// Other grown-ups aren't edited from here.
		const sarah = f?.members.find((m) => m.id === "seed-person-sarah");
		expect(sarah?.editHref).toBeNull();
		expect(f?.canAddChild).toBe(true);
	});

	it("a child sees their family but can't edit others or add a child", async () => {
		const f = await getMyFamily(as("seed-person-ellie"), { today });
		expect(f?.members).toHaveLength(3);
		expect(f?.members.every((m) => m.editHref === null)).toBe(true);
		expect(f?.canAddChild).toBe(false);
	});

	it("someone with no household sees only themselves, and can edit their own record", async () => {
		const f = await getMyFamily(as("seed-person-member"), { today });
		expect(f?.household).toBeNull();
		expect(f?.members.map((m) => m.id)).toEqual(["seed-person-member"]);
		expect(f?.members[0].editHref).toBe("/my/profile/edit");
		// An adult with no household can still add a child (one is made then, § 119).
		expect(f?.canAddChild).toBe(true);
	});

	it("never shows people outside your household", async () => {
		const f = await getMyFamily(as("seed-person-pat"), { today });
		expect(f?.members.map((m) => m.id)).toEqual(["seed-person-pat"]);
	});

	it("an account not linked to a person has no family", async () => {
		expect(await getMyFamily(as(null), { today })).toBeNull();
	});

	it("leaves out household members who were removed", async () => {
		await db.person.update({
			where: { id: "seed-person-sarah" },
			data: { deletedAt: new Date() },
		});
		const f = await getMyFamily(as("seed-person-mike"), { today });
		expect(f?.members.map((m) => m.id)).not.toContain("seed-person-sarah");
	});
});
