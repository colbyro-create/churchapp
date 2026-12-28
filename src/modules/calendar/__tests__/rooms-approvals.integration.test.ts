// Rooms and approvals against a real database (docs/07 § 30): bookings,
// clash warnings, "book anyway", pending/approve/turn down, and who can do it.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_createEvent,
	_decideEvent,
	_moveEvent,
	_setCalendarApproval,
	_updateEvent,
} from "../actions";
import { startOfDay } from "../grid";
import {
	countPendingApprovals,
	getEvent,
	listEventsInRange,
	listPendingApprovals,
} from "../queries";
import {
	_createResource,
	_setResourceActive,
	_updateResource,
} from "../rooms/actions";
import { RoomConflictError } from "../rooms/check";
import { listResources, listRoomBookings } from "../rooms/queries";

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
const staff: AppUser = { ...admin, role: "staff" };
const planner: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "planner",
	personId: "seed-person-planner",
};
const leaderManage: AppUser = {
	...base,
	id: "seed-user-member",
	role: "leader",
	personId: null,
	grants: { calendar: "manage" },
};
const leaderEdit: AppUser = { ...leaderManage, grants: { calendar: "edit" } };
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

const tz = "America/Chicago";
const form = {
	name: "Youth Night",
	calendarId: "seed-calendar-church",
	allDay: false,
	startDate: "2027-01-06",
	startTime: "19:00",
	endTime: "21:00",
};
const jan = [
	startOfDay("2027-01-01", tz),
	startOfDay("2027-02-01", tz),
] as const;

let hall: string;
let kids: string;

beforeEach(async () => {
	await resetTestDb();
	hall = (
		await _createResource(admin, { name: "Fellowship Hall", capacity: "120" })
	).id;
	kids = (await _createResource(admin, { name: "Kids Wing" })).id;
});
afterAll(disconnectTestDb);

