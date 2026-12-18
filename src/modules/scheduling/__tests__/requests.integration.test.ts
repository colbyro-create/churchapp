// Asking to join a serve team, approving, "how often" for yourself and
// "Accept all" against a real database (docs/07 § 61).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _mergePeople } from "@/modules/people-merge/merge";
import { _assignPerson } from "@/modules/service-planning/assignments/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { sendServeDecision, sendServeRequestAlert } from "../notify";
import {
	_acceptAllMine,
	_decideServeRequest,
	_requestToServe,
	_requestToServeAsNewPerson,
	_setMyServingFrequency,
	_withdrawServeRequest,
} from "../requests-actions";
import {
	countPendingServeRequests,
	getMyServeOverview,
	listPendingServeRequests,
} from "../requests-queries";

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
const as = (id: string, personId: string | null): AppUser => ({
	...base,
	id,
	role: "member",
	personId,
});
const pat = as("u-pat", "seed-person-pat");
const sarah = as("u-sarah", "seed-person-sarah");
const ellie = as("u-ellie", "seed-person-ellie");
const nobody = as("u-nobody", null);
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
const sender = async () => ({ statusCode: 201 });

beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2012-03-01T00:00:00Z") },
	});
	for (const [id, email, personId] of [
		["u-pat", "pat-r@test.local", "seed-person-pat"],
		["u-sarah", "sarah-r@test.local", "seed-person-sarah"],
		["u-ellie", "ellie-r@test.local", "seed-person-ellie"],
		["u-leader", "leader-r@test.local", "seed-person-jordan"],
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
});

afterAll(disconnectTestDb);

describe("asking to join", () => {
	it("an adult asks; the leader sees it, and the members app shows Waiting", async () => {
		const r = await _requestToServe(pat, {
			positionId: VOCALS,
			note: "I sang in choir for years",
		});
		expect(r.created).toBe(true);
		const rows = await listPendingServeRequests(leader);
		expect(rows).toEqual([
			expect.objectContaining({
				personId: "seed-person-pat",
				teamId: TEAM,
				positionName: "Vocalist",
				note: "I sang in choir for years",
			}),
		]);
		expect(await countPendingServeRequests(leader)).toBe(1);
		expect(await countPendingServeRequests(pat)).toBe(0);
		const mine = await getMyServeOverview(pat);
		const vocals = mine.teams
			.flatMap((t) => t.positions)
			.find((p) => p.id === VOCALS);
		expect(vocals?.state).toBe("pending");
		expect(
			await db.auditLog.count({ where: { action: "serve.requested" } }),
		).toBe(1);
	});

	it("asking twice keeps one request", async () => {
		await _requestToServe(pat, { positionId: VOCALS });
		const again = await _requestToServe(pat, { positionId: VOCALS });
		expect(again.created).toBe(false);
		expect(await db.serveRequest.count()).toBe(1);
	});

	it("someone already on the roster can't ask", async () => {
		await db.positionVolunteer.create({
			data: { teamPositionId: VOCALS, personId: "seed-person-pat" },
		});
		await expect(_requestToServe(pat, { positionId: VOCALS })).rejects.toThrow(
			ConflictError,
		);
	});

	it("children and people without a record can't ask", async () => {
		await expect(
			_requestToServe(ellie, { positionId: VOCALS }),
		).rejects.toThrow(ValidationError);
		await expect(
			_requestToServe(nobody, { positionId: VOCALS }),
		).rejects.toThrow(ForbiddenError);
		expect((await getMyServeOverview(ellie)).canAsk).toBe(false);
	});

	it("a team that turned asking off is shown without asking, and refuses", async () => {
		await db.ministry.update({
			where: { id: TEAM },
			data: { acceptsRequests: false },
		});
		const mine = await getMyServeOverview(pat);
		expect(mine.teams.find((t) => t.id === TEAM)?.acceptsRequests).toBe(false);
		await expect(_requestToServe(pat, { positionId: VOCALS })).rejects.toThrow(
			NotFoundError,
		);
	});

	it("a team hidden from the members app isn't listed and refuses asks (§ 107)", async () => {
		await db.ministry.update({
			where: { id: TEAM },
			data: { showInApp: false },
		});
		const mine = await getMyServeOverview(pat);
		expect(mine.teams.find((t) => t.id === TEAM)).toBeUndefined();
		await expect(_requestToServe(pat, { positionId: VOCALS })).rejects.toThrow(
			NotFoundError,
		);
	});

	it("caps open requests per person", async () => {
		const extra = await db.teamPosition.findMany({
			where: { defaultMinistryId: TEAM, isActive: true },
			select: { id: true },
		});
		const ids = extra.map((p) => p.id);
		for (let i = ids.length; i < 6; i++) {
			const p = await db.teamPosition.create({
				data: {
					name: `Extra ${i}`,
					defaultMinistryId: TEAM,
					slug: `extra-${i}`,
				},
				select: { id: true },
			});
			ids.push(p.id);
		}
		for (const positionId of ids.slice(0, 5))
			await _requestToServe(pat, { positionId });
		await expect(_requestToServe(pat, { positionId: ids[5] })).rejects.toThrow(
			ValidationError,
		);
	});

	it("only the person who asked can withdraw", async () => {
		const r = await _requestToServe(pat, { positionId: VOCALS });
		await expect(_withdrawServeRequest(sarah, { id: r.id })).rejects.toThrow(
			NotFoundError,
		);
		await _withdrawServeRequest(pat, { id: r.id });
		expect(
			(await db.serveRequest.findUniqueOrThrow({ where: { id: r.id } })).status,
		).toBe("withdrawn");
		expect(await listPendingServeRequests(leader)).toEqual([]);
	});
});

