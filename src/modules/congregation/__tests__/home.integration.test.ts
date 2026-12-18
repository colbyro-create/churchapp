// Members app Home against a real database (docs/07 § 90): only admins set
// the Sunday card's photo / video, bad uploads are thrown away, every
// change is audited; the next service and "Your week" come out right.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import type { RegistrationRow } from "@/modules/registrations/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_removeHomeMedia,
	_saveHomeVideo,
	_setHomeFocus,
	_setHomePhoto,
	_startHomeVideoUpload,
	type HeroStorage,
} from "../home-actions";
import { getHomeHero, getMyWeek, getNextService } from "../home-queries";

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
const staff: AppUser = { ...admin, id: "seed-user-admin", role: "staff" };
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function fakeStorage(head?: { size: number; contentType: string } | null) {
	const removed: string[] = [];
	const put: string[] = [];
	const storage: HeroStorage = {
		put: (async (key: string) => {
			put.push(key);
		}) as HeroStorage["put"],
		sign: (async (key: string) =>
			`https://upload/${key}`) as HeroStorage["sign"],
		head: (async () => head ?? null) as unknown as HeroStorage["head"],
		remove: (async (key: string) => {
			removed.push(key);
		}) as HeroStorage["remove"],
		configured: () => true,
	};
	return { storage, removed, put };
}

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("Home photo / video", () => {
	it("only admins can change it", async () => {
		const { storage } = fakeStorage({ size: 10, contentType: "video/mp4" });
		for (const u of [staff, member]) {
			await expect(_setHomePhoto(u, JPEG, storage)).rejects.toBeInstanceOf(
				ForbiddenError,
			);
			await expect(
				_startHomeVideoUpload(u, { fileName: "a.mp4", size: 10 }, storage),
			).rejects.toBeInstanceOf(ForbiddenError);
			await expect(
				_removeHomeMedia(u, "photo", storage),
			).rejects.toBeInstanceOf(ForbiddenError);
		}
	});

	it("sets a photo, replaces the old one, audits, removes", async () => {
		const s = fakeStorage();
		const { key: first } = await _setHomePhoto(admin, JPEG, s.storage);
		const { key: second } = await _setHomePhoto(admin, JPEG, s.storage);
		expect(s.removed).toEqual([first]);
		expect((await getHomeHero())?.imageKey).toBe(second);
		await _removeHomeMedia(admin, "photo", s.storage);
		expect((await getHomeHero())?.imageKey).toBeNull();
		expect(s.removed).toContain(second);
		const audits = await db.auditLog.count({
			where: { action: "home.hero_changed" },
		});
		expect(audits).toBe(3);
	});

	it("saves the spot to keep in view; a new photo starts centred", async () => {
		const s = fakeStorage();
		await _setHomePhoto(admin, JPEG, s.storage);
		expect(await getHomeHero()).toMatchObject({ focusX: 50, focusY: 50 });
		await _setHomeFocus(admin, { x: 40, y: 12 });
		expect(await getHomeHero()).toMatchObject({ focusX: 40, focusY: 12 });
		await expect(_setHomeFocus(admin, { x: 101, y: 0 })).rejects.toBeTruthy();
		await expect(
			_setHomeFocus(member, { x: 10, y: 10 }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(_setHomeFocus(staff, { x: 10, y: 10 })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		expect(await getHomeHero()).toMatchObject({ focusX: 40, focusY: 12 });
		await _setHomePhoto(admin, JPEG, s.storage);
		expect(await getHomeHero()).toMatchObject({ focusX: 50, focusY: 50 });
	});

	it("refuses a file that isn't a JPEG", async () => {
		const s = fakeStorage();
		await expect(
			_setHomePhoto(admin, new Uint8Array([1, 2, 3, 4]), s.storage),
		).rejects.toBeInstanceOf(ValidationError);
		expect(s.put).toEqual([]);
	});

	it("video: sign, check, save", async () => {
		const s = fakeStorage({ size: 5000, contentType: "video/mp4" });
		const { key, uploadUrl } = await _startHomeVideoUpload(
			admin,
			{ fileName: "Pastor.MP4", size: 5000 },
			s.storage,
		);
		expect(key).toMatch(/^home\/video\/.+\.mp4$/);
		expect(uploadUrl).toContain(key);
		await _saveHomeVideo(admin, { key }, s.storage);
		expect((await getHomeHero())?.videoKey).toBe(key);
	});

	it("video: refuses wrong type / size and throws the upload away", async () => {
		await expect(
			_startHomeVideoUpload(
				admin,
				{ fileName: "a.avi", size: 10 },
				fakeStorage().storage,
			),
		).rejects.toBeInstanceOf(ValidationError);
		const key = "home/video/123e4567-e89b-12d3-a456-426614174000.mp4";
		const wrongType = fakeStorage({ size: 10, contentType: "text/html" });
		await expect(
			_saveHomeVideo(admin, { key }, wrongType.storage),
		).rejects.toBeInstanceOf(ValidationError);
		expect(wrongType.removed).toEqual([key]);
		const tooBig = fakeStorage({
			size: 31 * 1024 * 1024,
			contentType: "video/mp4",
		});
		await expect(
			_saveHomeVideo(admin, { key }, tooBig.storage),
		).rejects.toBeInstanceOf(ValidationError);
		// Keys this feature didn't make are never touched.
		const other = fakeStorage({ size: 10, contentType: "video/mp4" });
		await expect(
			_saveHomeVideo(admin, { key: "events/x.mp4" }, other.storage),
		).rejects.toBeInstanceOf(ValidationError);
		expect(other.removed).toEqual([]);
		expect((await getHomeHero())?.videoKey ?? null).toBeNull();
	});
});

describe("next service + your week", () => {
	it("finds the next plan and the member's serving + sign-ups", async () => {
		const ev = await db.event.findUniqueOrThrow({
			where: { id: "seed-event-sunday" },
		});
		const now = new Date(ev.startsAt.getTime() - 24 * 3600 * 1000);
		const next = await getNextService(now, "America/Chicago");
		expect(next?.startsAt.getTime()).toBe(ev.startsAt.getTime());

		// Still shown during the service, gone well after.
		expect(
			(
				await getNextService(
					new Date(ev.startsAt.getTime() + 30 * 60000),
					"America/Chicago",
				)
			).startsAt.getTime(),
		).toBe(ev.startsAt.getTime());

		const signup = {
			id: "r1",
			eventName: "Men's Breakfast",
			startsAt: new Date(now.getTime() + 2 * 3600 * 1000),
			allDay: false,
			mineCount: 2,
		} as unknown as RegistrationRow;
		const notMine = { ...signup, id: "r2", mineCount: 0 } as RegistrationRow;
		const week = await getMyWeek(
			member,
			[signup, notMine],
			"America/Chicago",
			now,
		);
		const serve = week.find((i) => i.kind === "serving");
		expect(serve?.acceptId).toBe("seed-assignment-vocalist");
		expect(serve?.detail).toBe("Can you serve?");
		expect(week.filter((i) => i.kind === "signup").map((i) => i.key)).toEqual([
			"signup-r1",
		]);
		expect(week[0].key).toBe("signup-r1");

		await db.servicePlanAssignment.update({
			where: { id: "seed-assignment-vocalist" },
			data: { status: "declined" },
		});
		const after = await getMyWeek(member, [], "America/Chicago", now);
		expect(after.some((i) => i.kind === "serving")).toBe(false);
	});

	it("with no plan: next Sunday, and the current series carries on", async () => {
		const ev = await db.event.findUniqueOrThrow({
			where: { id: "seed-event-sunday" },
		});
		// No series yet: date + countdown, no series.
		const after = new Date(ev.startsAt.getTime() + 3 * 3600 * 1000);
		const none = await getNextService(after, "America/Chicago");
		const gap = none.startsAt.getTime() - ev.startsAt.getTime();
		expect(Math.abs(gap - 7 * 86400000)).toBeLessThan(3 * 3600 * 1000);
		expect(
			none.startsAt.toLocaleDateString("en-US", {
				weekday: "long",
				timeZone: "America/Chicago",
			}),
		).toBe("Sunday");
		expect(none.seriesTitle).toBeNull();

		// A series only in the library: its name, no week number.
		const s = await db.sermonSeries.create({ data: { title: "Rooted" } });
		const lib = await getNextService(after, "America/Chicago");
		expect(lib.seriesTitle).toBe("Rooted");
		expect(lib.seriesWeek).toBeNull();

		// Last week's plan was in the series: this week is Week 2.
		await db.servicePlan.update({
			where: { id: "seed-plan-sunday" },
			data: { seriesId: s.id, seriesTitle: "Rooted" },
		});
		const carried = await getNextService(after, "America/Chicago");
		expect(carried.seriesTitle).toBe("Rooted");
		expect(carried.seriesWeek).toBe(2);
	});
});
