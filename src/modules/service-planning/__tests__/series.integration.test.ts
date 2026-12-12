// Sermon series library against a real database (docs/07 § 62).
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { getScheduleMatrix } from "@/modules/scheduling/matrix";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addSeriesToPlans,
	_createSeries,
	_removeSeriesImage,
	_setPlanSeries,
	_setSeriesActive,
	_setSeriesImage,
	_setSeriesTopics,
	_updateSeries,
} from "../series-actions";
import {
	getPlanSeries,
	getSeries,
	listSeries,
	seriesChoices,
} from "../series-queries";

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
const DAY = 86400000;

async function makePlan(id: string, inDays: number) {
	await db.event.create({
		data: {
			id: `event-${id}`,
			name: "Sunday Service",
			eventType: "service",
			campusId: "seed-campus-main",
			startsAt: new Date(Date.now() + inDays * DAY),
			createdByUserId: "seed-user-admin",
		},
	});
	await db.servicePlan.create({
		data: {
			id,
			eventId: `event-${id}`,
			title: "Sunday Service",
			serviceTypeId: "service-type-sunday",
			createdByUserId: "seed-user-admin",
		},
	});
}

beforeEach(async () => {
	await resetTestDb();
	await makePlan("w1", 3);
	await makePlan("w2", 10);
	await makePlan("w3", 17);
});

afterAll(disconnectTestDb);

describe("series library", () => {
	it("create once, add to several weeks, topics per week", async () => {
		const s = await _createSeries(admin, { title: "The Table" });
		await expect(
			_addSeriesToPlans(admin, { seriesId: s.id, planIds: [] }),
		).rejects.toThrow();
		const r = await _addSeriesToPlans(admin, {
			seriesId: s.id,
			planIds: ["w1", "w2", "w3"],
		});
		expect(r.added).toBe(3);
		await _setSeriesTopics(admin, {
			seriesId: s.id,
			topics: [
				{ planId: "w1", topic: "Pull up a chair" },
				{ planId: "w2", topic: "" },
			],
		});
		const d = await getSeries(admin, s.id);
		expect(d?.weeks.map((w) => [w.planId, w.topic])).toEqual([
			["w1", "Pull up a chair"],
			["w2", null],
			["w3", null],
		]);
		expect(d?.candidates.map((c) => c.planId)).not.toContain("w1");
		expect((await listSeries(admin))[0]).toEqual(
			expect.objectContaining({ title: "The Table", weeks: 3 }),
		);
		const plan = await db.servicePlan.findUniqueOrThrow({
			where: { id: "w2" },
		});
		expect(plan.seriesTitle).toBe("The Table");
		expect(
			await db.auditLog.count({ where: { action: "series.weeks_added" } }),
		).toBe(1);
	});

	it("renaming updates every week's copy of the title", async () => {
		const s = await _createSeries(admin, { title: "Tabel" });
		await _addSeriesToPlans(admin, { seriesId: s.id, planIds: ["w1", "w2"] });
		await _updateSeries(admin, { id: s.id, title: "The Table" });
		const rows = await db.servicePlan.findMany({
			where: { id: { in: ["w1", "w2"] } },
			select: { seriesTitle: true },
		});
		expect(rows.every((r) => r.seriesTitle === "The Table")).toBe(true);
	});

	it("one plan: pick a series and topic, or take it out", async () => {
		const s = await _createSeries(admin, { title: "Advent" });
		await _setPlanSeries(admin, {
			planId: "w1",
			seriesId: s.id,
			topic: "Hope",
		});
		expect(await getPlanSeries("w1")).toEqual({
			seriesId: s.id,
			seriesTitle: "Advent",
			topic: "Hope",
			imageKey: null,
		});
		await _setPlanSeries(admin, { planId: "w1", seriesId: null, topic: null });
		expect((await getPlanSeries("w1")).seriesTitle).toBeNull();
	});

	it("archived series leave the picker and can't get new weeks", async () => {
		const s = await _createSeries(admin, { title: "Old" });
		await _setSeriesActive(admin, { id: s.id, active: false });
		expect(await seriesChoices(admin)).toEqual([]);
		expect((await seriesChoices(admin, s.id)).map((c) => c.id)).toEqual([s.id]);
		await expect(
			_addSeriesToPlans(admin, { seriesId: s.id, planIds: ["w1"] }),
		).rejects.toThrow(ValidationError);
	});

	it("members can't touch the library", async () => {
		await expect(_createSeries(member, { title: "X" })).rejects.toThrow(
			ForbiddenError,
		);
		const s = await _createSeries(admin, { title: "Y" });
		await expect(
			_setPlanSeries(member, { planId: "w1", seriesId: s.id, topic: null }),
		).rejects.toThrow(ForbiddenError);
	});

	it("art: JPEG only, replaces and removes the stored picture", async () => {
		vi.stubEnv(
			"STORAGE_ENDPOINT",
			"https://x.storage.supabase.co/storage/v1/s3",
		);
		vi.stubEnv("STORAGE_ACCESS_KEY_ID", "k");
		vi.stubEnv("STORAGE_SECRET_ACCESS_KEY", "s");
		vi.stubEnv("STORAGE_PRIVATE_BUCKET", "people-photos");
		try {
			const s = await _createSeries(admin, { title: "Art" });
			const stored: string[] = [];
			const removed: string[] = [];
			const store = async (k: string) => {
				stored.push(k);
			};
			const remove = async (k: string) => {
				removed.push(k);
			};
			await expect(
				_setSeriesImage(
					admin,
					{ seriesId: s.id, bytes: new Uint8Array([1, 2, 3, 4]) },
					{ store, remove },
				),
			).rejects.toThrow(ValidationError);
			const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
			const a = await _setSeriesImage(
				admin,
				{ seriesId: s.id, bytes: jpeg },
				{ store, remove },
			);
			const b = await _setSeriesImage(
				admin,
				{ seriesId: s.id, bytes: jpeg },
				{ store, remove },
			);
			expect(removed).toEqual([a.key]);
			await _removeSeriesImage(admin, s.id, { remove });
			expect(removed).toEqual([a.key, b.key]);
			expect(
				(await db.sermonSeries.findUniqueOrThrow({ where: { id: s.id } }))
					.imageKey,
			).toBeNull();
		} finally {
			vi.unstubAllEnvs();
		}
	});
});

describe("matrix: previous / next plans", () => {
	it("shows plans around today with their series", async () => {
		await makePlan("past", -4);
		const s = await _createSeries(admin, { title: "The Table" });
		await _setPlanSeries(admin, { planId: "w1", seriesId: s.id, topic: "Hi" });
		const m = await getScheduleMatrix(admin, {
			typeId: null,
			month: "2026-12",
			planIds: [],
			count: { prev: 1, next: 3 },
		});
		const ids = m.plans.map((p) => p.id);
		// The seeded plan is upcoming too; only the order matters here.
		expect(ids).toHaveLength(4);
		expect(ids[0]).toBe("past");
		expect(ids.indexOf("w1")).toBeLessThan(ids.indexOf("w2"));
		expect(m.plans.find((p) => p.id === "w1")).toEqual(
			expect.objectContaining({ seriesTitle: "The Table", topic: "Hi" }),
		);
	});
});
