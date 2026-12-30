// Team leaders, team options, gap alerts and team leaders scheduling from
// the members app, against a real database (docs/07 § 63).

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
import { _addVolunteer } from "../actions";
import { _removeTeamLogo, _saveTeamLook, _setTeamLogo } from "../look-actions";
import { _sendScheduleNotices } from "../notices";
import {
	declineSnapshot,
	runGapAlerts,
	sendAcceptAlert,
	sendDeclineSnapshotAlert,
	sendScheduled,
	sendServeRequestAlert,
} from "../notify";
import { getTeam, getTeamPlanBoard, searchPeopleForTeam } from "../queries";
import { _decideServeRequest } from "../requests-actions";
import {
	_addTeamLeader,
	_leadAddVolunteer,
	_leadAssign,
	_leadRemoveVolunteer,
	_leadUnassign,
	_removeTeamLeader,
	_saveTeamOptions,
} from "../team-actions";
import {
	getLeadMatrix,
	getLeadTeam,
	leaderTeams,
	myLedTeams,
} from "../team-queries";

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
const as = (id: string, personId: string): AppUser => ({
	...base,
	id,
	role: "member",
	personId,
});
const mike = as("u-mike", "seed-person-mike");
const sarah = as("u-sarah", "seed-person-sarah");
const pat = as("u-pat", "seed-person-pat");
const scheduler: AppUser = {
	...base,
	id: "u-leader",
	role: "leader",
	personId: "seed-person-jordan",
	grants: { services: "edit" },
};

const TEAM = "seed-ministry-worship";
const VOCALS = "seed-position-vocalist";
const DAY = 86400000;
const sender = async () => ({ statusCode: 201 });
const options = {
	id: TEAM,
	autoConfirm: false,
	replyTo: "schedulers" as const,
	notifyOnAccept: false,
	gapAlertDays: null,
	viewerAccess: "full_plan" as const,
};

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

let planId: string;

/** Vocals roster: Mike, Sarah, Ellie (a child). Pat leads Worship. */
beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2012-03-01T00:00:00Z") },
	});
	for (const [id, email, personId] of [
		["u-mike", "mike-t@test.local", "seed-person-mike"],
		["u-sarah", "sarah-t@test.local", "seed-person-sarah"],
		["u-pat", "pat-t@test.local", "seed-person-pat"],
		["u-leader", "leader-t@test.local", "seed-person-jordan"],
	]) {
		await db.user.create({
			data: {
				id,
				email,
				firstName: "T",
				lastName: "U",
				role: id === "u-leader" ? "leader" : "member",
				person: { connect: { id: personId } },
			},
		});
	}
	await db.positionVolunteer.deleteMany({});
	for (const p of [
		"seed-person-mike",
		"seed-person-sarah",
		"seed-person-ellie",
	]) {
		await _addVolunteer(admin, { positionId: VOCALS, personId: p });
	}
	planId = await makePlan(new Date(Date.now() + 6 * DAY));
});

afterAll(disconnectTestDb);

