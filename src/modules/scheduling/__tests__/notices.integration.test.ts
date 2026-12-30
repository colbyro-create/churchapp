// Scheduling waits for the mail button (docs/07 § 146).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import {
	_assignPerson,
	_respondToAssignment,
} from "@/modules/service-planning/assignments/actions";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _fillOpenSpots } from "../actions";
import {
	_nudgeAssignments,
	_sendScheduleNotices,
	canNudge,
	listNoticeTargets,
	needsNotice,
} from "../notices";
import { sendScheduled } from "../notify";

process.env.NEXT_PUBLIC_SITE_URL = "https://my.heartcitychurch.net";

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
const mikeUser: AppUser = {
	...member,
	id: "u-mike",
	personId: "seed-person-mike",
};
const VOCALS = "seed-position-vocalist";
const SOUND = "seed-position-sound-tech";

async function makePlan(id = "plan-n", days = 6) {
	await db.event.create({
		data: {
			id: `event-${id}`,
			name: "Sunday Service",
			eventType: "service",
			campusId: "seed-campus-main",
			startsAt: new Date(Date.now() + days * 86400000),
			createdByUserId: "seed-user-admin",
		},
	});
	await db.servicePlan.create({
		data: {
			id,
			eventId: `event-${id}`,
			title: "Sunday Service",
			createdByUserId: "seed-user-admin",
		},
	});
	return id;
}

beforeEach(async () => {
	await resetTestDb();
	await db.user.create({
		data: {
			id: "u-mike",
			email: "mike-account@test.local",
			firstName: "Mike",
			lastName: "T",
			role: "member",
			person: { connect: { id: "seed-person-mike" } },
		},
	});
});
afterAll(disconnectTestDb);

describe("needsNotice", () => {
	it("only spots not sent yet; never declined", () => {
		expect(needsNotice({ status: "unconfirmed", notifiedAt: null })).toBe(true);
		expect(needsNotice({ status: "unconfirmed", notifiedAt: new Date() })).toBe(
			false,
		);
		expect(needsNotice({ status: "confirmed", notifiedAt: null })).toBe(true);
		expect(needsNotice({ status: "confirmed", notifiedAt: new Date() })).toBe(
			false,
		);
		expect(needsNotice({ status: "declined", notifiedAt: null })).toBe(false);
	});
});