describe("approving and declining", () => {
	it("approve adds them to the roster, audits, and tells them", async () => {
		const r = await _requestToServe(pat, { positionId: VOCALS });
		await _decideServeRequest(leader, { id: r.id, approve: true });
		expect(
			await db.positionVolunteer.count({
				where: { teamPositionId: VOCALS, personId: "seed-person-pat" },
			}),
		).toBe(1);
		expect(
			await db.auditLog.count({
				where: { action: "serve.request_approved" },
			}),
		).toBe(1);
		const out = await sendServeDecision(r.id, "https://x", sender);
		expect(out.pushedUserIds).toEqual(["u-pat"]);
		const mine = await getMyServeOverview(pat);
		expect(
			mine.teams.flatMap((t) => t.positions).find((p) => p.id === VOCALS)
				?.state,
		).toBe("on_team");
		// Can't decide twice.
		await expect(
			_decideServeRequest(leader, { id: r.id, approve: false }),
		).rejects.toThrow(NotFoundError);
	});

	it("decline leaves the roster alone", async () => {
		const r = await _requestToServe(pat, { positionId: SOUND });
		await _decideServeRequest(admin, { id: r.id, approve: false });
		expect(await db.positionVolunteer.count()).toBe(0);
		expect(
			(await db.serveRequest.findUniqueOrThrow({ where: { id: r.id } })).status,
		).toBe("declined");
	});

	it("members can't approve", async () => {
		const r = await _requestToServe(pat, { positionId: VOCALS });
		await expect(
			_decideServeRequest(sarah, { id: r.id, approve: true }),
		).rejects.toThrow(ForbiddenError);
		await expect(listPendingServeRequests(sarah)).rejects.toThrow(
			ForbiddenError,
		);
	});

	it("schedulers are told, never the person who asked", async () => {
		const r = await _requestToServe(pat, { positionId: VOCALS });
		const out = await sendServeRequestAlert(r.id, "https://x", sender);
		expect(out.pushedUserIds).toContain("seed-user-admin");
		expect(out.pushedUserIds).not.toContain("u-pat");
	});
});

