// Volunteer scheduling against a real database (docs/07 § 47).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _mergePeople } from "@/modules/people-merge/merge";
import {
	_assignPerson,
	_respondToAssignment,
} from "@/modules/service-planning/assignments/actions";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addBlockout,
	_addBlockoutDays,
	_addPosition,
	_addVolunteer,
	_createTeam,
	_removeBlockout,
	_setPositionActive,
} from "../actions";
import { _sendScheduleNotices } from "../notices";
import {
	runServingReminders,
	schedulerUsers,
	sendDeclineAlert,
	sendScheduled,
} from "../notify";
import {
	blockoutDayList,
	getSchedulingBoard,
	getTeam,
	listMyBlockouts,
	listTeams,
	searchPeopleForTeam,
} from "../queries";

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
const leader: AppUser = {
	...base,
	id: "u-leader",
	role: "leader",
	personId: "seed-person-pat",
	grants: { services: "edit" },
};
const mikeUser: AppUser = {
	...member,
	id: "u-mike",
	personId: "seed-person-mike",
};

const VOCALS = "seed-position-vocalist";
const SOUND = "seed-position-sound-tech";
const pushed: string[] = [];
const sender = async () => {
	pushed.push("x");
	return { statusCode: 201 };
};
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** A service far enough ahead that blockouts can be added for it. */
async function makePlan(startsAt: Date, id = "plan-x") {
	await db.event.create({
		data: {
			id: `event-${id}`,
			name: "Sunday Service",
			eventType: "service",
			campusId: "seed-campus-main",
			startsAt,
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
	pushed.length = 0;
	// Ellie is a child (18 and under).
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2012-03-01T00:00:00Z") },
	});
	await db.user.create({
		data: {
			id: "u-leader",
			email: "pat@test.local",
			firstName: "Pat",
			lastName: "L",
			role: "leader",
			person: { connect: { id: "seed-person-pat" } },
			moduleGrants: { create: { module: "services", level: "edit" } },
		},
	});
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

describe("teams and rosters", () => {
	it("admins add teams, positions and people", async () => {
		const team = await _createTeam(admin, { name: "Greeters" });
		const pos = await _addPosition(admin, { teamId: team.id, name: "Door" });
		await _addVolunteer(admin, {
			positionId: pos.id,
			personId: "seed-person-mike",
		});
		const detail = await getTeam(admin, team.id);
		expect(detail?.positions[0]?.volunteers.map((v) => v.name)).toEqual([
			"Mike Thompson",
		]);
		expect(detail?.members).toMatchObject([
			{
				firstName: "Mike",
				lastName: "Thompson",
				positions: [{ id: pos.id, name: "Door" }],
			},
		]);
		const row = (await listTeams(admin)).find((t) => t.id === team.id);
		expect(row).toMatchObject({
			leaderCount: 0,
			memberCount: 1,
			lastScheduledAt: null,
		});
		expect(row?.positions).toHaveLength(1);
		// The seeded Worship team has a scheduled service.
		const worship = (await listTeams(admin)).find(
			(t) => t.id === "seed-ministry-worship",
		);
		expect(worship?.lastScheduledAt).toBeInstanceOf(Date);
		await expect(
			_addPosition(admin, { teamId: team.id, name: "door" }),
		).rejects.toBeInstanceOf(ValidationError);
		// Same name twice gets its own web-safe id.
		const again = await _createTeam(admin, { name: "Greeters" });
		expect(again.id).not.toBe(team.id);
	});

	it("only Services manage can change teams; Services edit can fill rosters", async () => {
		await expect(_createTeam(leader, { name: "Nope" })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(
			_setPositionActive(leader, { id: VOCALS, active: false }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _addVolunteer(leader, {
			positionId: VOCALS,
			personId: "seed-person-mike",
		});
		await expect(
			_addVolunteer(member, {
				positionId: VOCALS,
				personId: "seed-person-mike",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("leaders can't see or add children", async () => {
		await expect(
			_addVolunteer(leader, {
				positionId: VOCALS,
				personId: "seed-person-ellie",
			}),
		).rejects.toBeInstanceOf(NotFoundError);
		await _addVolunteer(admin, {
			positionId: VOCALS,
			personId: "seed-person-ellie",
		});
		const forLeader = await getTeam(leader, "seed-ministry-worship");
		const names = forLeader?.positions.flatMap((p) =>
			p.volunteers.map((v) => v.name),
		);
		expect(names).not.toContain("Ellie Thompson");
		expect(
			(await searchPeopleForTeam(leader, "Ellie")).map((p) => p.name),
		).not.toContain("Ellie Thompson");
		expect(
			(await searchPeopleForTeam(admin, "Ellie Thom")).map((p) => p.name),
		).toContain("Ellie Thompson");
		const forAdmin = await getTeam(admin, "seed-ministry-worship");
		expect(
			forAdmin?.positions.flatMap((p) => p.volunteers.map((v) => v.name)),
		).toContain("Ellie Thompson");
	});
});

describe("blockouts", () => {
	const soon = isoDay(new Date(Date.now() + 5 * 86400000));
	const later = isoDay(new Date(Date.now() + 9 * 86400000));

	it("members add and remove their own", async () => {
		const b = await _addBlockout(member, {
			startsOn: soon,
			endsOn: later,
			note: "Trip",
		});
		expect(await listMyBlockouts(member)).toEqual([
			{ id: b.id, startsOn: soon, endsOn: later, note: "Trip" },
		]);
		await _removeBlockout(member, { id: b.id });
		expect(await listMyBlockouts(member)).toEqual([]);
	});

	it("tap Sundays: one blockout per day, marked days skipped (§ 150)", async () => {
		const b = await _addBlockoutDays(member, { days: [soon, later] });
		expect(b).toEqual({ added: 2 });
		expect(await _addBlockoutDays(member, { days: [soon] })).toEqual({
			added: 0,
		});
		const list = await blockoutDayList(member);
		expect(list.length).toBeGreaterThanOrEqual(26);
		expect(list.every((d) => d.day >= isoDay(new Date()))).toBe(true);
		await expect(_addBlockoutDays(member, { days: [] })).rejects.toBeTruthy();
	});

	it("not someone else's", async () => {
		await expect(
			_addBlockout(member, {
				personId: "seed-person-mike",
				startsOn: soon,
				endsOn: soon,
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		const b = await _addBlockout(mikeUser, { startsOn: soon, endsOn: soon });
		await expect(_removeBlockout(member, { id: b.id })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("dates must make sense", async () => {
		await expect(
			_addBlockout(member, { startsOn: later, endsOn: soon }),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_addBlockout(member, { startsOn: "2020-01-01", endsOn: "2020-01-02" }),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_addBlockout(member, { startsOn: "not-a-date", endsOn: soon }),
		).rejects.toThrow();
	});
});

describe("scheduling board", () => {
	it("warns about blockouts and double-booking, roster first, children hidden", async () => {
		const startsAt = new Date(Date.now() + 6 * 86400000);
		const planId = await makePlan(startsAt);
		const day = startsAt.toLocaleDateString("en-CA", {
			timeZone: "America/Chicago",
		});
		await _addBlockout(mikeUser, { startsOn: day, endsOn: day });
		await _addVolunteer(admin, {
			positionId: VOCALS,
			personId: "seed-person-sarah",
		});
		await _assignPerson(admin, {
			planId,
			teamPositionId: SOUND,
			personId: "seed-person-sarah",
		});

		const board = await getSchedulingBoard(leader, planId);
		const vocals = board?.teams
			.flatMap((t) => t.positions)
			.find((p) => p.id === VOCALS);
		expect(vocals?.onTeam.map((o) => o.label)).toEqual([
			"Sarah Thompson — already Sound Tech",
		]);
		const mike = vocals?.everyoneElse.find((o) => o.id === "seed-person-mike");
		expect(mike?.label).toBe("Mike Thompson — blocked out");
		expect(mike?.warned).toBe(true);
		expect(vocals?.everyoneElse.map((o) => o.id)).not.toContain(
			"seed-person-ellie",
		);
		expect(board?.blockedOut).toEqual(["Mike Thompson"]);

		// Archived positions drop off the board.
		await _setPositionActive(admin, { id: VOCALS, active: false });
		const after = await getSchedulingBoard(admin, planId);
		expect(
			after?.teams.flatMap((t) => t.positions).map((p) => p.id),
		).not.toContain(VOCALS);
		await expect(getSchedulingBoard(member, planId)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("leaders can't schedule children", async () => {
		const planId = await makePlan(new Date(Date.now() + 6 * 86400000));
		await expect(
			_assignPerson(leader, {
				planId,
				teamPositionId: VOCALS,
				personId: "seed-person-ellie",
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-ellie",
		});
	});
});

describe("what volunteers see", () => {
	it("adults' first names on their team that day — no children, no declines", async () => {
		const planId = await makePlan(new Date(Date.now() + 6 * 86400000));
		await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await _assignPerson(admin, {
			planId,
			teamPositionId: SOUND,
			personId: "seed-person-sarah",
		});
		await _assignPerson(admin, {
			planId,
			teamPositionId: "seed-position-guitarist",
			personId: "seed-person-ellie",
		});
		// Volunteers see a spot once it's sent (docs/07 § 146).
		await _sendScheduleNotices(admin, { planIds: [planId] });
		const rows = await listMyAssignments(mikeUser);
		const mine = rows.find((r) => r.plan.id === planId);
		expect(mine?.teammates).toEqual([
			{ firstName: "Sarah", positionName: "Sound Tech" },
		]);
	});
});

describe("messages", () => {
	it("scheduling asks the volunteer; a child's grown-ups hear too", async () => {
		const planId = await makePlan(new Date(Date.now() + 6 * 86400000));
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		const out = await sendScheduled(a.id, "https://x", sender);
		expect(out.emails).toEqual(["mike.thompson@example.com"]);
		expect(out.pushedUserIds).toEqual(["u-mike"]);

		const kid = await _assignPerson(admin, {
			planId,
			teamPositionId: SOUND,
			personId: "seed-person-ellie",
		});
		const k = await sendScheduled(kid.id, "https://x", sender);
		expect(k.emails.sort()).toEqual([
			"mike.thompson@example.com",
			"sarah.thompson@example.com",
		]);
		expect(k.pushedUserIds).toContain("u-mike");
	});

	it("a decline tells everyone who schedules, never naming a child", async () => {
		const planId = await makePlan(new Date(Date.now() + 6 * 86400000));
		const ids = (await schedulerUsers()).map((u) => u.id).sort();
		expect(ids).toEqual(["seed-user-admin", "seed-user-planner", "u-leader"]);

		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-pat",
		});
		await _respondToAssignment(leader, {
			assignmentId: a.id,
			response: "declined",
		});
		const out = await sendDeclineAlert(a.id, "https://x", sender);
		// Pat declined, so Pat isn't told about it.
		expect(out.pushedUserIds.sort()).toEqual([
			"seed-user-admin",
			"seed-user-planner",
		]);
		expect(out.line).toContain("Pat");

		const kid = await _assignPerson(admin, {
			planId,
			teamPositionId: SOUND,
			personId: "seed-person-ellie",
		});
		await _respondToAssignment(admin, {
			assignmentId: kid.id,
			response: "declined",
		});
		const k = await sendDeclineAlert(kid.id, "https://x", sender);
		expect(k.line).toContain("A youth volunteer");
		expect(k.line).not.toContain("Ellie");
	});

	it("reminders go once, two days ahead, only to people who accepted", async () => {
		const now = new Date("2030-06-05T17:00:00Z"); // noon in Angleton
		const planId = await makePlan(new Date("2030-06-07T15:00:00Z"));
		const yes = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await _assignPerson(admin, {
			planId,
			teamPositionId: SOUND,
			personId: "seed-person-sarah",
		});
		await _respondToAssignment(mikeUser, {
			assignmentId: yes.id,
			response: "confirmed",
		});

		expect(await runServingReminders(now, sender)).toEqual({ reminders: 1 });
		expect(await runServingReminders(now, sender)).toEqual({ reminders: 0 });
		const row = await db.servicePlanAssignment.findUnique({
			where: { id: yes.id },
		});
		expect(row?.reminderSentAt).not.toBeNull();
		// A day early: nothing.
		await db.servicePlanAssignment.update({
			where: { id: yes.id },
			data: { reminderSentAt: null },
		});
		expect(
			await runServingReminders(new Date("2030-06-04T17:00:00Z"), sender),
		).toEqual({ reminders: 0 });
	});
});

describe("merging people", () => {
	it("moves blockouts and roster spots without duplicates", async () => {
		const soon = isoDay(new Date(Date.now() + 5 * 86400000));
		await _addBlockout(admin, {
			personId: "seed-person-jordan",
			startsOn: soon,
			endsOn: soon,
		});
		await _addVolunteer(admin, {
			positionId: VOCALS,
			personId: "seed-person-jordan",
		});
		await _addVolunteer(admin, {
			positionId: VOCALS,
			personId: "seed-person-pat",
		});
		await _addVolunteer(admin, {
			positionId: SOUND,
			personId: "seed-person-jordan",
		});
		await _mergePeople(admin, {
			keepId: "seed-person-pat",
			otherId: "seed-person-jordan",
			choices: {},
		});
		const spots = await db.positionVolunteer.findMany({
			where: { personId: "seed-person-pat" },
			select: { teamPositionId: true },
		});
		expect(spots.map((s) => s.teamPositionId).sort()).toEqual(
			[SOUND, VOCALS].sort(),
		);
		expect(
			await db.blockout.count({ where: { personId: "seed-person-pat" } }),
		).toBe(1);
	});
});