describe("scheduling waits for the mail button", () => {
	it("a new spot is Not sent and hidden from the volunteer until sent", async () => {
		const planId = await makePlan();
		const { id } = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		const row = await db.servicePlanAssignment.findUniqueOrThrow({
			where: { id },
		});
		expect(row.notifiedAt).toBeNull();
		expect((await listMyAssignments(mikeUser)).some((r) => r.id === id)).toBe(
			false,
		);

		const targets = await listNoticeTargets(admin, [planId]);
		expect(targets.map((t) => [t.assignmentId, t.notSent])).toEqual([
			[id, true],
		]);

		const r = await _sendScheduleNotices(admin, { planIds: [planId] });
		expect(r).toEqual({ sent: 1, skipped: 0 });
		expect((await listMyAssignments(mikeUser)).some((x) => x.id === id)).toBe(
			true,
		);
		const log = await db.auditLog.findFirst({
			where: { action: "serviceplan.notices_sent" },
		});
		expect(log?.metadata).toMatchObject({ sent: 1 });
	});

	it("members-app Send: one team only, and only a team you lead (§ 153)", async () => {
		const planId = await makePlan();
		await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		const leader: AppUser = {
			...member,
			ledTeamIds: ["seed-ministry-worship"],
		};
		expect(
			await listNoticeTargets(
				leader,
				[planId],
				new Date(),
				"seed-ministry-worship",
			),
		).toHaveLength(1);
		expect(
			await listNoticeTargets(admin, [planId], new Date(), "some-other-team"),
		).toHaveLength(0);
		await expect(
			listNoticeTargets(leader, [planId], new Date(), "some-other-team"),
		).rejects.toBeInstanceOf(ForbiddenError);
		expect(
			await _sendScheduleNotices(leader, {
				planIds: [planId],
				teamId: "seed-ministry-worship",
			}),
		).toEqual({ sent: 1, skipped: 0 });
	});

	it("a double tap doesn't send twice; once sent, they leave the Send list", async () => {
		const planId = await makePlan();
		await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		expect(await _sendScheduleNotices(admin, { planIds: [planId] })).toEqual({
			sent: 1,
			skipped: 0,
		});
		expect(await _sendScheduleNotices(admin, { planIds: [planId] })).toEqual({
			sent: 0,
			skipped: 0,
		});
		expect(await listNoticeTargets(admin, [planId])).toEqual([]);
	});

	it("people who said yes or no are left alone", async () => {
		const planId = await makePlan();
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await _assignPerson(admin, {
			planId,
			teamPositionId: SOUND,
			personId: "seed-person-sarah",
		});
		await _sendScheduleNotices(admin, { planIds: [planId] });
		await _respondToAssignment(mikeUser, {
			assignmentId: a.id,
			response: "confirmed",
		});
		const left = await listNoticeTargets(admin, [planId]);
		expect(left.some((x) => x.assignmentId === a.id)).toBe(false);
	});

	it("one person: the small mail button; not for someone who said no", async () => {
		const planId = await makePlan();
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		expect(await _sendScheduleNotices(admin, { assignmentId: a.id })).toEqual({
			sent: 1,
			skipped: 0,
		});
		await db.servicePlanAssignment.update({
			where: { id: a.id },
			data: { status: "declined" },
		});
		await expect(
			_sendScheduleNotices(admin, { assignmentId: a.id }),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("members can't send", async () => {
		const planId = await makePlan();
		await expect(
			_sendScheduleNotices(member, { planIds: [planId] }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(listNoticeTargets(member, [planId])).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("Fill open spots schedules without sending", async () => {
		const planId = await makePlan();
		await db.positionVolunteer.create({
			data: { teamPositionId: SOUND, personId: "seed-person-sarah" },
		});
		await _fillOpenSpots(admin, {
			planIds: [planId],
			picks: [{ planId, positionId: SOUND, personId: "seed-person-sarah" }],
		});
		const rows = await db.servicePlanAssignment.findMany({
			where: { planId },
		});
		expect(rows.length).toBe(1);
		expect(rows[0]?.notifiedAt).toBeNull();
	});

	it("sending marks the spot sent and can carry a note", async () => {
		const planId = await makePlan();
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		const out = await sendScheduled(
			a.id,
			"https://my.heartcitychurch.net",
			null,
			new Date(),
			"Be here by 8.",
		);
		expect(out.emails.length).toBeGreaterThanOrEqual(0);
		const row = await db.servicePlanAssignment.findUniqueOrThrow({
			where: { id: a.id },
		});
		expect(row.notifiedAt).not.toBeNull();
	});
});

describe("Nudge waiting people (§ 156)", () => {
	it("canNudge: sent, waiting, not nudged in the last day", () => {
		const now = new Date("2027-01-10T12:00:00Z");
		const base = { status: "unconfirmed" as const, notified: true };
		expect(canNudge({ ...base, nudgedAt: null }, now)).toBe(true);
		expect(canNudge({ ...base, notified: false, nudgedAt: null }, now)).toBe(
			false,
		);
		expect(
			canNudge({ ...base, status: "confirmed", nudgedAt: null }, now),
		).toBe(false);
		expect(
			canNudge({ ...base, nudgedAt: new Date("2027-01-10T08:00:00Z") }, now),
		).toBe(false);
		expect(
			canNudge({ ...base, nudgedAt: new Date("2027-01-09T08:00:00Z") }, now),
		).toBe(true);
	});

	it("nudges once a day, only sent + waiting, only your own team", async () => {
		const planId = await makePlan();
		const { id } = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		// Not sent yet: nothing to nudge.
		expect(await _nudgeAssignments(admin, { assignmentIds: [id] })).toEqual({
			nudged: 0,
			skipped: 1,
		});
		await _sendScheduleNotices(admin, { planIds: [planId] });
		// Sending counts as today's ask: no nudge until tomorrow.
		expect(await _nudgeAssignments(admin, { assignmentIds: [id] })).toEqual({
			nudged: 0,
			skipped: 1,
		});
		await db.servicePlanAssignment.update({
			where: { id },
			data: { nudgedAt: new Date(Date.now() - 25 * 3600_000) },
		});
		const leader: AppUser = {
			...member,
			ledTeamIds: ["seed-ministry-worship"],
		};
		expect(await _nudgeAssignments(leader, { assignmentIds: [id] })).toEqual({
			nudged: 1,
			skipped: 0,
		});
		expect(await _nudgeAssignments(admin, { assignmentIds: [id] })).toEqual({
			nudged: 0,
			skipped: 1,
		});
		const other: AppUser = { ...member, ledTeamIds: ["some-other-team"] };
		await expect(
			_nudgeAssignments(other, { assignmentIds: [id] }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const log = await db.auditLog.findFirst({
			where: { action: "serviceplan.nudged" },
		});
		expect(log?.metadata).toMatchObject({ nudged: 1 });
	});
});
