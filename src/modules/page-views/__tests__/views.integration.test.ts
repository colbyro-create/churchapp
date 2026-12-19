// Members app page views against a real database (docs/07 § 110).
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _savePage } from "@/modules/pages/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { getViewsReport } from "../queries";
import { countView } from "../record";

vi.mock("@/lib/auth/signed-in", () => ({ isSignedIn: async () => false }));
const { recordViewAction } = await import("../actions");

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
const TZ = "America/Chicago";

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("counting views", () => {
	it("adds up per day and counts each person once a day", async () => {
		const now = new Date();
		await countView("home", member.id, TZ, now);
		await countView("home", member.id, TZ, now);
		await countView("events", null, TZ, now);
		const rows = await db.pageViewDay.findMany({ orderBy: { key: "asc" } });
		expect(rows.map((r) => [r.key, r.views])).toEqual([
			["events", 1],
			["home", 2],
		]);
		expect(await db.appVisitDay.count()).toBe(1);
	});

	it("only counts real pages", async () => {
		await recordViewAction("/admin/users");
		await recordViewAction("/my/events/not-a-real-event");
		await recordViewAction(42);
		expect(await db.pageViewDay.count()).toBe(0);

		const p = await _savePage(admin, {
			title: "Baptism",
			visibility: "link",
		});
		await recordViewAction("/news/baptism");
		await recordViewAction("/my");
		const keys = (await db.pageViewDay.findMany()).map((r) => r.key).sort();
		expect(keys).toEqual(["home", `page:${p.id}`]);
	});
});

describe("report", () => {
	it("is for admins and staff only, and names pages", async () => {
		const p = await _savePage(admin, { title: "Easter", visibility: "public" });
		const now = new Date();
		await countView(`page:${p.id}`, member.id, TZ, now);
		await countView("home", member.id, TZ, now);
		await expect(
			getViewsReport(member, { days: 7, timezone: TZ }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const r = await getViewsReport(admin, { days: 7, timezone: TZ, now });
		expect(r.total).toBe(2);
		expect(r.uniqueVisitors).toBe(1);
		expect(r.daily.at(-1)).toBe(2);
		expect(r.top).toEqual([
			expect.objectContaining({ label: "Easter", kind: "News & pages" }),
		]);
	});
});
