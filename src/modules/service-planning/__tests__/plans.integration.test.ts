// Service types, templates, needs and several people per position against a
// real database (docs/07 § 59).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _mergePeople } from "@/modules/people-merge/merge";
import { _claimOpenSpot } from "@/modules/scheduling/actions";
import { getSchedulingBoard } from "@/modules/scheduling/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _assignPerson, _respondToAssignment } from "../assignments/actions";
import {
	_addTemplateItem,
	_createServiceType,
	_createTemplate,
	_moveTemplateItem,
	_newPlan,
	_newPlans,
	_quickAddItem,
	_saveTemplateFromPlan,
	_setPlanNeed,
	_setServiceTypeActive,
	_setTemplateNeed,
} from "../plans-actions";
import {
	getPlanHeader,
	getPlansHome,
	getPrintTeams,
	getTemplate,
} from "../plans-queries";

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
	personId: "seed-person-pat",
	grants: { services: "edit" },
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const SUNDAY = "service-type-sunday";
const VOCALS = "seed-position-vocalist";
const SOUND = "seed-position-sound-tech";

const makeUser = (
	id: string,
	email: string,
	personId: string,
	role: "member" | "leader" = "member",
) =>
	db.user.create({
		data: {
			id,
			email,
			firstName: "T",
			lastName: "U",
			role,
			person: { connect: { id: personId } },
		},
	});

beforeEach(async () => {
	await resetTestDb();
	await makeUser("u-editor", "editor@test.local", "seed-person-pat", "leader");
});
afterAll(async () => {
	await disconnectTestDb();
});

