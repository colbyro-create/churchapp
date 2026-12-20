// Group events, RSVPs, attendance and reminders against a real database
// (docs/07 § 39). Group meetings are separate from the church calendar.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ConflictError, ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";

const sent: { to: string; subject: string }[] = [];
vi.mock("@/lib/email/send", () => ({
	emailEnabled: () => true,
	sendEmail: async (m: { to: string; subject: string }) => {
		sent.push(m);
		return true;
	},
}));

import { _addGroupMember, _createGroup } from "../actions";
import {
	_addMeetingsFromSchedule,
	_rsvpGroupEvent,
	_saveAttendance,
	_saveGroupEvent,
} from "../event-actions";
import { getGroupEvent, listGroupEvents } from "../event-queries";
import { runGroupReminders } from "../reminders";

const today = new Date("2026-12-10T12:00:00Z");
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
/** Mike: head of the Thompson household (Sarah + Ellie, a child). */
const mike: AppUser = { ...member, id: "u-mike", personId: "seed-person-mike" };
const pat: AppUser = { ...member, id: "u-pat", personId: "seed-person-pat" };

let groupId: string;

/** A group led by Pat with Mike and Ellie (a child) as members. */
beforeEach(async () => {
	sent.length = 0;
	process.env.NEXT_PUBLIC_SITE_URL = "https://my.example.test";
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2015-03-01T00:00:00Z") },
	});
	await db.person.update({
		where: { id: "seed-person-mike" },
		data: { email: "mike@test.local" },
	});
	for (const [id, email] of [
		["u-mike", "mike@test.local"],
		["u-pat", "pat@test.local"],
	]) {
		await db.user.create({
			data: { id, email, firstName: "T", lastName: "U", role: "member" },
		});
	}
	({ id: groupId } = await _createGroup(admin, {
		name: "Tuesday Small Group",
		joinMode: "request",
	}));
	await db.group.update({
		where: { id: groupId },
		data: {
			meetsEvery: "weekly",
			meetsDay: 2,
			meetsStart: "19:00",
			meetsEnd: "20:30",
		},
	});
	for (const [personId, role] of [
		["seed-person-pat", "leader"],
		["seed-person-mike", "member"],
		["seed-person-ellie", "member"],
	] as const) {
		await _addGroupMember(admin, { groupId, personId, role }, today);
	}
});
afterAll(disconnectTestDb);

const event = (over: Record<string, unknown> = {}) => ({
	groupId,
	name: "Christmas party",
	date: "2026-12-15",
	start: "18:00",
	end: "20:00",
	askRsvp: "on",
	...over,
});

