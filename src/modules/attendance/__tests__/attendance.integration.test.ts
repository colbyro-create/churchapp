// Attendance against a real database (docs/07 § 68).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import {
	_newPlan,
	_setPlanCheckins,
} from "@/modules/service-planning/plans-actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { todaySession } from "../checkin";
import {
	_addCategory,
	_createCheckinEvent,
	_deleteSession,
	_moveCategory,
	_saveHeadcounts,
	_setCounterTeams,
	_updateCategory,
} from "../core";
import {
	attendanceData,
	canCountAnything,
	getCheckinEvent,
	getCountScreen,
	listCheckinEvents,
	myHeadcountEvents,
	planAttendance,
	planCheckins,
} from "../queries";
import { parseReportParams } from "../report";

const base = {
	clerkId: null,
	firstName: "Pat",
	lastName: "U",
	email: "x@example.test",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const leader: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: {},
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

const SUNDAY = "checkin-sunday";
const counts = (o: Record<string, number | string>) =>
	Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));

async function makeUsher(personId: string) {
	const pos = await db.teamPosition.create({
		data: {
			name: "Usher",
			slug: `usher-${personId}`,
			defaultMinistryId: "seed-ministry-ushers",
		},
	});
	await db.positionVolunteer.create({
		data: { teamPositionId: pos.id, personId },
	});
}

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("seeded setup", () => {
	it("Sunday Morning follows Sunday Service plans; ushers count", async () => {
		const e = await getCheckinEvent(admin, SUNDAY);
		expect(e.serviceTypeId).toBe("service-type-sunday");
		expect(e.categories.map((c) => c.name)).toEqual([
			"Sanctuary",
			"Kids",
			"Preschool",
			"Nursery",
			"Kids Workers",
		]);
		expect(e.counterTeams.map((t) => t.name)).toEqual(["Ushers"]);
		const list = await listCheckinEvents(admin);
		expect(list.map((x) => x.name)).toEqual([
			"Sunday Morning",
			"Heart City Youth",
		]);
	});
});

