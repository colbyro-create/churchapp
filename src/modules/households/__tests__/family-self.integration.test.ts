// Family self-service (docs/07 § 119) against a real database: own
// household on first need, invite links, joining, the optional staff OK.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createMyRecord } from "@/modules/people/self-record";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addMyChild,
	_cancelFamilyInvite,
	_createFamilyInvite,
	_decideFamilyRequest,
	_ensureMyHousehold,
	_joinFamily,
	_joinFamilyAsNew,
	_setFamilyApproval,
	getFamilyInvite,
} from "../family-self";

const base = {
	clerkId: null,
	firstName: "M",
	lastName: "M",
	email: "member@dev.local",
	campusId: "seed-campus-main",
};
// Real user row (for the audit log), acting as the given person.
const as = (personId: string | null, id = "seed-user-member"): AppUser => ({
	...base,
	id,
	role: "member",
	personId,
});
const mike = as("seed-person-mike");
const pat = as("seed-person-pat");
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const THOMPSON = "seed-household-thompson";

async function newUser(id: string): Promise<AppUser> {
	await db.user.create({
		data: {
			id,
			email: `${id}@test.local`,
			firstName: "",
			lastName: "",
			role: "member",
		},
	});
	return {
		...as(null, id),
		email: `${id}@test.local`,
		firstName: "",
		lastName: "",
	};
}

async function roleIn(householdId: string, personId: string) {
	return (
		await db.householdMember.findFirst({ where: { householdId, personId } })
	)?.role;
}

beforeEach(async () => {
	await resetTestDb();
});
afterAll(disconnectTestDb);

describe("your own household", () => {
	it("is made on first need with you as head, once", async () => {
		const id = await _ensureMyHousehold(pat);
		expect(await _ensureMyHousehold(pat)).toBe(id);
		const h = await db.household.findUniqueOrThrow({ where: { id } });
		expect(h.name).toBe("Nguyen Household");
		expect(await roleIn(id, "seed-person-pat")).toBe("head");
	});

	it("comes with a new profile", async () => {
		const u = await newUser("u-newbie");
		const personId = await _createMyRecord(
			u,
			{ firstName: "Robin", lastName: "Lake" },
			"test",
		);
		const p = await db.person.findUniqueOrThrow({ where: { id: personId } });
		expect(p.householdId).not.toBeNull();
		expect(await roleIn(p.householdId as string, personId)).toBe("head");
	});

	it("isn't for children", async () => {
		await db.person.update({
			where: { id: "seed-person-pat" },
			data: { birthdate: new Date("2015-01-01T00:00:00Z") },
		});
		await expect(_ensureMyHousehold(pat)).rejects.toBeInstanceOf(
			ValidationError,
		);
	});

	it("a parent with no household can add a child straight away", async () => {
		const r = await _addMyChild(pat, { firstName: "Kim", lastName: "Nguyen" });
		expect(r.status).toBe("added");
		const kid = await db.person.findUniqueOrThrow({ where: { id: r.id } });
		expect(await roleIn(kid.householdId as string, r.id)).toBe("child");
	});
});

