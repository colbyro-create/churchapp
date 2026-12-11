// Covering spots against a real database (docs/07 § 48): the four "can't
// serve" settings, picking a replacement, sign-up sheets, and the matrix.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import {
	_assignPerson,
	_respondToAssignment,
} from "@/modules/service-planning/assignments/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addBlockout,
	_addVolunteer,
	_claimOpenSpot,
	_declineWithReplacement,
	_saveTeamSettings,
} from "../actions";
import { handleDecline, openSpotsFor, replacementChoices } from "../coverage";
import { getScheduleMatrix } from "../matrix";
import {
	declineSnapshot,
	sendDeclineSnapshotAlert,
	sendOpenSpot,
} from "../notify";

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
const ellie = as("u-ellie", "seed-person-ellie");
const leader: AppUser = {
	...base,
	id: "u-leader",
	role: "leader",
	personId: "seed-person-jordan",
	grants: { services: "edit" },
};

const TEAM = "seed-ministry-worship";
const VOCALS = "seed-position-vocalist";
const SOUND = "seed-position-sound-tech";
const DAY = 86400000;
const sender = async () => ({ statusCode: 201 });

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

const spot = (planId: string, positionId: string) =>
	db.servicePlanAssignment.findFirst({
		where: { planId, teamPositionId: positionId },
		orderBy: { createdAt: "desc" },
		select: { id: true, personId: true, status: true },
	});

let planId: string;

/** Vocals roster: Mike, Sarah, Pat, Ellie (a child). One service in 6 days. */
beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2012-03-01T00:00:00Z") },
	});
	for (const [id, email, personId] of [
		["u-mike", "mike-a@test.local", "seed-person-mike"],
		["u-sarah", "sarah-a@test.local", "seed-person-sarah"],
		["u-pat", "pat-a@test.local", "seed-person-pat"],
		["u-ellie", "ellie-a@test.local", "seed-person-ellie"],
	]) {
		await db.user.create({
			data: {
				id,
				email,
				firstName: "T",
				lastName: "U",
				role: "member",
				person: { connect: { id: personId } },
			},
		});
	}
	for (const p of [
		"seed-person-mike",
		"seed-person-sarah",
		"seed-person-pat",
		"seed-person-ellie",
	]) {
		await _addVolunteer(admin, { positionId: VOCALS, personId: p });
	}
	planId = await makePlan(new Date(Date.now() + 6 * DAY));
});

afterAll(disconnectTestDb);

const setMode = (
	declineMode: "leader" | "replacement" | "open_to_team" | "auto",
	signupsOn = false,
) => _saveTeamSettings(admin, { id: TEAM, declineMode, signupsOn });

