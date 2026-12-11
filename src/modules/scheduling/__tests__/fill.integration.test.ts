// Teams per service type, how often people serve, the matrix and "Fill open
// spots" against a real database (docs/07 § 60).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _mergePeople } from "@/modules/people-merge/merge";
import {
	_createTemplate,
	_setServiceTypeTeams,
} from "@/modules/service-planning/plans-actions";
import { getTemplate } from "@/modules/service-planning/plans-queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _fillOpenSpots, _setServingFrequency } from "../actions";
import { getFillPreview, getScheduleMatrix } from "../matrix";
import { getSchedulingBoard } from "../queries";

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
const editor: AppUser = {
	...base,
	id: "u-editor",
	role: "leader",
	personId: "seed-person-jordan",
	grants: { services: "edit" },
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const SUNDAY = "service-type-sunday";
const WORSHIP = "seed-ministry-worship";
const VOCALS = "seed-position-vocalist";
const SOUND = "seed-position-sound-tech";

async function makePlan(day: string, id: string) {
	await db.event.create({
		data: {
			id: `event-${id}`,
			name: "Sunday Service",
			eventType: "service",
			campusId: "seed-campus-main",
			startsAt: new Date(`${day}T16:00:00Z`),
			createdByUserId: "seed-user-admin",
		},
	});
	await db.servicePlan.create({
		data: {
			id,
			eventId: `event-${id}`,
			title: "Sunday Service",
			serviceTypeId: SUNDAY,
			createdByUserId: "seed-user-admin",
		},
	});
	// Only vocals needed (2) so the tests stay small.
	for (const p of await db.teamPosition.findMany({ select: { id: true } })) {
		await db.servicePlanNeed.create({
			data: {
				planId: id,
				teamPositionId: p.id,
				needed: p.id === VOCALS ? 2 : 0,
			},
		});
	}
}

beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2014-03-01T00:00:00Z") },
	});
	await db.servicePlan.updateMany({ data: { deletedAt: new Date() } });
	await db.user.create({
		data: {
			id: "u-editor",
			email: "editor@test.local",
			firstName: "T",
			lastName: "U",
			role: "leader",
			person: { connect: { id: "seed-person-jordan" } },
		},
	});
	for (const personId of [
		"seed-person-mike",
		"seed-person-sarah",
		"seed-person-pat",
		"seed-person-ellie",
	]) {
		await db.positionVolunteer.create({
			data: { teamPositionId: VOCALS, personId },
		});
	}
	await makePlan("2027-03-07", "plan-a");
	await makePlan("2027-03-14", "plan-b");
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("teams per service type", () => {
	it("hides other teams on plans and templates", async () => {
		await db.ministry.create({
			data: { id: "team-hosp", name: "Hospitality", slug: "hospitality" },
		});
		await db.teamPosition.create({
			data: {
				id: "pos-greeter",
				name: "Greeter",
				slug: "greeter",
				defaultMinistryId: "team-hosp",
			},
		});
		const names = async () =>
			(await getSchedulingBoard(admin, "plan-a"))?.teams.map((t) => t.name);
		expect(await names()).toEqual(["Hospitality", "Worship"]);

		await _setServiceTypeTeams(admin, {
			serviceTypeId: SUNDAY,
			teamIds: [WORSHIP],
		});
		expect(await names()).toEqual(["Worship"]);
		const tpl = await _createTemplate(admin, {
			serviceTypeId: SUNDAY,
			name: "T",
		});
		expect(
			(await getTemplate(admin, tpl.id))?.teams.map((t) => t.name),
		).toEqual(["Worship"]);

		// Someone already on a hidden position still shows.
		await db.servicePlanAssignment.create({
			data: {
				planId: "plan-a",
				teamPositionId: "pos-greeter",
				personId: "seed-person-mike",
			},
		});
		expect(await names()).toEqual(["Hospitality", "Worship"]);

		// Empty list = every team again.
		await _setServiceTypeTeams(admin, { serviceTypeId: SUNDAY, teamIds: [] });
		expect(await db.serviceTypeTeam.count()).toBe(0);
	});

	it("needs servicetype.manage and real teams", async () => {
		await expect(
			_setServiceTypeTeams(editor, {
				serviceTypeId: SUNDAY,
				teamIds: [WORSHIP],
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_setServiceTypeTeams(admin, { serviceTypeId: SUNDAY, teamIds: ["nope"] }),
		).rejects.toBeInstanceOf(ValidationError);
	});
});

describe("how often people serve", () => {
	it("schedulers set it; the board warns past it", async () => {
		await expect(
			_setServingFrequency(member, {
				personId: "seed-person-mike",
				maxPerMonth: 1,
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _setServingFrequency(editor, {
			personId: "seed-person-mike",
			maxPerMonth: 1,
		});
		await db.servicePlanAssignment.create({
			data: {
				planId: "plan-a",
				teamPositionId: VOCALS,
				personId: "seed-person-mike",
			},
		});
		const board = await getSchedulingBoard(admin, "plan-b");
		const vocals = board?.teams
			.flatMap((t) => t.positions)
			.find((p) => p.id === VOCALS);
		const mike = vocals?.onTeam.find((o) => o.id === "seed-person-mike");
		expect(mike?.label).toContain("asked for 1× a month (has 1)");
		expect(mike?.warned).toBe(true);
	});

	it("a merge keeps the kept record's setting", async () => {
		await _setServingFrequency(admin, {
			personId: "seed-person-pat",
			maxPerMonth: 3,
		});
		await _setServingFrequency(admin, {
			personId: "seed-person-mike",
			maxPerMonth: 1,
		});
		await _mergePeople(admin, {
			keepId: "seed-person-mike",
			otherId: "seed-person-pat",
		});
		expect(await db.servingPreference.findMany()).toEqual([
			expect.objectContaining({ personId: "seed-person-mike", maxPerMonth: 1 }),
		]);
	});
});

describe("fill open spots", () => {
	it("suggests adults who are free, then schedules them", async () => {
		await _setServingFrequency(admin, {
			personId: "seed-person-pat",
			maxPerMonth: 1,
		});
		await db.blockout.create({
			data: {
				personId: "seed-person-mike",
				startsOn: new Date("2027-03-14T00:00:00Z"),
				endsOn: new Date("2027-03-14T00:00:00Z"),
			},
		});
		const preview = await getFillPreview(admin, ["plan-a", "plan-b"]);
		const got = preview.rows.map((r) => `${r.planId}:${r.personName}`);
		// Never Ellie (a child). Pat once a month; Mike blocked on the 14th.
		expect(got).toEqual([
			"plan-a:Mike Thompson",
			"plan-a:Pat Nguyen",
			"plan-b:Sarah Thompson",
		]);
		expect(preview.unfilled).toEqual([
			expect.objectContaining({
				day: "2027-03-14",
				positionName: "Vocalist",
				count: 1,
			}),
		]);

		const picks = preview.rows.map(({ planId, positionId, personId }) => ({
			planId,
			positionId,
			personId,
		}));
		const r = await _fillOpenSpots(editor, {
			planIds: ["plan-a", "plan-b"],
			picks,
		});
		expect(r).toEqual({ created: 3, skipped: 0 });
		expect(
			await db.auditLog.count({
				where: { action: "serviceplan.assignment_created" },
			}),
		).toBe(3);

		// The same picks again: nothing left to do.
		expect(
			await _fillOpenSpots(editor, { planIds: ["plan-a", "plan-b"], picks }),
		).toEqual({ created: 0, skipped: 3 });
	});

	it("re-checks picks: no children, no one off the roster", async () => {
		const r = await _fillOpenSpots(admin, {
			planIds: ["plan-a"],
			picks: [
				{ planId: "plan-a", positionId: VOCALS, personId: "seed-person-ellie" },
				{
					planId: "plan-a",
					positionId: VOCALS,
					personId: "seed-person-jordan",
				},
				{ planId: "plan-a", positionId: SOUND, personId: "seed-person-mike" },
				{ planId: "plan-b", positionId: VOCALS, personId: "seed-person-mike" },
			],
		});
		expect(r).toEqual({ created: 0, skipped: 3 });
	});

	it("is for schedulers only", async () => {
		await expect(getFillPreview(member, ["plan-a"])).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(
			_fillOpenSpots(member, { planIds: ["plan-a"], picks: [] }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("the matrix", () => {
	it("shows a month of one type with open counts and options", async () => {
		const m = await getScheduleMatrix(admin, {
			typeId: SUNDAY,
			month: "2027-03",
			planIds: [],
		});
		expect(m.plans.map((p) => p.id)).toEqual(["plan-a", "plan-b"]);
		expect(m.choices.map((c) => c.id)).toEqual(["plan-a", "plan-b"]);
		const row = m.teams
			.flatMap((t) => t.positions)
			.find((p) => p.id === VOCALS);
		expect(row?.cells[0]).toMatchObject({ needed: 2, open: 2, people: [] });
		// Positions needed nowhere are left out.
		expect(m.teams.flatMap((t) => t.positions).map((p) => p.id)).toEqual([
			VOCALS,
		]);
		// Admin may see children; a leader without read_minors may not.
		expect(row?.cells[0]?.options.map((o) => o.id)).toContain(
			"seed-person-ellie",
		);
		const forEditor = await getScheduleMatrix(editor, {
			typeId: SUNDAY,
			month: "2027-03",
			planIds: ["plan-b"],
		});
		expect(forEditor.picked).toBe(true);
		expect(forEditor.plans.map((p) => p.id)).toEqual(["plan-b"]);
		const er = forEditor.teams
			.flatMap((t) => t.positions)
			.find((p) => p.id === VOCALS);
		expect(er?.cells[0]?.options.map((o) => o.id)).not.toContain(
			"seed-person-ellie",
		);
		expect(forEditor.fillCount).toBe(2);
		await expect(
			getScheduleMatrix(member, {
				typeId: null,
				month: "2027-03",
				planIds: [],
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});
