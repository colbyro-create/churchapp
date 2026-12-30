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
	getLighting,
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
		});
	});
});
