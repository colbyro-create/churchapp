// Sunday run sheet against a real database (docs/07 § 101).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { getRunSheet } from "../run-sheet";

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
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

describe("getRunSheet", () => {
	beforeEach(async () => {
		await resetTestDb();
	});
	afterAll(disconnectTestDb);

	it("is for schedulers only", async () => {
		await expect(getRunSheet(member)).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("shows the plan's order and team, ones to chase first", async () => {
		const plan = await db.servicePlan.findFirstOrThrow({
			where: { deletedAt: null, assignments: { some: {} } },
			select: { id: true, event: { select: { startsAt: true } } },
		});
		const sheet = await getRunSheet(admin, {
			planId: plan.id,
			now: new Date(plan.event.startsAt.getTime() - 3600_000),
		});
		expect(sheet?.plan.id).toBe(plan.id);
		expect(sheet?.current).toBe(-1);
		const people = sheet?.teams.flatMap((t) => t.people) ?? [];
		expect(people.length).toBeGreaterThan(0);
		for (const t of sheet?.teams ?? []) {
			const order = t.people.map((p) =>
				p.status === "declined" ? 0 : p.status === "unconfirmed" ? 1 : 2,
			);
			expect(order).toEqual([...order].sort());
		}
	});
});
