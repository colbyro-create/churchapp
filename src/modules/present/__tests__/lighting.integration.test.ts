// Production → Lighting against a real database (docs/07 § 162): who may save
// lights and looks, and that each save keeps the other half.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_saveLightFixtures,
	_saveLightLooks,
	_saveLightSpots,
	getLighting,
	getLightPlanItems,
} from "../lighting-db";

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

const wash = {
	id: "fx1",
	name: "Stage wash",
	address: 1,
	kind: "drgb",
	group: "Stage",
};
const house = {
	id: "fx2",
	name: "House",
	address: 5,
	kind: "dimmer",
	group: "",
};

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("lighting saves", () => {
	it("editors save lights and looks; each save keeps the other", async () => {
		await _saveLightFixtures(admin, { fixtures: [wash, house] });
		await _saveLightLooks(admin, {
			looks: [
				{
					id: "l1",
					name: "Worship",
					color: "#1f4bff",
					fade: 3,
					levels: {
						fx1: { i: 80, c: "#1f4bff" },
						fx2: { i: 20, c: "#ffffff" },
					},
				},
			],
		});
		let s = await getLighting(viewer);
		expect(s.fixtures).toHaveLength(2);
		expect(s.looks[0].levels.fx2.i).toBe(20);
		// Removing a light drops it from looks but keeps the look.
		await _saveLightFixtures(admin, { fixtures: [wash] });
		s = await getLighting(admin);
		expect(s.looks).toHaveLength(1);
		expect(Object.keys(s.looks[0].levels)).toEqual(["fx1"]);
		const audited = await db.auditLog.count({
			where: { action: "lighting.fixtures_saved" },
		});
		expect(audited).toBe(2);
	});

	it("refuses clashing addresses", async () => {
		await expect(
			_saveLightFixtures(admin, { fixtures: [wash, { ...house, address: 3 }] }),
		).rejects.toThrow(/share channel 3/);
	});

	it("viewers run the lights but can't save; members can't open it", async () => {
		await expect(
			_saveLightFixtures(viewer, { fixtures: [wash] }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(_saveLightLooks(viewer, { looks: [] })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(getLighting(member)).rejects.toBeInstanceOf(ForbiddenError);
		await expect(getLighting(viewer)).resolves.toEqual({
			fixtures: [],
			looks: [],
			spots: [],
		});
	});
});

describe("HC Lights spots (§ 163)", () => {
	const mover = { ...wash, id: "mv1", name: "MB1", kind: "mover", address: 10 };
	it("editors save spots; they drop lights that are gone and survive other saves", async () => {
		await _saveLightFixtures(admin, { fixtures: [mover] });
		await _saveLightSpots(admin, {
			spots: [
				{
					id: "sp1",
					name: "Back wall",
					aims: { mv1: { ax: 40, ay: 20 }, gone: { ax: 1, ay: 1 } },
				},
			],
		});
		let l = await getLighting(admin);
		expect(l.spots).toEqual([
			{ id: "sp1", name: "Back wall", aims: { mv1: { ax: 40, ay: 20 } } },
		]);
		await _saveLightLooks(admin, { looks: [] });
		await _saveLightFixtures(admin, {
			fixtures: [{ ...mover, x: 100, y: 200 }],
		});
		l = await getLighting(admin);
		expect(l.spots).toHaveLength(1);
		expect(l.fixtures[0]).toMatchObject({ x: 100, y: 200 });
	});

	it("viewers can't save spots; members can't read a plan's order", async () => {
		await expect(_saveLightSpots(viewer, { spots: [] })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(
			getLightPlanItems(member, "seed-plan-1"),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(getLightPlanItems(viewer, "nope")).resolves.toEqual([]);
	});
});
