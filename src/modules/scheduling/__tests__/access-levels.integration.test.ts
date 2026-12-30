// Services access levels against a real database (docs/07 § 95):
// no team → nothing; team member → own schedule; team leader → everything
// for their own team (never children); staff → everything.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import {
	_assignPerson,
	_unassignPerson,
} from "@/modules/service-planning/assignments/actions";
import { _addPlanItem } from "@/modules/service-planning/items/actions";
import {
	_setPlanNeed,
	_stepPlanNeed,
} from "@/modules/service-planning/plans-actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addPosition,
	_addVolunteer,
	_removeVolunteer,
	_renamePosition,
	_saveTeamSettings,
	_setPositionActive,
	_setTeamEditsPlans,
} from "../actions";
import { _saveTeamLook } from "../look-actions";
import { getScheduleMatrix } from "../matrix";
import { getSchedulingBoard, getTeam, listTeams } from "../queries";
import { _saveTeamOptions } from "../team-actions";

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
const staff: AppUser = {
	...base,
	id: "u-staff",
	role: "staff",
	personId: null,
};
const WORSHIP = "seed-ministry-worship";
const KIDS = "seed-ministry-kids";
const VOCALS = "seed-position-vocalist";
const DAY = 86400000;

/** Pat leads Worship (a member account). Mike is only on a roster. */
const pat: AppUser = {
	...base,
	id: "u-pat",
	role: "member",
	personId: "seed-person-pat",
	ledTeamIds: [WORSHIP],
	ledPlanEditor: false,
};
const mike: AppUser = {
	...base,
	id: "u-mike",
	role: "member",
	personId: "seed-person-mike",
	ledTeamIds: [],
};

let planId: string;
let kidsPosition: string;

beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2012-03-01T00:00:00Z") },
	});
	for (const [id, role, personId] of [
		["u-staff", "staff", null],
		["u-pat", "member", "seed-person-pat"],
		["u-mike", "member", "seed-person-mike"],
	] as const) {
		await db.user.create({
			data: {
				id,
				email: `${id}@test.local`,
				firstName: "T",
				lastName: "U",
				role,
				...(personId ? { person: { connect: { id: personId } } } : {}),
			},
		});
	}
	await db.teamLeader.create({
		data: { ministryId: WORSHIP, personId: "seed-person-pat" },
	});
	await db.positionVolunteer.deleteMany({});
	for (const p of ["seed-person-mike", "seed-person-ellie"]) {
		await _addVolunteer(admin, { positionId: VOCALS, personId: p });
	}
	kidsPosition = (
		await _addPosition(admin, { teamId: KIDS, name: "Kids helper" })
	).id;
	await _addVolunteer(admin, {
		positionId: kidsPosition,
		personId: "seed-person-sarah",
	});
	await db.event.create({
		data: {
			id: "event-acc",
			name: "Sunday Service",
			eventType: "service",
			campusId: "seed-campus-main",
			startsAt: new Date(Date.now() + 5 * DAY),
			createdByUserId: "seed-user-admin",
		},
	});
	planId = (
		await db.servicePlan.create({
			data: {
				id: "plan-acc",
				eventId: "event-acc",
				title: "Sunday Service",
				createdByUserId: "seed-user-admin",
			},
		})
	).id;
});

afterAll(disconnectTestDb);