describe("team leaders", () => {
	it("team managers add and remove adult leaders; audited", async () => {
		await expect(
			_addTeamLeader(scheduler, { teamId: TEAM, personId: "seed-person-pat" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_addTeamLeader(admin, { teamId: TEAM, personId: "seed-person-ellie" }),
		).rejects.toBeInstanceOf(ValidationError);
		await _addTeamLeader(admin, { teamId: TEAM, personId: "seed-person-pat" });
		await _addTeamLeader(admin, { teamId: TEAM, personId: "seed-person-pat" });
		const t = await getTeam(admin, TEAM);
		expect(t?.leaders.map((l) => l.id)).toEqual(["seed-person-pat"]);
		// Leader search never offers children (docs/07 § 147).
		const kids = await searchPeopleForTeam(admin, "ellie", {
			adultsOnly: true,
		});
		expect(kids).toEqual([]);
		expect(await myLedTeams(pat)).toEqual([
			expect.objectContaining({ id: TEAM, name: expect.any(String) }),
		]);
		await _removeTeamLeader(admin, {
			teamId: TEAM,
			personId: "seed-person-pat",
		});
		expect(await myLedTeams(pat)).toEqual([]);
		expect(
			await db.auditLog.count({
				where: { action: { in: ["team.leader_added", "team.leader_removed"] } },
			}),
		).toBe(3);
	});

	it("merging people moves a team leader", async () => {
		await _addTeamLeader(admin, { teamId: TEAM, personId: "seed-person-pat" });
		await _addTeamLeader(admin, { teamId: TEAM, personId: "seed-person-mike" });
		await db.user.delete({ where: { id: "u-pat" } });
		await _mergePeople(admin, {
			keepId: "seed-person-mike",
			otherId: "seed-person-pat",
		});
		const rows = await db.teamLeader.findMany({ where: { ministryId: TEAM } });
		expect(rows.map((r) => r.personId)).toEqual(["seed-person-mike"]);
	});
});

describe("team options", () => {
	it("only team managers save them", async () => {
		await expect(
			_saveTeamOptions(scheduler, { ...options, autoConfirm: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _saveTeamOptions(admin, {
			...options,
			autoConfirm: true,
			replyTo: "leaders",
			notifyOnAccept: true,
			gapAlertDays: 3,
			viewerAccess: "team_only",
		});
		const t = await getTeam(admin, TEAM);
		expect(t).toMatchObject({
			autoConfirm: true,
			replyTo: "leaders",
			notifyOnAccept: true,
			gapAlertDays: 3,
			viewerAccess: "team_only",
		});
	});

	it("Start as Confirmed: new spots are confirmed and get a heads-up", async () => {
		await _saveTeamOptions(admin, { ...options, autoConfirm: true });
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		const row = await db.servicePlanAssignment.findUnique({
			where: { id: a.id },
		});
		expect(row?.status).toBe("confirmed");
		expect(row?.respondedAt).toBeNull();
		const sent = await sendScheduled(a.id, "https://x", sender);
		expect(sent.pushedUserIds).toEqual(["u-mike"]);
	});

	it("replies go to the team's leaders when it says so", async () => {
		await _addTeamLeader(admin, { teamId: TEAM, personId: "seed-person-pat" });
		await _saveTeamOptions(admin, {
			...options,
			replyTo: "leaders",
			notifyOnAccept: true,
		});
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await _respondToAssignment(mike, {
			assignmentId: a.id,
			response: "confirmed",
		});
		const accepted = await sendAcceptAlert(a.id, "https://x", sender);
		expect(accepted.pushedUserIds).toEqual(["u-pat"]);

		await _respondToAssignment(mike, {
			assignmentId: a.id,
			response: "declined",
		});
		const snap = await declineSnapshot(a.id);
		if (!snap) throw new Error("no snapshot");
		const told = await sendDeclineSnapshotAlert(
			snap,
			{ kind: "leader" },
			"https://x",
			sender,
		);
		expect(told.pushedUserIds).toEqual(["u-pat"]);
		expect(told.line).toContain("Mike");
	});

	it("accepts are quiet unless the team asks; schedulers hear by default", async () => {
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await _respondToAssignment(mike, {
			assignmentId: a.id,
			response: "confirmed",
		});
		expect(
			(await sendAcceptAlert(a.id, "https://x", sender)).pushedUserIds,
		).toEqual([]);
		await _saveTeamOptions(admin, { ...options, notifyOnAccept: true });
		const sent = await sendAcceptAlert(a.id, "https://x", sender);
		expect(sent.pushedUserIds).toContain("seed-user-admin");
		expect(sent.pushedUserIds).not.toContain("u-pat");
	});

	it("only their own team: volunteers see just that team's people", async () => {
		const kids = await db.teamPosition.create({
			data: {
				id: "pos-kids",
				slug: "kids-helper",
				name: "Kids Helper",
				defaultMinistryId: "seed-ministry-kids",
			},
		});
		await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-sarah",
		});
		await _assignPerson(admin, {
			planId,
			teamPositionId: kids.id,
			personId: "seed-person-pat",
		});
		// Volunteers see a spot once it's sent (docs/07 § 146).
		await _sendScheduleNotices(admin, { planIds: [planId] });
		const names = async () =>
			(await listMyAssignments(mike))
				.find((r) => r.plan.id === planId)
				?.teammates.map((t) => t.positionName)
				.sort();
		expect(await names()).toEqual(["Kids Helper", "Vocalist"]);
		await _saveTeamOptions(admin, { ...options, viewerAccess: "team_only" });
		expect(await names()).toEqual(["Vocalist"]);
	});
});

describe("gap alerts", () => {
	it("one alert per team per service with open or unanswered spots", async () => {
		await _addTeamLeader(admin, { teamId: TEAM, personId: "seed-person-pat" });
		await _saveTeamOptions(admin, {
			...options,
			replyTo: "leaders",
			gapAlertDays: 7,
		});
		await runGapAlerts(new Date(), sender);
		expect(
			await db.teamGapAlert.count({ where: { ministryId: TEAM, planId } }),
		).toBe(1);
		const again = await runGapAlerts(new Date(), sender);
		expect(again.gapAlerts).toBe(0);
	});

	it("off, or too far away → nothing", async () => {
		await runGapAlerts(new Date(), sender);
		expect(await db.teamGapAlert.count()).toBe(0);
		await _saveTeamOptions(admin, { ...options, gapAlertDays: 2 });
		await runGapAlerts(new Date(), sender);
		expect(await db.teamGapAlert.count({ where: { planId } })).toBe(0);
	});
});

describe("team leaders schedule from the members app", () => {
	beforeEach(async () => {
		await _addTeamLeader(admin, { teamId: TEAM, personId: "seed-person-pat" });
	});

	it("a leader schedules people on the roster; children never", async () => {
		const a = await _leadAssign(pat, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		expect(
			(await db.servicePlanAssignment.findUnique({ where: { id: a.id } }))
				?.status,
		).toBe("unconfirmed");
		await expect(
			_leadAssign(pat, {
				planId,
				teamPositionId: VOCALS,
				personId: "seed-person-ellie",
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_leadAssign(pat, {
				planId,
				teamPositionId: VOCALS,
				personId: "seed-person-admin",
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_leadAssign(sarah, {
				planId,
				teamPositionId: VOCALS,
				personId: "seed-person-mike",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _leadUnassign(pat, { id: a.id });
		expect(await db.servicePlanAssignment.count({ where: { id: a.id } })).toBe(
			0,
		);
	});

	it("a leader can't touch a child's spot or another team", async () => {
		const kid = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-ellie",
		});
		await expect(_leadUnassign(pat, { id: kid.id })).rejects.toBeInstanceOf(
			ValidationError,
		);
		const kids = await db.teamPosition.create({
			data: {
				id: "pos-kids",
				slug: "kids-helper",
				name: "Kids Helper",
				defaultMinistryId: "seed-ministry-kids",
			},
		});
		await expect(
			_leadAssign(pat, {
				planId,
				teamPositionId: kids.id,
				personId: "seed-person-mike",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("the grid and the service page hide children's names", async () => {
		await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-ellie",
		});
		await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		const m = await getLeadMatrix(pat, TEAM, 4);
		const cell = m?.cells[`${planId}:${VOCALS}`];
		expect(cell?.people.map((p) => p.name).sort()).toEqual([
			"Mike Thompson",
			"Youth volunteer",
		]);
		// Tap-a-name list in the grid (docs/07 § 152): adults only.
		const names = (m?.roster[VOCALS] ?? []).map((o) => o.id);
		expect(names).toContain("seed-person-sarah");
		expect(names).not.toContain("seed-person-ellie");
		expect(cell?.personIds).toContain("seed-person-mike");
		expect(m?.busy[planId]).toContain("seed-person-mike");
		await expect(getLeadMatrix(sarah, TEAM, 4)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		const board = await getTeamPlanBoard(pat, TEAM, planId);
		const vocals = board?.positions.find((p) => p.id === VOCALS);
		expect(vocals?.assignments.filter((a) => a.hidden)).toHaveLength(1);
		expect(vocals?.onTeam.map((o) => o.id)).toEqual(["seed-person-sarah"]);
		expect(board?.positions.every((p) => p.everyoneElse.length === 0)).toBe(
			true,
		);
	});
});

describe("team leaders manage their team from the members app (§ 88)", () => {
	beforeEach(async () => {
		await _addTeamLeader(admin, { teamId: TEAM, personId: "seed-person-pat" });
	});

	it("Leaders tile: staff see every team, leaders their own, others none", async () => {
		const all = await leaderTeams(admin);
		expect(all.length).toBeGreaterThan(1);
		expect((await leaderTeams(pat)).map((t) => t.id)).toEqual([TEAM]);
		expect(await leaderTeams(sarah)).toEqual([]);
	});

	it("add and remove adults on their own team only; audited", async () => {
		const m = await getLeadTeam(pat, TEAM, "mike");
		expect(m?.found.map((f) => f.id)).toContain("seed-person-mike");
		expect((await getLeadTeam(pat, TEAM, "ellie"))?.found).toEqual([]);
		await _leadAddVolunteer(pat, {
			positionId: VOCALS,
			personId: "seed-person-mike",
		});
		const after = await getLeadTeam(pat, TEAM);
		expect(after?.roster.map((r) => r.personId)).toContain("seed-person-mike");
		await expect(
			_leadAddVolunteer(pat, {
				positionId: VOCALS,
				personId: "seed-person-ellie",
			}),
		).rejects.toBeInstanceOf(NotFoundError);
		await expect(
			_leadAddVolunteer(sarah, {
				positionId: VOCALS,
				personId: "seed-person-mike",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(getLeadTeam(sarah, TEAM)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await db.teamPosition.create({
			data: {
				id: "pos-kids2",
				slug: "kids-helper-2",
				name: "Kids Helper",
				defaultMinistryId: "seed-ministry-kids",
			},
		});
		await expect(
			_leadAddVolunteer(pat, {
				positionId: "pos-kids2",
				personId: "seed-person-mike",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _leadRemoveVolunteer(pat, {
			positionId: VOCALS,
			personId: "seed-person-mike",
		});
		expect(
			await db.positionVolunteer.count({
				where: { teamPositionId: VOCALS, personId: "seed-person-mike" },
			}),
		).toBe(0);
		expect(
			await db.auditLog.count({
				where: {
					action: { in: ["team.volunteer_added", "team.volunteer_removed"] },
				},
			}),
		).toBe(2);
	});

	it("children on the roster are unnamed and only staff take them off", async () => {
		await _addVolunteer(admin, {
			positionId: VOCALS,
			personId: "seed-person-ellie",
		});
		const m = await getLeadTeam(pat, TEAM);
		const kid = m?.roster.find((r) => r.personId === "seed-person-ellie");
		expect(kid).toMatchObject({ name: "Youth volunteer", youth: true });
		await expect(
			_leadRemoveVolunteer(pat, {
				positionId: VOCALS,
				personId: "seed-person-ellie",
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("leaders accept requests for their team; not other teams; not children", async () => {
		const ask = (
			personId: string,
			ministryId: string,
			teamPositionId: string,
		) =>
			db.serveRequest.create({
				data: { personId, ministryId, teamPositionId },
				select: { id: true },
			});
		const mine = await ask("seed-person-mike", TEAM, VOCALS);
		const child = await ask("seed-person-ellie", TEAM, VOCALS);
		await db.teamPosition.create({
			data: {
				id: "pos-kids3",
				slug: "kids-helper-3",
				name: "Kids Helper",
				defaultMinistryId: "seed-ministry-kids",
			},
		});
		const other = await ask(
			"seed-person-mike",
			"seed-ministry-kids",
			"pos-kids3",
		);
		const m = await getLeadTeam(pat, TEAM);
		expect(m?.requests.map((r) => r.id)).toEqual([mine.id]);
		expect(m?.youthRequests).toBe(1);
		await expect(
			_decideServeRequest(pat, { id: other.id, approve: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_decideServeRequest(pat, { id: child.id, approve: true }),
		).rejects.toBeInstanceOf(NotFoundError);
		await expect(
			_decideServeRequest(sarah, { id: mine.id, approve: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _decideServeRequest(pat, { id: mine.id, approve: true });
		expect(
			await db.positionVolunteer.count({
				where: { teamPositionId: VOCALS, personId: "seed-person-mike" },
			}),
		).toBe(1);
		const log = await db.auditLog.findFirst({
			where: { action: "serve.request_approved", entityId: mine.id },
		});
		expect(log?.metadata).toMatchObject({ via: "team_leader" });
	});

	it("join requests alert the team's leaders with their Leaders link", async () => {
		const r = await db.serveRequest.create({
			data: {
				personId: "seed-person-mike",
				ministryId: TEAM,
				teamPositionId: VOCALS,
			},
			select: { id: true },
		});
		const patPerson = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-pat" },
			select: { email: true },
		});
		const out = await sendServeRequestAlert(r.id, "https://x", sender);
		expect(out.emails).toEqual(patPerson.email ? [patPerson.email] : []);
	});
});

describe("team look (§ 88)", () => {
	it("team managers set icon, colour and description; others can't", async () => {
		await _saveTeamLook(admin, {
			id: TEAM,
			icon: "worship",
			color: "plum",
			description: "Lead us in song",
		});
		expect(
			await db.ministry.findUnique({
				where: { id: TEAM },
				select: { icon: true, color: true, description: true },
			}),
		).toEqual({
			icon: "worship",
			color: "plum",
			description: "Lead us in song",
		});
		await expect(
			_saveTeamLook(pat, { id: TEAM, icon: "", color: "", description: "" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_saveTeamLook(admin, {
				id: TEAM,
				icon: "rocket",
				color: "",
				description: "",
			}),
		).rejects.toThrow();
	});

	it("uploads a logo (JPEG only) and replaces the old one", async () => {
		const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
		const stored: string[] = [];
		const removed: string[] = [];
		const deps = {
			store: async (k: string) => {
				stored.push(k);
			},
			remove: async (k: string) => {
				removed.push(k);
			},
			storageOn: () => true,
		};
		const a = await _setTeamLogo(admin, { teamId: TEAM, bytes: jpeg }, deps);
		const b = await _setTeamLogo(admin, { teamId: TEAM, bytes: jpeg }, deps);
		expect(stored).toEqual([a.key, b.key]);
		expect(removed).toEqual([a.key]);
		await expect(
			_setTeamLogo(
				admin,
				{ teamId: TEAM, bytes: new Uint8Array([1, 2, 3, 4]) },
				deps,
			),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_setTeamLogo(pat, { teamId: TEAM, bytes: jpeg }, deps),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_setTeamLogo(
				admin,
				{ teamId: TEAM, bytes: jpeg },
				{ ...deps, storageOn: () => false },
			),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _removeTeamLogo(admin, TEAM, deps);
		expect(removed).toEqual([a.key, b.key]);
		expect(
			(
				await db.ministry.findUnique({
					where: { id: TEAM },
					select: { iconImageKey: true },
				})
			)?.iconImageKey,
		).toBeNull();
	});
});