describe("who can count and see", () => {
	it("a member not on Ushers can't count; on Ushers they can", async () => {
		expect(await canCountAnything(member)).toBe(false);
		await expect(
			_saveHeadcounts(member, {
				eventId: SUNDAY,
				key: "p_seed-plan-sunday",
				counts: counts({ "att-sanctuary": 50 }),
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await makeUsher("seed-person-member");
		expect(await canCountAnything(member)).toBe(true);
		const mine = await myHeadcountEvents(member);
		expect(mine.map((e) => e.id)).toEqual([SUNDAY]);
		await _saveHeadcounts(member, {
			eventId: SUNDAY,
			key: "p_seed-plan-sunday",
			counts: counts({ "att-sanctuary": 50 }),
		});
		// …but ushers can't count Heart City Youth or open the reports.
		await expect(
			_saveHeadcounts(member, {
				eventId: "checkin-youth",
				key: "d_2026-12-02_1900",
				counts: counts({ "att-youth": 9 }),
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			attendanceData(member, parseReportParams({}, "2026-12-12")),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
	it("team leaders of Ushers count too", async () => {
		await db.teamLeader.create({
			data: {
				ministryId: "seed-ministry-ushers",
				personId: "seed-person-member",
			},
		});
		expect(await canCountAnything(member)).toBe(true);
	});
	it("leaders need a Check-ins grant", async () => {
		await expect(listCheckinEvents(leader)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		const viewer = { ...leader, grants: { checkins: "view" as const } };
		expect((await listCheckinEvents(viewer)).length).toBe(2);
		await expect(
			_addCategory(viewer, {
				eventId: SUNDAY,
				name: "Overflow",
				ageGroup: "adults",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		const editor = { ...leader, grants: { checkins: "edit" as const } };
		expect(await canCountAnything(editor)).toBe(true);
		await _saveHeadcounts(editor, {
			eventId: "checkin-youth",
			key: "d_2026-12-02_1900",
			counts: counts({ "att-youth": 9 }),
		});
	});
});

describe("counting", () => {
	it("a plan becomes one session; saving again updates it", async () => {
		const first = await _saveHeadcounts(admin, {
			eventId: SUNDAY,
			key: "p_seed-plan-sunday",
			counts: counts({
				"att-sanctuary": 80,
				"att-kids": 12,
				"att-nursery": "",
			}),
			note: "Rainy",
		});
		expect(first.total).toBe(92);
		const again = await _saveHeadcounts(admin, {
			eventId: SUNDAY,
			key: "p_seed-plan-sunday",
			counts: counts({ "att-sanctuary": 85, "att-kids": "" }),
		});
		expect(again.sessionId).toBe(first.sessionId);
		const s = await db.checkinSession.findUniqueOrThrow({
			where: { id: first.sessionId },
			include: { headcounts: true },
		});
		expect(s.servicePlanId).toBe("seed-plan-sunday");
		expect(s.note).toBe("Rainy");
		expect(
			s.headcounts.map((h) => [h.categoryId, h.total, h.updatedByUserId]),
		).toEqual([["att-sanctuary", 85, "seed-user-admin"]]);
		const screen = await getCountScreen(admin, SUNDAY, "p_seed-plan-sunday");
		expect(screen.sessionId).toBe(first.sessionId);
		expect(screen.categories.find((c) => c.id === "att-sanctuary")?.total).toBe(
			85,
		);
		expect(await planAttendance(admin, "seed-plan-sunday")).toEqual([
			{ eventId: SUNDAY, key: `s_${first.sessionId}`, total: 85 },
		]);
		expect(await planAttendance(member, "seed-plan-sunday")).toEqual([]);
	});
	it("checks the numbers and the date", async () => {
		await expect(
			_saveHeadcounts(admin, {
				eventId: SUNDAY,
				key: "p_seed-plan-sunday",
				counts: counts({ "att-sanctuary": "lots" }),
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_saveHeadcounts(admin, {
				eventId: SUNDAY,
				key: "d_2099-01-01_1000",
				counts: counts({ "att-sanctuary": 1 }),
			}),
		).rejects.toBeInstanceOf(ValidationError);
		// A plan of another type isn't this event's.
		await expect(
			_saveHeadcounts(admin, {
				eventId: "checkin-youth",
				key: "p_seed-plan-sunday",
				counts: {},
			}),
		).rejects.toThrow();
		// Groups from another event are ignored.
		const r = await _saveHeadcounts(admin, {
			eventId: SUNDAY,
			key: "d_2026-11-29_1000",
			counts: counts({ "att-sanctuary": 70, "att-youth": 40 }),
		});
		expect(r.total).toBe(70);
	});
	it("removing a date's numbers is audited", async () => {
		const r = await _saveHeadcounts(admin, {
			eventId: SUNDAY,
			key: "d_2026-11-29_1000",
			counts: counts({ "att-sanctuary": 70 }),
		});
		await expect(
			_deleteSession(member, { id: r.sessionId }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _deleteSession(admin, { id: r.sessionId });
		expect(await db.checkinSession.count()).toBe(0);
		expect(
			await db.auditLog.count({
				where: { action: "attendance.session_deleted" },
			}),
		).toBe(1);
	});
});

describe("reports", () => {
	it("weekly totals by age, and by group for one event", async () => {
		await _saveHeadcounts(admin, {
			eventId: SUNDAY,
			key: "d_2026-11-01_1000",
			counts: counts({
				"att-sanctuary": 80,
				"att-kids": 15,
				"att-kids-workers": 5,
			}),
		});
		await _saveHeadcounts(admin, {
			eventId: SUNDAY,
			key: "d_2026-11-08_1000",
			counts: counts({ "att-sanctuary": 90, "att-nursery": 4 }),
		});
		await _saveHeadcounts(admin, {
			eventId: "checkin-youth",
			key: "d_2026-11-04_1900",
			counts: counts({ "att-youth": 20, "att-youth-leaders": 3 }),
		});
		const all = await attendanceData(
			admin,
			parseReportParams(
				{
					range: "custom",
					from: "2026-11-01",
					to: "2026-11-14",
					group: "week",
				},
				"2026-12-12",
			),
		);
		expect(all.series.map((s) => s.key)).toEqual([
			"adults",
			"youth",
			"kids",
			"volunteers",
		]);
		expect(all.report.rows[0]).toMatchObject({
			sessions: 2,
			total: 123,
			values: { adults: 80, youth: 20, kids: 15, volunteers: 8 },
		});
		expect(all.report.rows[1]).toMatchObject({ total: 94 });
		expect(all.report.weeklyAverage).toBe(108.5);
		expect(all.sessionRows).toHaveLength(3);
		const one = await attendanceData(
			admin,
			parseReportParams(
				{
					range: "custom",
					from: "2026-11-01",
					to: "2026-11-14",
					events: SUNDAY,
				},
				"2026-12-12",
			),
		);
		expect(one.params.mode).toBe("group");
		expect(one.series.map((s) => s.label)).toEqual([
			"Sanctuary",
			"Kids",
			"Preschool",
			"Nursery",
			"Kids Workers",
		]);
		expect(one.report.rows[0].values["att-sanctuary"]).toBe(80);
		expect(one.report.grandTotal).toBe(194);
		expect(one.groupChoices.map((g) => g.id)).toContain("att-kids");
		// Only kids + nursery: totals shrink, other groups drop out.
		const kids = await attendanceData(
			admin,
			parseReportParams(
				{
					range: "custom",
					from: "2026-11-01",
					to: "2026-11-14",
					events: SUNDAY,
					groups: "att-kids,att-nursery",
				},
				"2026-12-12",
			),
		);
		expect(kids.series.map((s) => s.label)).toEqual(["Kids", "Nursery"]);
		expect(kids.report.grandTotal).toBe(19);
		// Every group cleared: nothing counted.
		const none = await attendanceData(
			admin,
			parseReportParams(
				{
					range: "custom",
					from: "2026-11-01",
					to: "2026-11-14",
					groups: "none",
				},
				"2026-12-12",
			),
		);
		expect(none.report.grandTotal).toBe(0);
	});
});

describe("settings", () => {
	it("groups: add (next color), rename, stop counting, reorder", async () => {
		await _addCategory(admin, {
			eventId: SUNDAY,
			name: "Overflow",
			ageGroup: "adults",
		});
		await expect(
			_addCategory(admin, {
				eventId: SUNDAY,
				name: "overflow",
				ageGroup: "adults",
			}),
		).rejects.toBeInstanceOf(ValidationError);
		const added = await db.attendanceCategory.findFirstOrThrow({
			where: { name: "Overflow" },
		});
		expect(added.color).toBe(6);
		await _updateCategory(admin, {
			id: "att-kids",
			name: "Kids Church",
			ageGroup: "kids",
			color: 7,
			isActive: false,
		});
		await _moveCategory(admin, { id: added.id, dir: "up" });
		const e = await getCheckinEvent(admin, SUNDAY);
		expect(e.categories.filter((c) => c.isActive).map((c) => c.name)).toEqual([
			"Sanctuary",
			"Preschool",
			"Nursery",
			"Overflow",
			"Kids Workers",
		]);
		expect(e.categories.find((c) => c.id === "att-kids")).toMatchObject({
			name: "Kids Church",
			isActive: false,
			color: 7,
		});
	});
	it("counting teams and new events", async () => {
		await _setCounterTeams(admin, {
			eventId: "checkin-youth",
			ministryIds: ["seed-ministry-ushers", "nope"],
		});
		expect(
			(await getCheckinEvent(admin, "checkin-youth")).counterTeams.map(
				(t) => t.name,
			),
		).toEqual(["Ushers"]);
		const { id } = await _createCheckinEvent(admin, {
			name: "Kids Conference",
			description: "",
			link: "none",
			defaultTime: "09:00",
		});
		const e = await getCheckinEvent(admin, id);
		expect(e.categories.map((c) => c.name)).toEqual(["Everyone"]);
		await expect(
			_createCheckinEvent(admin, {
				name: "X",
				description: "",
				link: "service",
				defaultTime: "",
			}),
		).rejects.toThrow();
		await expect(
			_createCheckinEvent(leader, {
				name: "X",
				description: "",
				link: "none",
				defaultTime: "",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("only services set up for check-ins (docs/07 § 71)", () => {
	const PLAN = "plan-checkins-switch";
	async function makePlan(hours: number) {
		await db.event.create({
			data: {
				id: `event-${PLAN}`,
				name: "Sunday Service",
				eventType: "service",
				campusId: "seed-campus-main",
				startsAt: new Date(Date.now() + hours * 3_600_000),
				createdByUserId: "seed-user-admin",
			},
		});
		await db.servicePlan.create({
			data: {
				id: PLAN,
				eventId: `event-${PLAN}`,
				title: "Sunday Service",
				serviceTypeId: "service-type-sunday",
				createdByUserId: "seed-user-admin",
			},
		});
	}
	const myKeys = async (u: AppUser) =>
		(await myHeadcountEvents(u)).flatMap((e) => e.sessions.map((s) => s.key));

	it("ushers only see events that follow plans, and can't count a date typed by hand", async () => {
		await makeUsher("seed-person-member");
		// Give ushers Heart City Youth too (dates by hand only).
		await _setCounterTeams(admin, {
			eventId: "checkin-youth",
			ministryIds: ["seed-ministry-ushers"],
		});
		expect((await myHeadcountEvents(member)).map((e) => e.id)).toEqual([
			SUNDAY,
		]);
		await expect(
			_saveHeadcounts(member, {
				eventId: SUNDAY,
				key: "d_2026-11-29_1000",
				counts: counts({ "att-sanctuary": 70 }),
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			getCountScreen(member, SUNDAY, "d_2026-11-29_1000"),
		).rejects.toBeInstanceOf(ForbiddenError);
		// Staff still can.
		await _saveHeadcounts(admin, {
			eventId: SUNDAY,
			key: "d_2026-11-29_1000",
			counts: counts({ "att-sanctuary": 70 }),
		});
	});

	it("a plan with check-ins turned off can't be counted and drops out", async () => {
		await makeUsher("seed-person-member");
		await makePlan(2);
		expect(await myKeys(member)).toContain(`p_${PLAN}`);
		expect((await planCheckins(admin, PLAN))?.on).toBe(true);

		await expect(
			_setPlanCheckins(member, { planId: PLAN, on: false }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _setPlanCheckins(admin, { planId: PLAN, on: false });
		expect((await planCheckins(admin, PLAN))?.on).toBe(false);
		expect(await myKeys(member)).not.toContain(`p_${PLAN}`);
		expect(await planAttendance(admin, PLAN)).toEqual([]);
		await expect(
			_saveHeadcounts(admin, {
				eventId: SUNDAY,
				key: `p_${PLAN}`,
				counts: counts({ "att-sanctuary": 40 }),
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			getCountScreen(member, SUNDAY, `p_${PLAN}`),
		).rejects.toBeInstanceOf(NotFoundError);
		const today = await todaySession(SUNDAY);
		expect(today.key).not.toBe(`p_${PLAN}`);

		await _setPlanCheckins(admin, { planId: PLAN, on: true });
		expect(await myKeys(member)).toContain(`p_${PLAN}`);

		// Turning off cancels unconfirmed pre-checks.
		const session = await db.checkinSession.create({
			data: {
				checkinEventId: SUNDAY,
				servicePlanId: PLAN,
				startsAt: new Date(Date.now() + 2 * 3_600_000),
			},
		});
		await db.checkin.create({
			data: {
				sessionId: session.id,
				personId: "seed-person-member",
				securityCode: "ABCD",
				pending: true,
			},
		});
		await _setPlanCheckins(admin, { planId: PLAN, on: false });
		expect(await db.checkin.count({ where: { sessionId: session.id } })).toBe(
			0,
		);
		expect(await myKeys(member)).not.toContain(`p_${PLAN}`);
	});

	it("numbers already counted stay when check-ins are turned off later", async () => {
		await makePlan(2);
		const r = await _saveHeadcounts(admin, {
			eventId: SUNDAY,
			key: `p_${PLAN}`,
			counts: counts({ "att-sanctuary": 40 }),
		});
		await _setPlanCheckins(admin, { planId: PLAN, on: false });
		expect(await planAttendance(admin, PLAN)).toEqual([
			{ eventId: SUNDAY, key: `s_${r.sessionId}`, total: 40 },
		]);
	});

	it("new plans have check-ins on unless unticked", async () => {
		const on = await _newPlan(admin, {
			serviceTypeId: "service-type-sunday",
			day: "2027-01-03",
			time: null,
			seriesTitle: null,
			title: null,
			templateId: null,
		});
		const off = await _newPlan(admin, {
			serviceTypeId: "service-type-sunday",
			day: "2027-01-10",
			time: null,
			seriesTitle: null,
			title: null,
			templateId: null,
			checkinsOn: false,
		});
		expect((await planCheckins(admin, on.planId))?.on).toBe(true);
		expect((await planCheckins(admin, off.planId))?.on).toBe(false);
	});
});