describe("team leaders run their own team", () => {
	it("add, rename and archive positions on their team only", async () => {
		const { id } = await _addPosition(pat, { teamId: WORSHIP, name: "Keys" });
		await _renamePosition(pat, { id, name: "Piano" });
		await _setPositionActive(pat, { id, active: false });
		await expect(
			_addPosition(pat, { teamId: KIDS, name: "Snacks" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_renamePosition(pat, { id: kidsPosition, name: "X" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_addPosition(mike, { teamId: WORSHIP, name: "Bass" }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("change their team's settings and look, not the plans switch", async () => {
		await _saveTeamSettings(pat, {
			id: WORSHIP,
			declineMode: "leader",
			signupsOn: true,
			showInApp: false,
		});
		expect(
			(await db.ministry.findUnique({ where: { id: WORSHIP } }))?.showInApp,
		).toBe(false);
		await _saveTeamOptions(pat, {
			id: WORSHIP,
			autoConfirm: true,
			replyTo: "leaders",
			notifyOnAccept: true,
			gapAlertDays: null,
			viewerAccess: "full_plan",
		});
		await _saveTeamLook(pat, {
			id: WORSHIP,
			icon: "",
			color: "",
			description: "Sings on Sundays",
		});
		await expect(
			_saveTeamSettings(pat, {
				id: KIDS,
				declineMode: "leader",
				signupsOn: true,
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_setTeamEditsPlans(pat, { id: WORSHIP, on: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _setTeamEditsPlans(staff, { id: WORSHIP, on: true });
		const t = await db.ministry.findUnique({ where: { id: WORSHIP } });
		expect(t).toMatchObject({ autoConfirm: true, editsPlans: true });
	});

	it("manage their roster with adults only", async () => {
		await _addVolunteer(pat, {
			positionId: VOCALS,
			personId: "seed-person-sarah",
		});
		await _removeVolunteer(pat, {
			positionId: VOCALS,
			personId: "seed-person-sarah",
		});
		await expect(
			_addVolunteer(pat, { positionId: VOCALS, personId: "seed-person-ellie" }),
		).rejects.toBeInstanceOf(NotFoundError);
		await expect(
			_removeVolunteer(pat, {
				positionId: VOCALS,
				personId: "seed-person-ellie",
			}),
		).rejects.toBeInstanceOf(NotFoundError);
		await expect(
			_addVolunteer(pat, {
				positionId: kidsPosition,
				personId: "seed-person-mike",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("schedule their team (roster adults) and set how many are needed", async () => {
		const { id } = await _assignPerson(pat, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await _setPlanNeed(pat, { planId, positionId: VOCALS, needed: 3 });
		// + / − from the members-app Leaders page (docs/07 § 151).
		expect(
			await _stepPlanNeed(pat, { planId, positionId: VOCALS, delta: 1 }),
		).toEqual({ needed: 4 });
		expect(
			await _stepPlanNeed(pat, { planId, positionId: VOCALS, delta: -1 }),
		).toEqual({ needed: 3 });
		await expect(
			_stepPlanNeed(pat, { planId, positionId: kidsPosition, delta: 1 }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_setPlanNeed(pat, { planId, positionId: kidsPosition, needed: 2 }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_assignPerson(pat, {
				planId,
				teamPositionId: VOCALS,
				personId: "seed-person-ellie",
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_assignPerson(pat, {
				planId,
				teamPositionId: kidsPosition,
				personId: "seed-person-sarah",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		// A child's spot is changed by staff only.
		const child = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-ellie",
		});
		await expect(_unassignPerson(pat, { id: child.id })).rejects.toBeInstanceOf(
			ValidationError,
		);
		await _unassignPerson(pat, { id });
		await expect(
			_assignPerson(mike, {
				planId,
				teamPositionId: VOCALS,
				personId: "seed-person-mike",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("see only their teams, and never children's names", async () => {
		await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-ellie",
		});
		expect((await listTeams(pat)).map((t) => t.id)).toEqual([WORSHIP]);
		expect(await getTeam(pat, KIDS)).toBeNull();
		const team = await getTeam(pat, WORSHIP);
		const names = JSON.stringify(team);
		expect(names).not.toContain("seed-person-ellie");

		const board = await getSchedulingBoard(pat, planId);
		expect(board?.teams.map((t) => t.name)).toEqual(["Worship"]);
		const json = JSON.stringify(board);
		expect(json).not.toContain("Ellie");
		expect(
			board?.teams
				.flatMap((t) => t.positions)
				.every((p) => !p.everyoneElse.length),
		).toBe(true);

		const m = await getScheduleMatrix(pat, {
			typeId: null,
			month: new Date(Date.now() + 5 * DAY).toISOString().slice(0, 7),
			planIds: [planId],
		});
		expect(m.teams.map((t) => t.name)).toEqual(["Worship"]);
		expect(m.fillCount).toBe(0);
		const people = m.teams.flatMap((t) =>
			t.positions.flatMap((p) => p.cells.flatMap((c) => c.people)),
		);
		expect(people.some((p) => p.name.includes("Ellie"))).toBe(false);
		expect(
			m.teams
				.flatMap((t) => t.positions.flatMap((p) => p.cells))
				.flatMap((c) => c.options.map((o) => o.id)),
		).not.toContain("seed-person-ellie");

		await expect(getSchedulingBoard(mike, planId)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(listTeams(mike)).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("order of service", () => {
	const item = { planId: "plan-acc", itemType: "song", title: "Way Maker" };

	it("only staff and leaders of plan-editing teams change it", async () => {
		await expect(_addPlanItem(pat, item)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await _addPlanItem({ ...pat, ledPlanEditor: true }, item);
		await _addPlanItem(staff, item);
		expect(await db.servicePlanItem.count({ where: { planId } })).toBe(2);
	});
});

describe("staff", () => {
	it("have full Services with no grants", async () => {
		await _addPosition(staff, { teamId: KIDS, name: "Greeter" });
		await _assignPerson(staff, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-ellie",
		});
		expect((await listTeams(staff)).length).toBeGreaterThan(1);
		const board = await getSchedulingBoard(staff, planId);
		expect(JSON.stringify(board)).toContain("Ellie");
	});
});
