// Services Overview + "Remind" against a real database (docs/07 § 93).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _remindWaiting } from "../overview-actions";
import { getServicesOverview } from "../overview-queries";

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

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("getServicesOverview", () => {
	it("shows the next service, its order and who's still needed", async () => {
		const o = await getServicesOverview(admin);
		expect(o.canAssign).toBe(true);
		const next = o.next;
		expect(next?.id).toBe("seed-plan-sunday");
		expect(next?.items.map((i) => i.title)).toEqual([
			"Opening Song — Great Are You Lord",
			"Scripture Reading",
			"Closing Song — Doxology",
		]);
		expect(next?.totalSeconds).toBe(480);
		expect(next?.items[1]?.startsAt.getTime()).toBe(
			(next?.startsAt.getTime() ?? 0) + 240_000,
		);
		const cov = next?.coverage;
		expect(cov?.waiting).toBe(2);
		expect(cov?.filled).toBeGreaterThanOrEqual(2);
		expect(cov?.spots.map((s) => s.positionName)).toEqual(
			expect.arrayContaining(["Guitarist", "Sound Tech"]),
		);
		expect(cov?.spots.map((s) => s.positionName)).not.toContain("Vocalist");
	});

	it("counts declines as open and names the grown-up who said no", async () => {
		await db.servicePlanAssignment.update({
			where: { id: "seed-assignment-vocalist" },
			data: { status: "declined" },
		});
		const o = await getServicesOverview(admin);
		const vocal = o.next?.coverage?.spots.find(
			(s) => s.positionName === "Vocalist",
		);
		expect(vocal?.open).toBe(1);
		expect(vocal?.declined.length).toBe(1);
	});
});

describe("_remindWaiting", () => {
	it("nudges people who haven't answered, once a day", async () => {
		const now = new Date();
		const first = await _remindWaiting(
			admin,
			{ planId: "seed-plan-sunday" },
			now,
		);
		expect(first).toEqual({ reminded: 2, skipped: 0 });
		const rows = await db.servicePlanAssignment.findMany({
			where: { planId: "seed-plan-sunday" },
			select: { nudgedAt: true },
		});
		expect(rows.every((r) => r.nudgedAt?.getTime() === now.getTime())).toBe(
			true,
		);

		const again = await _remindWaiting(
			admin,
			{ planId: "seed-plan-sunday" },
			new Date(now.getTime() + 3600_000),
		);
		expect(again).toEqual({ reminded: 0, skipped: 2 });

		const tomorrow = await _remindWaiting(
			admin,
			{ planId: "seed-plan-sunday" },
			new Date(now.getTime() + 25 * 3600_000),
		);
		expect(tomorrow.reminded).toBe(2);

		const log = await db.auditLog.count({ where: { action: "plan.reminded" } });
		expect(log).toBe(2);
	});

	it("skips people who already answered", async () => {
		await db.servicePlanAssignment.update({
			where: { id: "seed-assignment-vocalist" },
			data: { status: "confirmed" },
		});
		const r = await _remindWaiting(admin, { planId: "seed-plan-sunday" });
		expect(r).toEqual({ reminded: 1, skipped: 0 });
	});

	it("is for schedulers only", async () => {
		await expect(
			_remindWaiting(member, { planId: "seed-plan-sunday" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_remindWaiting(admin, { planId: "no-such-plan" }),
		).rejects.toBeInstanceOf(NotFoundError);
	});
});