describe("service types", () => {
	it("people who manage Services add and archive types; editors can't", async () => {
		const { id } = await _createServiceType(admin, {
			name: "VBS",
			defaultTime: "09:00",
			defaultLengthMinutes: "180",
		});
		const t = await db.serviceType.findUniqueOrThrow({ where: { id } });
		expect(t).toMatchObject({
			name: "VBS",
			defaultTime: "09:00",
			defaultLengthMinutes: 180,
		});
		await expect(
			_createServiceType(editor, { name: "Youth" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_createServiceType(admin, { name: "X", defaultTime: "25:00" }),
		).rejects.toThrow(/10:00/);
		await _setServiceTypeActive(admin, { id, active: false });
		const home = await getPlansHome(admin, 2026, 12);
		expect(home.types.map((x) => x.id)).toEqual([SUNDAY]);
		expect(
			await db.auditLog.count({ where: { action: "servicetype.archived" } }),
		).toBe(1);
	});
});

describe("templates → plans", () => {
	it("a plan made from a template copies its order and team needs", async () => {
		const { id: templateId } = await _createTemplate(editor, {
			serviceTypeId: SUNDAY,
			name: "Standard",
		});
		await _addTemplateItem(editor, {
			templateId,
			itemType: "header",
			title: "Pre-Service",
			length: "9:00",
		});
		await _addTemplateItem(editor, {
			templateId,
			itemType: "media",
			title: "5 Min Countdown",
			length: "5:00",
		});
		const { id: sermon } = await _addTemplateItem(editor, {
			templateId,
			itemType: "segment",
			title: "Sermon",
			length: "30",
		});
		await _moveTemplateItem(editor, { id: sermon, direction: "up" });
		await _setTemplateNeed(editor, {
			templateId,
			positionId: VOCALS,
			needed: "3",
		});
		await _setTemplateNeed(editor, {
			templateId,
			positionId: SOUND,
			needed: "0",
		});
		await expect(
			_addTemplateItem(editor, {
				templateId,
				itemType: "song",
				title: "X",
				length: "five",
			}),
		).rejects.toThrow(/5:00/);
		await expect(
			_createTemplate(member, { serviceTypeId: SUNDAY, name: "No" }),
		).rejects.toBeInstanceOf(ForbiddenError);

		const tpl = await getTemplate(editor, templateId);
		expect(tpl?.items.map((i) => [i.title, i.durationSeconds])).toEqual([
			["Pre-Service", null], // headers have no length
			["Sermon", 1800],
			["5 Min Countdown", 300],
		]);

		const { planId } = await _newPlan(editor, {
			serviceTypeId: SUNDAY,
			day: "2027-01-10",
			time: null,
			seriesTitle: "The Table",
			title: null,
			templateId,
		});
		const plan = await db.servicePlan.findUniqueOrThrow({
			where: { id: planId },
			include: {
				items: { orderBy: { orderIndex: "asc" } },
				needs: true,
				event: true,
			},
		});
		expect(plan.title).toBe("Sunday Service");
		expect(plan.seriesTitle).toBe("The Table");
		expect(plan.serviceTypeId).toBe(SUNDAY);
		expect(plan.items.map((i) => [i.orderIndex, i.title])).toEqual([
			[1, "Pre-Service"],
			[2, "Sermon"],
			[3, "5 Min Countdown"],
		]);
		expect(
			Object.fromEntries(plan.needs.map((n) => [n.teamPositionId, n.needed])),
		).toEqual({
			[VOCALS]: 3,
			[SOUND]: 0,
		});
		// 10:00 Central for 75 minutes (the type's usual time and length).
		expect(plan.event.startsAt.toISOString()).toBe("2027-01-10T16:00:00.000Z");
		expect(plan.event.endsAt?.toISOString()).toBe("2027-01-10T17:15:00.000Z");

		// Arrows go to the previous plan of the same type.
		const header = await getPlanHeader(planId);
		expect(header?.prevId).toBe("seed-plan-sunday");
		expect(header?.nextId).toBeNull();
	});

	it("a template must belong to the plan's type", async () => {
		const { id: vbs } = await _createServiceType(admin, { name: "VBS" });
		const { id: templateId } = await _createTemplate(admin, {
			serviceTypeId: vbs,
			name: "VBS day",
		});
		await expect(
			_newPlan(admin, {
				serviceTypeId: SUNDAY,
				day: "2027-01-10",
				time: "10:00",
				seriesTitle: null,
				title: null,
				templateId,
			}),
		).rejects.toThrow(/template/);
	});

	it("saves a plan as a template, and quick-adds items with typed lengths", async () => {
		await _quickAddItem(editor, {
			planId: "seed-plan-sunday",
			itemType: "header",
			title: "Message",
			length: "4:00",
		});
		await _quickAddItem(editor, {
			planId: "seed-plan-sunday",
			itemType: "segment",
			title: "Sermon",
			length: "30:00",
		});
		await expect(
			_quickAddItem(editor, {
				planId: "seed-plan-sunday",
				itemType: "segment",
				title: "Bad",
				length: "3:99",
			}),
		).rejects.toThrow(/5:00/);
		await _setPlanNeed(editor, {
			planId: "seed-plan-sunday",
			positionId: VOCALS,
			needed: "2",
		});
		const { id } = await _saveTemplateFromPlan(editor, {
			planId: "seed-plan-sunday",
			name: "From Sunday",
		});
		const tpl = await getTemplate(editor, id);
		expect(
			tpl?.items.slice(-2).map((i) => [i.itemType, i.title, i.durationSeconds]),
		).toEqual([
			["header", "Message", null],
			["segment", "Sermon", 1800],
		]);
		const vocals = tpl?.teams
			.flatMap((t) => t.positions)
			.find((p) => p.id === VOCALS);
		expect(vocals?.needed).toBe(2);
		expect(
			await db.auditLog.count({
				where: { action: "plantemplate.created_from_plan" },
			}),
		).toBe(1);
	});
});

describe("several people per position", () => {
	it("the board shows everyone, the number needed and what's still open", async () => {
		await _setPlanNeed(admin, {
			planId: "seed-plan-sunday",
			positionId: VOCALS,
			needed: "3",
		});
		await _assignPerson(admin, {
			planId: "seed-plan-sunday",
			teamPositionId: VOCALS,
			personId: "seed-person-sarah",
		});
		await expect(
			_setPlanNeed(member, {
				planId: "seed-plan-sunday",
				positionId: VOCALS,
				needed: "1",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_setPlanNeed(admin, {
				planId: "seed-plan-sunday",
				positionId: VOCALS,
				needed: "99",
			}),
		).rejects.toThrow(/0 to 50/);
		const board = await getSchedulingBoard(admin, "seed-plan-sunday");
		const v = board?.teams
			.flatMap((t) => t.positions)
			.find((p) => p.id === VOCALS);
		expect(v?.needed).toBe(3);
		expect(v?.assignments.map((a) => a.personId).sort()).toEqual([
			"seed-person-member",
			"seed-person-sarah",
		]);
		expect(v?.open).toBe(1);
		// People already on it aren't offered again.
		expect(
			[...(v?.onTeam ?? []), ...(v?.everyoneElse ?? [])].some(
				(o) => o.id === "seed-person-sarah",
			),
		).toBe(false);
	});

	it("a declined spot can be handed to someone else", async () => {
		await _respondToAssignment(admin, {
			assignmentId: "seed-assignment-vocalist",
			response: "declined",
		});
		const r = await _assignPerson(admin, {
			planId: "seed-plan-sunday",
			teamPositionId: VOCALS,
			personId: "seed-person-sarah",
			replaceId: "seed-assignment-vocalist",
		});
		expect(r).toMatchObject({ id: "seed-assignment-vocalist", replaced: true });
		const rows = await db.servicePlanAssignment.findMany({
			where: { planId: "seed-plan-sunday", teamPositionId: VOCALS },
		});
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			personId: "seed-person-sarah",
			status: "unconfirmed",
		});
	});

	it("sign-ups stop when the position has the number it needs", async () => {
		await db.ministry.update({
			where: { id: "seed-ministry-worship" },
			data: { signupsOn: true },
		});
		// A service next week, needing 2 vocalists; Mike and Sarah are on the roster.
		const startsAt = new Date(Date.now() + 6 * 86400000);
		await db.event.create({
			data: {
				id: "event-p2",
				name: "Sunday",
				eventType: "service",
				campusId: "seed-campus-main",
				startsAt,
				createdByUserId: "seed-user-admin",
			},
		});
		await db.servicePlan.create({
			data: {
				id: "p2",
				eventId: "event-p2",
				title: "Sunday",
				createdByUserId: "seed-user-admin",
				serviceTypeId: SUNDAY,
			},
		});
		await db.servicePlanNeed.create({
			data: { planId: "p2", teamPositionId: VOCALS, needed: 2 },
		});
		const people = [
			"seed-person-mike",
			"seed-person-sarah",
			"seed-person-jordan",
		];
		const users: AppUser[] = [];
		for (const [n, personId] of people.entries()) {
			await makeUser(`u-v${n}`, `v${n}@test.local`, personId);
			await db.positionVolunteer.create({
				data: { teamPositionId: VOCALS, personId },
			});
			users.push({ ...member, id: `u-v${n}`, personId });
		}
		const [mike, sarah, jordan] = users as [AppUser, AppUser, AppUser];
		await _claimOpenSpot(mike, { planId: "p2", positionId: VOCALS });
		await _claimOpenSpot(sarah, { planId: "p2", positionId: VOCALS });
		await expect(
			_claimOpenSpot(jordan, { planId: "p2", positionId: VOCALS }),
		).rejects.toBeInstanceOf(ConflictError);
		expect(
			await db.servicePlanAssignment.count({
				where: { planId: "p2", status: "confirmed" },
			}),
		).toBe(2);
	});

	it("merging two records on the same spot keeps one row", async () => {
		await _assignPerson(admin, {
			planId: "seed-plan-sunday",
			teamPositionId: VOCALS,
			personId: "seed-person-sarah",
		});
		await _mergePeople(admin, {
			keepId: "seed-person-member",
			otherId: "seed-person-sarah",
			choices: {},
		});
		const rows = await db.servicePlanAssignment.findMany({
			where: { planId: "seed-plan-sunday", teamPositionId: VOCALS },
		});
		expect(rows.map((r) => r.personId)).toEqual(["seed-person-member"]);
	});

	it("the printout lists who's serving, only for schedulers", async () => {
		await _assignPerson(admin, {
			planId: "seed-plan-sunday",
			teamPositionId: VOCALS,
			personId: "seed-person-sarah",
		});
		const teams = await getPrintTeams(admin, "seed-plan-sunday");
		const vocal = teams
			.flatMap((t) => t.positions)
			.find((p) => p.name === "Vocalist");
		expect(vocal?.people).toHaveLength(2);
		expect(vocal?.people.every((n) => n.endsWith("(?)"))).toBe(true);
		expect(await getPrintTeams(member, "seed-plan-sunday")).toEqual([]);
	});
});

describe("adding many plans at once (docs/07 § 81)", () => {
	it("adds one a week from a template and skips dates already planned", async () => {
		const { id: templateId } = await _createTemplate(editor, {
			serviceTypeId: SUNDAY,
			name: "Batch",
		});
		await _addTemplateItem(editor, {
			templateId,
			itemType: "song",
			title: "Opener",
			length: "4:00",
		});
		const input = {
			serviceTypeId: SUNDAY,
			day: "2027-02-07",
			count: 4,
			everyWeeks: 1,
			time: "10:00",
			seriesTitle: null,
			title: null,
			templateId,
		};
		const r = await _newPlans(editor, input);
		expect(r.planIds).toHaveLength(4);
		expect(r.skipped).toEqual([]);
		const plans = await db.servicePlan.findMany({
			where: { id: { in: r.planIds } },
			include: { items: true, event: { select: { startsAt: true } } },
			orderBy: { event: { startsAt: "asc" } },
		});
		expect(plans.map((p) => p.items.map((i) => i.title))).toEqual([
			["Opener"],
			["Opener"],
			["Opener"],
			["Opener"],
		]);
		const gaps = plans
			.slice(1)
			.map(
				(p, i) =>
					(p.event.startsAt.getTime() -
						(plans[i]?.event.startsAt.getTime() ?? 0)) /
					86_400_000,
			);
		expect(gaps).toEqual([7, 7, 7]);

		// Again with 6: the first 4 dates are skipped, 2 new.
		const again = await _newPlans(editor, { ...input, count: 6 });
		expect(again.planIds).toHaveLength(2);
		expect(again.skipped).toHaveLength(4);
		// A different time on the same days is a different service.
		const late = await _newPlans(editor, { ...input, time: "11:30" });
		expect(late.planIds).toHaveLength(4);
	});

	it("needs serviceplan.create and a sensible count", async () => {
		const base = {
			serviceTypeId: SUNDAY,
			day: "2027-02-07",
			everyWeeks: 1,
			time: null,
			seriesTitle: null,
			title: null,
			templateId: null,
		};
		await expect(
			_newPlans(member, { ...base, count: 2 }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(_newPlans(admin, { ...base, count: 60 })).rejects.toThrow();
		await expect(_newPlans(admin, { ...base, count: 0 })).rejects.toThrow();
	});
});