describe("invite links", () => {
	it("a spouse invite becomes 'adult' when there's already a spouse; single use", async () => {
		const inv = await _createFamilyInvite(mike, { role: "spouse" });
		expect((await getFamilyInvite(inv.code))?.state).toBe("open");
		expect(await _joinFamily(pat, { code: inv.code })).toEqual({
			status: "joined",
		});
		expect(await roleIn(THOMPSON, "seed-person-pat")).toBe("adult");
		expect((await getFamilyInvite(inv.code))?.state).toBe("used");
		const other = await newUser("u-other");
		await expect(
			_joinFamilyAsNew(other, {
				code: inv.code,
				firstName: "A",
				lastName: "B",
				adult: "on",
			}),
		).rejects.toBeInstanceOf(ConflictError);
	});

	it("only household grown-ups make or cancel invites", async () => {
		const inv = await _createFamilyInvite(mike, { role: "adult" });
		await expect(
			_cancelFamilyInvite(pat, { inviteId: inv.id }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _cancelFamilyInvite(as("seed-person-sarah"), { inviteId: inv.id });
		await expect(_joinFamily(pat, { code: inv.code })).rejects.toThrow(
			/cancelled/,
		);
	});

	it("expired invites don't work", async () => {
		const inv = await _createFamilyInvite(mike, { role: "adult" });
		const later = new Date(Date.now() + 15 * 86_400_000);
		await expect(_joinFamily(pat, { code: inv.code }, later)).rejects.toThrow(
			/run out/,
		);
	});

	it("children come along when the joiner is the last grown-up; the old household closes", async () => {
		const kid = await _addMyChild(pat, {
			firstName: "Kim",
			lastName: "Nguyen",
		});
		const oldId = (
			await db.person.findUniqueOrThrow({ where: { id: "seed-person-pat" } })
		).householdId as string;
		const inv = await _createFamilyInvite(mike, { role: "adult" });
		await _joinFamily(pat, { code: inv.code });
		expect(await roleIn(THOMPSON, kid.id)).toBe("child");
		const old = await db.household.findUniqueOrThrow({ where: { id: oldId } });
		expect(old.deletedAt).not.toBeNull();
	});

	it("a grown-up leaving keeps the children with the one who stays", async () => {
		// Pat makes a household and invites "Sam" (new account), they add a kid,
		// then Sam leaves for the Thompsons — kid stays with Pat.
		const patInv = await _createFamilyInvite(pat, { role: "spouse" });
		const sam = await newUser("u-sam");
		const { personId: samId } = await _joinFamilyAsNew(sam, {
			code: patInv.code,
			firstName: "Sam",
			lastName: "Nguyen",
			adult: "on",
		});
		const patHome = (
			await db.person.findUniqueOrThrow({ where: { id: "seed-person-pat" } })
		).householdId as string;
		expect(await roleIn(patHome, samId)).toBe("spouse");
		const kid = await _addMyChild(pat, {
			firstName: "Kim",
			lastName: "Nguyen",
		});
		const inv = await _createFamilyInvite(mike, { role: "adult" });
		await _joinFamily({ ...sam, personId: samId }, { code: inv.code });
		expect(await roleIn(patHome, kid.id)).toBe("child");
		expect(await roleIn(THOMPSON, samId)).toBe("adult");
	});

	it("no record yet: ties the account to the household's unlinked grown-up with that name", async () => {
		const inv = await _createFamilyInvite(mike, { role: "spouse" });
		const u = await newUser("u-sarah");
		const r = await _joinFamilyAsNew(u, {
			code: inv.code,
			firstName: "sarah",
			lastName: "THOMPSON",
			adult: "on",
		});
		expect(r).toEqual({ status: "joined", personId: "seed-person-sarah" });
		const sarah = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-sarah" },
		});
		expect(sarah.userId).toBe("u-sarah");
		expect(await db.person.count({ where: { userId: "u-sarah" } })).toBe(1);
	});

	it("minors can't join with an invite", async () => {
		await db.person.update({
			where: { id: "seed-person-pat" },
			data: { birthdate: new Date("2015-01-01T00:00:00Z") },
		});
		const inv = await _createFamilyInvite(mike, { role: "adult" });
		await expect(_joinFamily(pat, { code: inv.code })).rejects.toBeInstanceOf(
			ValidationError,
		);
	});
});

describe("Family changes need staff OK", () => {
	beforeEach(async () => {
		await _setFamilyApproval(admin, { on: true });
	});

	it("only admins + staff can switch it", async () => {
		await expect(
			_setFamilyApproval(mike, { on: false }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("a join waits, then goes in when approved", async () => {
		const inv = await _createFamilyInvite(mike, { role: "adult" });
		expect(await _joinFamily(pat, { code: inv.code })).toEqual({
			status: "waiting",
		});
		expect(await roleIn(THOMPSON, "seed-person-pat")).toBeUndefined();
		const req = await db.householdRequest.findFirstOrThrow({
			where: { decidedAt: null },
		});
		await expect(
			_decideFamilyRequest(mike, { id: req.id, approve: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _decideFamilyRequest(admin, { id: req.id, approve: true });
		expect(await roleIn(THOMPSON, "seed-person-pat")).toBe("adult");
	});

	it("a new child waits; declining makes no record", async () => {
		const before = await db.person.count();
		const r = await _addMyChild(mike, {
			householdId: THOMPSON,
			firstName: "Leo",
			lastName: "Thompson",
			birthdate: "2020-05-05",
		});
		expect(r.status).toBe("waiting");
		await _decideFamilyRequest(admin, { id: r.id, approve: false });
		expect(await db.person.count()).toBe(before);
	});

	it("an approved child is made in the household", async () => {
		const r = await _addMyChild(mike, {
			householdId: THOMPSON,
			firstName: "Leo",
			lastName: "Thompson",
		});
		await _decideFamilyRequest(admin, { id: r.id, approve: true });
		const leo = await db.person.findFirstOrThrow({
			where: { firstName: "Leo" },
		});
		expect(await roleIn(THOMPSON, leo.id)).toBe("child");
	});
});