describe("planning events", () => {
	it("the group's leader and admins plan events; members can't", async () => {
		const { id } = await _saveGroupEvent(pat, event());
		expect(
			await db.auditLog.count({
				where: { action: "group.event_created", entityId: groupId },
			}),
		).toBe(1);
		await _saveGroupEvent(admin, event({ id, name: "Party!" }));
		await expect(_saveGroupEvent(mike, event())).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(_saveGroupEvent(member, event())).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("adds meetings from the schedule, skipping ones already there", async () => {
		const first = await _addMeetingsFromSchedule(
			pat,
			{ groupId, count: 3 },
			today,
		);
		expect(first.added).toBe(3);
		const again = await _addMeetingsFromSchedule(
			pat,
			{ groupId, count: 4 },
			today,
		);
		expect(again.added).toBe(1);
		const rows = await db.groupEvent.findMany({
			where: { groupId },
			orderBy: { startsAt: "asc" },
		});
		expect(rows).toHaveLength(4);
		// Tuesday Dec 15, 7 PM church time (CST = UTC-6) = 01:00 UTC Wednesday.
		expect(rows[0].startsAt.toISOString()).toBe("2026-12-16T01:00:00.000Z");
	});

	it("only the group (and its families) sees its events", async () => {
		await _saveGroupEvent(pat, event());
		expect(await listGroupEvents(member, groupId, today)).toBeNull();
		const forMike = await listGroupEvents(mike, groupId, today);
		expect(forMike?.upcoming).toHaveLength(1);
		expect(forMike?.canLead).toBe(false);
		expect((await listGroupEvents(pat, groupId, today))?.canLead).toBe(true);
	});
});

describe("RSVPs", () => {
	it("members answer for themselves and their children, not others", async () => {
		const { id: eventId } = await _saveGroupEvent(
			pat,
			event({ allowGuests: "on" }),
		);
		await _rsvpGroupEvent(
			mike,
			{ eventId, personId: "seed-person-mike", response: "yes", guests: 2 },
			today,
		);
		await _rsvpGroupEvent(
			mike,
			{ eventId, personId: "seed-person-ellie", response: "maybe" },
			today,
		);
		await expect(
			_rsvpGroupEvent(
				mike,
				{ eventId, personId: "seed-person-pat", response: "no" },
				today,
			),
		).rejects.toBeInstanceOf(ForbiddenError);
		// Someone not in a Private group can't answer (Public / Link only
		// groups' events can be shared — docs/07 § 112).
		await db.group.update({
			where: { id: groupId },
			data: { visibility: "private" },
		});
		await expect(
			_rsvpGroupEvent(
				member,
				{ eventId, personId: "seed-person-member", response: "yes" },
				today,
			),
		).rejects.toBeInstanceOf(ConflictError);
		const mine = await db.groupEventRsvp.findUnique({
			where: { eventId_personId: { eventId, personId: "seed-person-mike" } },
		});
		expect(mine?.guests).toBe(2);
	});

	it("drops guests when not allowed; no answers after it starts", async () => {
		const { id: eventId } = await _saveGroupEvent(pat, event());
		await _rsvpGroupEvent(
			mike,
			{ eventId, personId: "seed-person-mike", response: "yes", guests: 3 },
			today,
		);
		const row = await db.groupEventRsvp.findUnique({
			where: { eventId_personId: { eventId, personId: "seed-person-mike" } },
		});
		expect(row?.guests).toBe(0);
		await expect(
			_rsvpGroupEvent(
				mike,
				{ eventId, personId: "seed-person-mike", response: "no" },
				new Date("2026-12-16T03:00:00Z"),
			),
		).rejects.toBeInstanceOf(ConflictError);
	});
});

describe("attendance", () => {
	it("only after it starts; a leader without minors access leaves children alone", async () => {
		const { id: eventId } = await _saveGroupEvent(pat, event());
		const input = {
			eventId,
			presentPersonIds: ["seed-person-mike", "seed-person-ellie"],
			visitorCount: 2,
		};
		await expect(_saveAttendance(pat, input, today)).rejects.toBeInstanceOf(
			ConflictError,
		);
		const later = new Date("2026-12-16T03:00:00Z");
		await expect(_saveAttendance(mike, input, later)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await _saveAttendance(pat, input, later);
		const rows = await db.groupEventAttendance.findMany({
			where: { eventId },
		});
		const by = Object.fromEntries(rows.map((r) => [r.personId, r.attended]));
		expect(by["seed-person-mike"]).toBe(true);
		expect(by["seed-person-pat"]).toBe(false);
		expect(by["seed-person-ellie"]).toBeUndefined();
		// The detail view doesn't show Pat the child either.
		const detail = await getGroupEvent(pat, eventId, later);
		expect(detail?.people.some((p) => p.personId === "seed-person-ellie")).toBe(
			false,
		);
		// Admins see and mark children.
		await _saveAttendance(admin, input, later);
		expect(
			(
				await db.groupEventAttendance.findUnique({
					where: {
						eventId_personId: { eventId, personId: "seed-person-ellie" },
					},
				})
			)?.attended,
		).toBe(true);
	});
});

describe("reminders", () => {
	it("emails members once, the right number of days before", async () => {
		await _saveGroupEvent(pat, event({ reminderDaysBefore: "3" }));
		// Dec 10 is 5 days before: nothing yet.
		await runGroupReminders(today);
		expect(sent).toHaveLength(0);
		const due = new Date("2026-12-12T15:00:00Z");
		await runGroupReminders(due);
		expect(sent.map((m) => m.to)).toContain("mike@test.local");
		const count = sent.length;
		await runGroupReminders(due);
		expect(sent).toHaveLength(count);
	});
});