describe("team settings", () => {
	it("only team managers change them; changes are audited", async () => {
		await expect(
			_saveTeamSettings(leader, {
				id: TEAM,
				declineMode: "auto",
				signupsOn: true,
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await setMode("auto", true);
		const t = await db.ministry.findUnique({ where: { id: TEAM } });
		expect(t?.declineMode).toBe("auto");
		expect(t?.signupsOn).toBe(true);
		expect(
			await db.auditLog.count({ where: { action: "team.settings_changed" } }),
		).toBe(1);
	});
});

describe("when someone can't serve", () => {
	it("leaders: the spot stays declined and leaders are told", async () => {
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await _respondToAssignment(mike, {
			assignmentId: a.id,
			response: "declined",
		});
		expect((await spot(planId, VOCALS))?.status).toBe("declined");
		const snap = await declineSnapshot(a.id);
		if (!snap) throw new Error("no snapshot");
		const out = await sendDeclineSnapshotAlert(
			snap,
			{ kind: "leader" },
			"https://x",
			sender,
		);
		expect(out.line).toContain("Please schedule someone else.");
	});

	it("auto: asks the free person who has served least", async () => {
		await setMode("auto");
		// Sarah is blocked out; Pat is free; Ellie is a child (never auto-asked).
		const day = new Date(Date.now() + 6 * DAY).toLocaleDateString("en-CA", {
			timeZone: "America/Chicago",
		});
		await _addBlockout(sarah, { startsOn: day, endsOn: day });
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await db.servicePlanAssignment.update({
			where: { id: a.id },
			data: { status: "declined" },
		});
		const outcome = await handleDecline(a.id, "u-mike");
		expect(outcome).toEqual({ kind: "auto", coverName: "Pat N." });
		const now = await spot(planId, VOCALS);
		expect(now).toMatchObject({
			personId: "seed-person-pat",
			status: "unconfirmed",
		});
		expect(
			await db.auditLog.count({
				where: { action: "serviceplan.assignment_auto_asked" },
			}),
		).toBe(1);
	});

	it("auto: nobody free → leaders schedule", async () => {
		await setMode("auto");
		await db.positionVolunteer.deleteMany({
			where: { personId: { in: ["seed-person-sarah", "seed-person-pat"] } },
		});
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await db.servicePlanAssignment.update({
			where: { id: a.id },
			data: { status: "declined" },
		});
		expect(await handleDecline(a.id, "u-mike")).toEqual({
			kind: "auto",
			coverName: null,
		});
		expect((await spot(planId, VOCALS))?.status).toBe("declined");
	});

	it("open to the team: asks free adults, first to take it gets it", async () => {
		await setMode("open_to_team");
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await db.servicePlanAssignment.update({
			where: { id: a.id },
			data: { status: "declined" },
		});
		expect(await handleDecline(a.id, "u-mike")).toEqual({
			kind: "open_to_team",
			asked: 2,
		});
		const sent = await sendOpenSpot(
			{ planTitle: "Sunday Service", positionName: "Vocalist", when: "Sun" },
			["seed-person-sarah", "seed-person-pat"],
			"https://x",
			sender,
		);
		expect(sent.pushedUserIds.sort()).toEqual(["u-pat", "u-sarah"]);

		// Sarah and Pat both see it; the child doesn't.
		expect(
			(await openSpotsFor("seed-person-sarah")).map((s) => s.positionId),
		).toEqual([VOCALS]);
		expect(await openSpotsFor("seed-person-ellie")).toEqual([]);

		await _claimOpenSpot(sarah, { planId, positionId: VOCALS });
		expect(await spot(planId, VOCALS)).toMatchObject({
			personId: "seed-person-sarah",
			status: "confirmed",
		});
		await expect(
			_claimOpenSpot(pat, { planId, positionId: VOCALS }),
		).rejects.toBeInstanceOf(ConflictError);
		expect(await openSpotsFor("seed-person-pat")).toEqual([]);
	});
});

describe("picking a replacement", () => {
	it("offers free adult teammates and hands the spot over", async () => {
		await setMode("replacement");
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		// Pat is already on Sound Tech that day.
		await _assignPerson(admin, {
			planId,
			teamPositionId: SOUND,
			personId: "seed-person-pat",
		});
		const options = await replacementChoices(a.id, "seed-person-mike");
		expect(options?.choices.map((c) => c.name)).toEqual(["Sarah T."]);

		await expect(
			_declineWithReplacement(mike, {
				assignmentId: a.id,
				replacementPersonId: "seed-person-pat",
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_declineWithReplacement(sarah, {
				assignmentId: a.id,
				replacementPersonId: "seed-person-sarah",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);

		await _declineWithReplacement(mike, {
			assignmentId: a.id,
			replacementPersonId: "seed-person-sarah",
		});
		expect(await spot(planId, VOCALS)).toMatchObject({
			personId: "seed-person-sarah",
			status: "unconfirmed",
		});
	});

	it("declining without a pick leaves the spot for leaders", async () => {
		await setMode("replacement");
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await _declineWithReplacement(mike, { assignmentId: a.id });
		expect(await spot(planId, VOCALS)).toMatchObject({
			personId: "seed-person-mike",
			status: "declined",
		});
	});

	it("isn't offered on other teams", async () => {
		const a = await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		expect(
			(await replacementChoices(a.id, "seed-person-mike"))?.choices,
		).toEqual([]);
		await expect(
			_declineWithReplacement(mike, {
				assignmentId: a.id,
				replacementPersonId: "seed-person-sarah",
			}),
		).rejects.toBeInstanceOf(ValidationError);
	});
});

describe("sign-up sheets", () => {
	it("roster adults take open spots on teams that allow it", async () => {
		// Off: nothing open to take.
		expect(await openSpotsFor("seed-person-mike")).toEqual([]);
		await expect(
			_claimOpenSpot(mike, { planId, positionId: VOCALS }),
		).rejects.toBeInstanceOf(ValidationError);

		await setMode("leader", true);
		expect(
			(await openSpotsFor("seed-person-mike")).map((s) => s.positionId),
		).toEqual([VOCALS]);
		// Not on the Sound Tech roster.
		await expect(
			_claimOpenSpot(mike, { planId, positionId: SOUND }),
		).rejects.toBeInstanceOf(ValidationError);
		// Children don't sign themselves up.
		await expect(
			_claimOpenSpot(ellie, { planId, positionId: VOCALS }),
		).rejects.toBeInstanceOf(ValidationError);

		await _claimOpenSpot(mike, { planId, positionId: VOCALS });
		expect(await spot(planId, VOCALS)).toMatchObject({
			personId: "seed-person-mike",
			status: "confirmed",
		});
		await expect(
			_claimOpenSpot(sarah, { planId, positionId: VOCALS }),
		).rejects.toBeInstanceOf(ConflictError);
		expect(
			await db.auditLog.count({
				where: { action: "serviceplan.assignment_claimed" },
			}),
		).toBe(1);
	});

	it("not on days you're blocked out", async () => {
		await setMode("leader", true);
		const day = new Date(Date.now() + 6 * DAY).toLocaleDateString("en-CA", {
			timeZone: "America/Chicago",
		});
		await _addBlockout(mike, { startsOn: day, endsOn: day });
		expect(await openSpotsFor("seed-person-mike")).toEqual([]);
		await expect(
			_claimOpenSpot(mike, { planId, positionId: VOCALS }),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("two people at once: only one gets it", async () => {
		await setMode("leader", true);
		const results = await Promise.allSettled([
			_claimOpenSpot(mike, { planId, positionId: VOCALS }),
			_claimOpenSpot(sarah, { planId, positionId: VOCALS }),
		]);
		expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
		const failed = results.find(
			(r) => r.status === "rejected",
		) as PromiseRejectedResult;
		expect(failed.reason).toBeInstanceOf(ConflictError);
	});
});

describe("several weeks at once", () => {
	it("shows who's where; children hidden from leaders", async () => {
		await makePlan(new Date(Date.now() + 13 * DAY), "plan-y");
		await _assignPerson(admin, {
			planId,
			teamPositionId: VOCALS,
			personId: "seed-person-mike",
		});
		await _assignPerson(admin, {
			planId: "plan-y",
			teamPositionId: VOCALS,
			personId: "seed-person-ellie",
		});
		const pick = {
			typeId: null,
			month: "2026-01",
			planIds: [planId, "plan-y"],
		};
		const m = await getScheduleMatrix(leader, pick);
		const ids = m.plans.map((p) => p.id);
		const row = m.teams
			.flatMap((t) => t.positions)
			.find((p) => p.id === VOCALS);
		expect(row?.cells[ids.indexOf(planId)]).toMatchObject({
			needed: 1,
			open: 0,
			people: [{ status: "unconfirmed", name: "Mike T.", visible: true }],
		});
		expect(row?.cells[ids.indexOf("plan-y")]?.people[0]?.name).toBe(
			"Someone (hidden)",
		);
		const forAdmin = await getScheduleMatrix(admin, pick);
		const adminRow = forAdmin.teams
			.flatMap((t) => t.positions)
			.find((p) => p.id === VOCALS);
		expect(adminRow?.cells[ids.indexOf("plan-y")]?.people[0]?.name).toBe(
			"Ellie T.",
		);
		await expect(getScheduleMatrix(mike, pick)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});
});
