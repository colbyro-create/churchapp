// Invite links against a real database (docs/07 § 111).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _deletePage, _savePage } from "@/modules/pages/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { getInvite, openInvite } from "../links";
import { getSundayInvite } from "../sunday";

const admin: AppUser = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const ORIGIN = "https://leaders.heartcitychurch.net";
const TZ = "America/Chicago";

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("invite links", () => {
	it("one short link per thing, on the members app", async () => {
		const a = await getInvite("group", "g1", ORIGIN);
		const b = await getInvite("group", "g1", ORIGIN);
		expect(a.code).toBe(b.code);
		expect(a.url).toBe(`https://my.heartcitychurch.net/i/${a.code}`);
		expect(a.bits).toHaveLength(a.size * a.size);
		const c = await getInvite("event", "g1", ORIGIN);
		expect(c.code).not.toBe(a.code);
		expect(await db.inviteLink.count()).toBe(2);
	});

	it("opens where it should and counts the visit", async () => {
		const { code } = await getInvite("signup", "r1", ORIGIN);
		expect(await openInvite(code)).toBe("/my/signups/r1");
		expect(await openInvite(code.toUpperCase())).toBe("/my/signups/r1");
		const row = await db.inviteLink.findUnique({ where: { code } });
		expect(row?.opens).toBe(2);
		expect(await openInvite("nope!!")).toBeNull();
		expect(await openInvite("zzzzzz")).toBeNull();
	});

	it("pages open by their current web address; deleted pages don't", async () => {
		const p = await _savePage(admin, { title: "Easter", visibility: "link" });
		const { code } = await getInvite("page", p.id, ORIGIN);
		expect(await openInvite(code)).toBe("/my/news/easter");
		await _savePage(admin, {
			id: p.id,
			title: "Easter",
			slug: "easter-sunday",
			visibility: "link",
		});
		expect(await openInvite(code)).toBe("/my/news/easter-sunday");
		await _deletePage(admin, { id: p.id });
		expect(await openInvite(code)).toBeNull();
	});
});

describe("Join us Sunday", () => {
	it("shows only the date, series and topic, and moves on after it", async () => {
		const plan = await db.servicePlan.findFirst({
			where: { deletedAt: null },
			select: { id: true, event: { select: { startsAt: true } } },
		});
		expect(plan).not.toBeNull();
		if (!plan) return;
		const before = new Date(plan.event.startsAt.getTime() - 86_400_000);
		const s = await getSundayInvite(plan.id, before, TZ);
		expect(s.planId).toBe(plan.id);
		expect(Object.keys(s).sort()).toEqual(
			["planId", "seriesImageKey", "seriesTitle", "startsAt", "topic"].sort(),
		);
		// Long after: falls forward to the next service (or the usual time).
		const later = new Date(plan.event.startsAt.getTime() + 400 * 86_400_000);
		const next = await getSundayInvite(plan.id, later, TZ);
		expect(next.planId).not.toBe(plan.id);
		expect(next.startsAt.getTime()).toBeGreaterThan(later.getTime());
	});
});