describe("for yourself", () => {
	it("sets your own how often", async () => {
		await _setMyServingFrequency(pat, { maxPerMonth: 2 });
		await _setMyServingFrequency(pat, { maxPerMonth: 1 });
		expect(
			await db.servingPreference.findUnique({
				where: { personId: "seed-person-pat" },
			}),
		).toEqual(expect.objectContaining({ maxPerMonth: 1 }));
		await _setMyServingFrequency(pat, { maxPerMonth: null });
		expect(
			(
				await db.servingPreference.findUniqueOrThrow({
					where: { personId: "seed-person-pat" },
				})
			).maxPerMonth,
		).toBeNull();
		await expect(
			_setMyServingFrequency(nobody, { maxPerMonth: 1 }),
		).rejects.toThrow(ForbiddenError);
	});

	it("Accept all confirms only your upcoming unconfirmed spots", async () => {
		for (const [id, days] of [
			["plan-a", 5],
			["plan-b", 12],
			["plan-old", -3],
		] as const) {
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
			await _assignPerson(admin, {
				planId: id,
				teamPositionId: VOCALS,
				personId: "seed-person-pat",
			});
		}
		await _assignPerson(admin, {
			planId: "plan-a",
			teamPositionId: SOUND,
			personId: "seed-person-sarah",
		});
		expect(await _acceptAllMine(pat)).toEqual({ accepted: 2 });
		const rows = await db.servicePlanAssignment.findMany({
			where: { planId: { in: ["plan-a", "plan-b", "plan-old"] } },
			select: { planId: true, personId: true, status: true },
		});
		const st = (plan: string, person: string) =>
			rows.find((r) => r.planId === plan && r.personId === person)?.status;
		expect(st("plan-a", "seed-person-pat")).toBe("confirmed");
		expect(st("plan-b", "seed-person-pat")).toBe("confirmed");
		expect(st("plan-old", "seed-person-pat")).toBe("unconfirmed");
		expect(st("plan-a", "seed-person-sarah")).toBe("unconfirmed");
	});
});

it("merging people moves their requests", async () => {
	await _requestToServe(pat, { positionId: VOCALS });
	await _mergePeople(admin, {
		keepId: "seed-person-mike",
		otherId: "seed-person-pat",
	});
	expect(await db.serveRequest.findMany()).toEqual([
		expect.objectContaining({ personId: "seed-person-mike" }),
	]);
});

describe("asking with no church record yet (docs/07 § 91)", () => {
	const fresh: AppUser = {
		...base,
		id: "u-fresh",
		role: "member",
		personId: null,
		firstName: "Casey",
		lastName: "Lane",
		email: "casey@test.local",
	};
	beforeEach(async () => {
		await db.user.create({
			data: {
				id: "u-fresh",
				email: "casey@test.local",
				firstName: "Casey",
				lastName: "Lane",
				role: "member",
			},
		});
	});

	it("sees the teams and can ask; one tap makes a Visitor record + request", async () => {
		const o = await getMyServeOverview(fresh);
		expect(o.canAsk).toBe(true);
		expect(o.teams.length).toBeGreaterThan(0);

		const r = await _requestToServeAsNewPerson(fresh, {
			positionId: VOCALS,
			firstName: "Casey",
			lastName: "Lane",
		});
		expect(r.created).toBe(true);
		const person = await db.person.findFirstOrThrow({
			where: { userId: "u-fresh" },
			select: { id: true, firstName: true, email: true },
		});
		expect(person).toMatchObject({
			firstName: "Casey",
			email: "casey@test.local",
		});
		const req = await db.serveRequest.findFirstOrThrow({
			where: { personId: person.id },
		});
		expect(req.status).toBe("pending");
	});

	it("can't be used once the account has a record", async () => {
		await expect(
			_requestToServeAsNewPerson(pat, {
				positionId: VOCALS,
				firstName: "P",
				lastName: "Q",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("asking for someone in your family (docs/07 § 92)", () => {
	it("a grown-up asks for their spouse; not for a child or a stranger", async () => {
		// Sarah (spouse in Mike's household) asks for Mike.
		const r = await _requestToServe(sarah, {
			positionId: VOCALS,
			personId: "seed-person-mike",
		});
		expect(r.created).toBe(true);
		const req = await db.serveRequest.findUniqueOrThrow({
			where: { id: r.id },
		});
		expect(req.personId).toBe("seed-person-mike");
		const log = await db.auditLog.findFirstOrThrow({
			where: { action: "serve.requested", entityId: r.id },
		});
		expect(log.actorUserId).toBe("u-sarah");

		await expect(
			_requestToServe(sarah, {
				positionId: VOCALS,
				personId: "seed-person-ellie",
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_requestToServe(pat, {
				positionId: VOCALS,
				personId: "seed-person-mike",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});
