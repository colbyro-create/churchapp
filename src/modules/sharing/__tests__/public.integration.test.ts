// What the public sees (docs/07 § 32), against a real database: only
// approved, not-hidden events on public, active calendars; who can make a
// calendar public; "hide from public" saved from the event form.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import {
	_createEvent,
	_setCalendarActive,
	_setCalendarPublic,
	_updateEvent,
} from "@/modules/calendar/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	getEventPreview,
	getPublicEvent,
	listPublicCalendars,
	listPublicEvents,
	whyNotPublic,
} from "../public";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const staff: AppUser = { ...admin, role: "staff" };
const leaderManage: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { calendar: "manage" },
};
const leaderEdit: AppUser = { ...leaderManage, grants: { calendar: "edit" } };
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

const CHURCH = "seed-calendar-church";
const jan = [
	new Date("2027-01-01T00:00:00Z"),
	new Date("2027-02-01T00:00:00Z"),
] as const;

async function make(over: Record<string, unknown> = {}, user = admin) {
	return (
		await _createEvent(user, {
			name: "Family Picnic",
			calendarId: CHURCH,
			allDay: false,
			startDate: "2027-01-09",
			startTime: "11:00",
			endTime: "14:00",
			...over,
		})
	).id;
}

beforeEach(async () => {
	await resetTestDb();
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("making a calendar public", () => {
	it("only admins and staff can, and it's audited", async () => {
		for (const u of [leaderManage, leaderEdit, member]) {
			await expect(
				_setCalendarPublic(u, { id: CHURCH, isPublic: true }),
			).rejects.toBeInstanceOf(ForbiddenError);
		}
		await _setCalendarPublic(staff, { id: CHURCH, isPublic: true });
		expect((await listPublicCalendars()).map((c) => c.id)).toEqual([CHURCH]);
		const log = await db.auditLog.findFirst({
			where: { action: "calendar.made_public", entityId: CHURCH },
		});
		expect(log).not.toBeNull();
		await _setCalendarPublic(admin, { id: CHURCH, isPublic: false });
		expect(await listPublicCalendars()).toEqual([]);
	});
});

describe("what goes public", () => {
	it("events on a private calendar start Private; making it public can bring them along", async () => {
		const id = await make();
		expect(await getPublicEvent(id)).toBeNull();
		expect(await whyNotPublic(id)).toMatch(/Private/);
		// Just the calendar: new events start Public, this one stays Private.
		await _setCalendarPublic(admin, { id: CHURCH, isPublic: true });
		expect(await getPublicEvent(id)).toBeNull();
		await _setCalendarPublic(admin, {
			id: CHURCH,
			isPublic: true,
			alsoUpcoming: true,
		});
		const e = await getPublicEvent(id);
		expect(e?.name).toBe("Family Picnic");
		expect(await whyNotPublic(id)).toBeNull();
		// Only event basics (and the picture's storage key) — nothing about people.
		expect(Object.keys(e ?? {}).sort()).toEqual(
			[
				"allDay",
				"calendarName",
				"color",
				"description",
				"endsAt",
				"featured",
				"id",
				"imageKey",
				"location",
				"name",
				"registrationId",
				"seriesId",
				"startsAt",
				"updatedAt",
			].sort(),
		);
	});

	it("hidden, pending, deleted and archived-calendar events stay private", async () => {
		await _setCalendarPublic(admin, { id: CHURCH, isPublic: true });
		const shown = await make({ name: "Shown" });
		const hidden = await make({ name: "Team meeting", hideFromPublic: true });
		await db.calendar.update({
			where: { id: CHURCH },
			data: { requiresApproval: true },
		});
		const pending = await make({ name: "Asked for" }, leaderEdit);
		const gone = await make({ name: "Deleted" });
		await db.event.update({
			where: { id: gone },
			data: { deletedAt: new Date() },
		});
		const names = (await listPublicEvents(...jan)).map((e) => e.name);
		expect(names).toContain("Shown");
		expect(names).not.toContain("Team meeting");
		expect(names).not.toContain("Asked for");
		expect(names).not.toContain("Deleted");
		expect(await whyNotPublic(hidden)).toMatch(/Private/);
		expect(await whyNotPublic(pending)).toMatch(/approved/);

		await _setCalendarActive(admin, { id: CHURCH, isActive: false });
		expect(await getPublicEvent(shown)).toBeNull();
	});

	it("Link only opens by link but isn't listed", async () => {
		await _setCalendarPublic(admin, { id: CHURCH, isPublic: true });
		const id = await make({ name: "Leaders retreat", visibility: "link" });
		expect((await getPublicEvent(id))?.name).toBe("Leaders retreat");
		expect(await whyNotPublic(id)).toBeNull();
		const names = (
			await listPublicEvents(
				new Date("2027-01-01T00:00:00Z"),
				new Date("2027-02-01T00:00:00Z"),
			)
		).map((e) => e.name);
		expect(names).not.toContain("Leaders retreat");
		const preview = await getEventPreview(id);
		expect(preview?.visibility).toBe("link");
	});

	it("only admins and staff make events Public on a private calendar", async () => {
		await expect(
			make({ name: "Try public", visibility: "public" }, leaderManage),
		).rejects.toThrow(/Public/);
		const link = await make(
			{ name: "By link", visibility: "link" },
			leaderManage,
		);
		expect(await getPublicEvent(link)).not.toBeNull();
		const pub = await make(
			{ name: "Staff public", visibility: "public" },
			staff,
		);
		expect(await getPublicEvent(pub)).not.toBeNull();
		// An event that's already Public stays editable by the leader.
		await _updateEvent(leaderManage, {
			id: pub,
			name: "Staff public (moved)",
			calendarId: CHURCH,
			allDay: false,
			startDate: "2027-01-09",
			startTime: "12:00",
			endTime: "14:00",
		});
		expect((await getPublicEvent(pub))?.name).toBe("Staff public (moved)");
	});

	it("choosing Public on the event form makes it public", async () => {
		await _setCalendarPublic(admin, { id: CHURCH, isPublic: true });
		const id = await make({ hideFromPublic: true });
		expect(await getPublicEvent(id)).toBeNull();
		await _updateEvent(admin, {
			id,
			name: "Family Picnic",
			calendarId: CHURCH,
			allDay: false,
			startDate: "2027-01-09",
			startTime: "11:00",
			endTime: "14:00",
			visibility: "public",
		});
		expect(await getPublicEvent(id)).not.toBeNull();
	});

	it("one calendar's feed has only its events; old services follow Services", async () => {
		await _setCalendarPublic(admin, { id: CHURCH, isPublic: true });
		await make({ name: "Church thing" });
		const all = await listPublicEvents(
			new Date("2026-12-01T00:00:00Z"),
			new Date("2027-02-01T00:00:00Z"),
		);
		// The seeded Sunday service has no calendar → Services, still private.
		expect(all.some((e) => e.id === "seed-event-sunday")).toBe(false);
		await _setCalendarPublic(admin, {
			id: "seed-calendar-services",
			isPublic: true,
			alsoUpcoming: true,
		});
		const services = await listPublicEvents(
			new Date("2026-12-01T00:00:00Z"),
			new Date("2027-02-01T00:00:00Z"),
			{ calendarId: "seed-calendar-services" },
		);
		expect(services.map((e) => e.id)).toContain("seed-event-sunday");
		expect(services.some((e) => e.name === "Church thing")).toBe(false);
	});
});
