// Household management against a real database (docs/07 § 4).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { getPerson } from "@/modules/people/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addHouseholdMember,
	_createHousehold,
	_removeHouseholdMember,
	_renameHousehold,
	_setHouseholdRole,
} from "../actions";
import { getHouseholdForManage } from "../queries";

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
const leader: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { people: "edit" },
};
const today = new Date("2026-12-10T12:00:00Z");

async function householdId() {
	const p = await db.person.findUniqueOrThrow({
		where: { id: "seed-person-mike" },
	});
	return p.householdId as string;
}

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("seeded roles", () => {
	it("Thompsons have head, spouse, child", async () => {
		const h = await getHouseholdForManage(admin, await householdId(), {
			today,
		});
		expect(h?.members.map((m) => [m.firstName, m.role])).toEqual([
			["Mike", "head"],
			["Sarah", "spouse"],
			["Ellie", "child"],
		]);
	});
});

describe("create / add / role / remove", () => {
	it("starts a household with the person as head and keeps people.household_id in sync", async () => {
		const { id } = await _createHousehold(
			admin,
			{ personId: "seed-person-pat" },
			{ today },
		);
		const row = await db.household.findUniqueOrThrow({ where: { id } });
		expect(row.name).toBe("Nguyen Household");
		expect(row.primaryPersonId).toBe("seed-person-pat");
		const pat = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-pat" },
		});
		expect(pat.householdId).toBe(id);
		expect(
			await db.householdMember.findFirst({
				where: { personId: "seed-person-pat" },
			}),
		).toMatchObject({ role: "head" });
		expect(
			await db.auditLog.count({
				where: { action: "household.created", entityId: id },
			}),
		).toBe(1);
	});

	it("won't start a second household for someone already in one", async () => {
		await expect(
			_createHousehold(admin, { personId: "seed-person-mike" }, { today }),
		).rejects.toThrow(ConflictError);
	});

	it("adds a person, and moves someone from another household (§ 121)", async () => {
		const hid = await householdId();
		await _addHouseholdMember(
			admin,
			{ householdId: hid, personId: "seed-person-jordan", role: "adult" },
			{ today },
		);
		const j = await getPerson(admin, "seed-person-jordan", { today });
		expect(j?.household?.id).toBe(hid);
		expect(
			j?.household?.members.find((m) => m.id === "seed-person-jordan")?.role,
		).toBe("adult");

		const { id: other } = await _createHousehold(
			admin,
			{ personId: "seed-person-pat" },
			{ today },
		);
		await _addHouseholdMember(
			admin,
			{ householdId: other, personId: "seed-person-jordan", role: "spouse" },
			{ today },
		);
		const moved = await getPerson(admin, "seed-person-jordan", { today });
		expect(moved?.household?.id).toBe(other);
		expect(
			await db.householdMember.count({
				where: { householdId: hid, personId: "seed-person-jordan" },
			}),
		).toBe(0);
		// Adding someone already here is still refused.
		await expect(
			_addHouseholdMember(
				admin,
				{ householdId: other, personId: "seed-person-jordan", role: "adult" },
				{ today },
			),
		).rejects.toThrow(ConflictError);
	});

	it("moving the last person out closes their old household", async () => {
		const { id: solo } = await _createHousehold(
			admin,
			{ personId: "seed-person-pat" },
			{ today },
		);
		const hid = await householdId();
		await _addHouseholdMember(
			admin,
			{ householdId: hid, personId: "seed-person-pat", role: "adult" },
			{ today },
		);
		expect(
			(await db.household.findUniqueOrThrow({ where: { id: solo } })).deletedAt,
		).not.toBeNull();
	});

	it("making someone head makes them the primary contact", async () => {
		const hid = await householdId();
		await _setHouseholdRole(
			admin,
			{ householdId: hid, personId: "seed-person-sarah", role: "head" },
			{ today },
		);
		expect(
			(await db.household.findUniqueOrThrow({ where: { id: hid } }))
				.primaryPersonId,
		).toBe("seed-person-sarah");
	});

	it("removing the primary contact hands it to another adult; removing the last member closes the household", async () => {
		const hid = await householdId();
		await _removeHouseholdMember(
			admin,
			{ householdId: hid, personId: "seed-person-mike" },
			{ today },
		);
		expect(
			(await db.household.findUniqueOrThrow({ where: { id: hid } }))
				.primaryPersonId,
		).toBe("seed-person-sarah");
		expect(
			(await db.person.findUniqueOrThrow({ where: { id: "seed-person-mike" } }))
				.householdId,
		).toBeNull();

		await _removeHouseholdMember(
			admin,
			{ householdId: hid, personId: "seed-person-sarah" },
			{ today },
		);
		const r = await _removeHouseholdMember(
			admin,
			{ householdId: hid, personId: "seed-person-ellie" },
			{ today },
		);
		expect(r.householdDeleted).toBe(true);
		expect(
			(await db.household.findUniqueOrThrow({ where: { id: hid } })).deletedAt,
		).not.toBeNull();
	});

	it("renames", async () => {
		const hid = await householdId();
		await _renameHousehold(admin, { householdId: hid, name: "The Thompsons" });
		expect(
			(await db.household.findUniqueOrThrow({ where: { id: hid } })).name,
		).toBe("The Thompsons");
	});
});

describe("children stay protected", () => {
	beforeEach(async () => {
		await db.person.update({
			where: { id: "seed-person-ellie" },
			data: { birthdate: new Date("2015-03-01T00:00:00Z") },
		});
	});

	it("a leader with People:edit doesn't see the child on the manage page", async () => {
		const h = await getHouseholdForManage(leader, await householdId(), {
			today,
		});
		expect(h?.members.map((m) => m.firstName)).toEqual(["Mike", "Sarah"]);
	});

	it("…and can't change or remove the child", async () => {
		const hid = await householdId();
		await expect(
			_setHouseholdRole(
				leader,
				{ householdId: hid, personId: "seed-person-ellie", role: "adult" },
				{ today },
			),
		).rejects.toThrow(NotFoundError);
		await expect(
			_removeHouseholdMember(
				leader,
				{ householdId: hid, personId: "seed-person-ellie" },
				{ today },
			),
		).rejects.toThrow(NotFoundError);
	});

	it("…but can manage the adults", async () => {
		const hid = await householdId();
		await _setHouseholdRole(
			leader,
			{ householdId: hid, personId: "seed-person-sarah", role: "adult" },
			{ today },
		);
		const m = await db.householdMember.findFirst({
			where: { personId: "seed-person-sarah" },
		});
		expect(m?.role).toBe("adult");
	});
});