describe("rooms & equipment", () => {
	it("managers add, rename and archive; others only read", async () => {
		await expect(
			_createResource(planner, { name: "Chapel" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_createResource(leaderEdit, { name: "Chapel" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_createResource(admin, { name: "fellowship hall" }),
		).rejects.toBeInstanceOf(ConflictError);
		const p = await _createResource(leaderManage, {
			name: "Projector",
			kind: "equipment",
		});
		await _updateResource(staff, {
			id: p.id,
			name: "Big projector",
			kind: "equipment",
		});
		await _setResourceActive(admin, { id: kids, isActive: false });
		const names = (await listResources(planner)).map((r) => r.name);
		expect(names).toEqual(["Fellowship Hall", "Big projector"]);
		await expect(listResources(member)).rejects.toBeInstanceOf(ForbiddenError);
		const actions = (
			await db.auditLog.findMany({ where: { entityType: "Resource" } })
		).map((a) => a.action);
		expect(actions).toEqual(
			expect.arrayContaining([
				"resource.created",
				"resource.updated",
				"resource.archived",
			]),
		);
	});

	it("archived rooms can't be booked", async () => {
		await _setResourceActive(admin, { id: kids, isActive: false });
		await expect(
			_createEvent(admin, { ...form, resourceIds: [kids] }),
		).rejects.toThrow(/isn't available/);
	});
});

describe("room clashes", () => {
	it("warns when a room is taken, books anyway when allowed", async () => {
		const first = await _createEvent(admin, { ...form, resourceIds: [hall] });
		const clash = {
			...form,
			name: "Choir",
			startTime: "20:00",
			endTime: "22:00",
			resourceIds: [hall, kids],
		};
		const err = await _createEvent(planner, clash).catch((e) => e);
		expect(err).toBeInstanceOf(RoomConflictError);
		expect(err.conflicts).toEqual([
			expect.objectContaining({
				eventId: first.id,
				eventName: "Youth Night",
				resourceName: "Fellowship Hall",
			}),
		]);
		// Different room or back-to-back: fine.
		await _createEvent(planner, {
			...clash,
			resourceIds: [kids],
			name: "Kids",
		}).catch(() => {
			throw new Error("should not clash");
		});
		await _createEvent(planner, {
			...form,
			name: "After",
			startTime: "21:00",
			endTime: "22:00",
			resourceIds: [hall],
		});
		const forced = await _createEvent(planner, {
			...clash,
			allowConflicts: true,
		});
		const audit = await db.auditLog.findFirst({
			where: { entityId: forced.id, action: "event.created" },
		});
		// Hall: Youth Night + After; Kids Wing: Kids.
		expect(audit?.metadata).toMatchObject({ roomConflictsOverridden: 3 });
		const bookings = await listRoomBookings(planner, hall, ...jan);
		expect(bookings.map((b) => b.name)).toEqual([
			"Youth Night",
			"Choir",
			"After",
		]);
	});

	it("checks every date of a repeating event, and ignores the event itself on edit", async () => {
		await _createEvent(admin, {
			...form,
			name: "Later",
			startDate: "2027-01-20",
			resourceIds: [hall],
		});
		const weekly = {
			...form,
			name: "Study",
			repeat: "weekly",
			ends: "count",
			count: "4",
			resourceIds: [hall],
		};
		const err = await _createEvent(admin, weekly).catch((e) => e);
		expect(err).toBeInstanceOf(RoomConflictError);
		expect(err.conflicts[0].eventName).toBe("Later");
		// Editing an event in place doesn't clash with itself.
		const lone = await _createEvent(admin, {
			...form,
			startDate: "2027-01-08",
			resourceIds: [hall],
		});
		await _updateEvent(admin, {
			...form,
			startDate: "2027-01-08",
			endTime: "21:30",
			id: lone.id,
			resourceIds: [hall],
		});
		const d = await getEvent(admin, lone.id);
		expect(d?.resources.map((r) => r.name)).toEqual(["Fellowship Hall"]);
	});

	it("dragging into a booked slot needs force", async () => {
		await _createEvent(admin, { ...form, resourceIds: [hall] });
		const other = await _createEvent(admin, {
			...form,
			name: "Moving",
			startDate: "2027-01-07",
			resourceIds: [hall],
		});
		await expect(
			_moveEvent(admin, { id: other.id, date: "2027-01-06", time: "19:30" }),
		).rejects.toBeInstanceOf(RoomConflictError);
		await _moveEvent(admin, {
			id: other.id,
			date: "2027-01-06",
			time: "19:30",
			force: true,
		});
		const moved = await db.event.findUniqueOrThrow({ where: { id: other.id } });
		expect(moved.startsAt.toISOString()).toBe("2027-01-07T01:30:00.000Z");
	});

	it("deleted and turned-down events free the room", async () => {
		await _setCalendarApproval(admin, {
			id: "seed-calendar-church",
			requiresApproval: true,
		});
		const ask = await _createEvent(leaderEdit, {
			...form,
			resourceIds: [hall],
		});
		await _decideEvent(admin, {
			id: ask.id,
			decision: "reject",
			note: "Hall is being painted",
		});
		await _createEvent(admin, { ...form, name: "Mine", resourceIds: [hall] });
	});
});

describe("approvals", () => {
	beforeEach(async () => {
		await _setCalendarApproval(admin, {
			id: "seed-calendar-church",
			requiresApproval: true,
		});
	});

	it("only admins choose which calendars need approval", async () => {
		await expect(
			_setCalendarApproval(staff, {
				id: "seed-calendar-church",
				requiresApproval: false,
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_setCalendarApproval(leaderManage, {
				id: "seed-calendar-church",
				requiresApproval: false,
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("events from people who can't approve start pending; approvers' don't", async () => {
		// The seed's sample service sits on "next Sunday", which can land in
		// this January window depending on today's date; move it away.
		await db.event.update({
			where: { id: "seed-event-sunday" },
			data: { startsAt: new Date("2031-01-05T16:00:00Z") },
		});
		const ask = await _createEvent(leaderEdit, form);
		const mine = await _createEvent(staff, { ...form, name: "Staff meeting" });
		expect((await getEvent(admin, ask.id))?.approvalStatus).toBe("pending");
		expect((await getEvent(admin, mine.id))?.approvalStatus).toBe("approved");
		// Pending shows on the calendar, but not on share images.
		const all = await listEventsInRange(admin, ...jan);
		expect(all.find((e) => e.id === ask.id)?.pending).toBe(true);
		const shared = await listEventsInRange(admin, ...jan, {
			approvedOnly: true,
		});
		expect(shared.map((e) => e.name)).toEqual(["Staff meeting"]);
		// Other calendars aren't affected.
		const plain = await _createEvent(leaderEdit, {
			...form,
			calendarId: "seed-calendar-services",
		});
		expect((await getEvent(admin, plain.id))?.approvalStatus).toBe("approved");
	});

	it("approving a repeating event approves every date, once", async () => {
		const ask = await _createEvent(planner, {
			...form,
			repeat: "weekly",
			ends: "count",
			count: "3",
		});
		const queue = await listPendingApprovals(leaderManage);
		expect(queue).toEqual([expect.objectContaining({ id: ask.id, count: 3 })]);
		expect(await countPendingApprovals(leaderEdit)).toBe(0);
		await expect(
			_decideEvent(leaderEdit, { id: ask.id, decision: "approve" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_decideEvent(planner, { id: ask.id, decision: "approve" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		expect(
			await _decideEvent(leaderManage, { id: ask.id, decision: "approve" }),
		).toEqual({ count: 3 });
		await expect(
			_decideEvent(admin, { id: ask.id, decision: "approve" }),
		).rejects.toBeInstanceOf(ConflictError);
		expect(await listPendingApprovals(admin)).toEqual([]);
		const rows = await db.event.findMany({ where: { name: form.name } });
		expect(
			rows.every(
				(r) =>
					r.approvalStatus === "approved" &&
					r.approvedByUserId === leaderManage.id,
			),
		).toBe(true);
		expect(
			await db.auditLog.count({ where: { action: "event.approved" } }),
		).toBe(1);
	});

	it("turning down hides it and keeps the reason; editing asks again", async () => {
		const ask = await _createEvent(leaderEdit, form);
		await _decideEvent(admin, {
			id: ask.id,
			decision: "reject",
			note: "Hall is booked",
		});
		expect(
			(await listEventsInRange(admin, ...jan)).map((e) => e.id),
		).not.toContain(ask.id);
		const d = await getEvent(leaderEdit, ask.id);
		expect(d).toMatchObject({
			approvalStatus: "rejected",
			approvalNote: "Hall is booked",
		});
		await _updateEvent(leaderEdit, { ...form, id: ask.id, startTime: "18:00" });
		expect(await getEvent(admin, ask.id)).toMatchObject({
			approvalStatus: "pending",
			approvalNote: null,
		});
	});

	it("a non-approver moving an approved event sends it back for approval", async () => {
		const ask = await _createEvent(leaderEdit, form);
		await _decideEvent(admin, { id: ask.id, decision: "approve" });
		await _moveEvent(leaderEdit, { id: ask.id, date: "2027-01-07" });
		expect((await getEvent(admin, ask.id))?.approvalStatus).toBe("pending");
		// An approver moving it keeps the status.
		await _decideEvent(admin, { id: ask.id, decision: "approve" });
		await _moveEvent(admin, { id: ask.id, date: "2027-01-08" });
		expect((await getEvent(admin, ask.id))?.approvalStatus).toBe("approved");
	});

	it("turning approval off releases anything waiting", async () => {
		const ask = await _createEvent(leaderEdit, form);
		await _setCalendarApproval(admin, {
			id: "seed-calendar-church",
			requiresApproval: false,
		});
		expect((await getEvent(admin, ask.id))?.approvalStatus).toBe("approved");
		const a = await db.auditLog.findFirst({
			where: { action: "calendar.approval_off" },
		});
		expect(a?.metadata).toMatchObject({ released: 1 });
	});

	it("members can't see the queue", async () => {
		await expect(listPendingApprovals(member)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		expect(await countPendingApprovals(member)).toBe(0);
	});
});
