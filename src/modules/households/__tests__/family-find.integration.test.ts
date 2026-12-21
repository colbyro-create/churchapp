// Add spouse by name (docs/07 § 120) against a real database.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_answerFamilyRequest,
	_findAdultsWithAccounts,
	_sendFamilyRequest,
	countFamilyRequestsForMe,
	listFamilyRequestsForMe,
} from "../family-find";
import { FAMILY_SEARCHES_PER_HOUR } from "../family-rules";
import { _joinFamily } from "../family-self";
import { listOpenFamilyInvites } from "../family-self-queries";

const base = {
	clerkId: null,
	firstName: "Dev",
	lastName: "Member",
	email: "member@dev.local",
	campusId: "seed-campus-main",
	role: "member" as const,
};
const me: AppUser = {
	...base,
	id: "seed-user-member",
	personId: "seed-person-member",
};

/** A person with (or without) an app account. */
async function person(
	id: string,
	firstName: string,
	lastName: string,
	opts: { account?: boolean; birthdate?: Date } = {},
): Promise<AppUser> {
	const userId = opts.account === false ? null : `user-${id}`;
	if (userId)
		await db.user.create({
			data: {
				id: userId,
				email: `${id}@test.local`,
				firstName,
				lastName,
				role: "member",
			},
		});
	await db.person.create({
		data: {
			id,
			userId,
			firstName,
			lastName,
			campusId: "seed-campus-main",
			birthdate: opts.birthdate ?? null,
			email: `${id}@test.local`,
		},
	});
	return { ...base, id: userId ?? "none", firstName, lastName, personId: id };
}

const tenYearsAgo = () => {
	const d = new Date();
	d.setFullYear(d.getFullYear() - 10);
	return d;
};

let lauren: AppUser;

beforeEach(async () => {
	await resetTestDb();
	lauren = await person("p-lauren", "Lauren", "Ortiz");
	await person("p-laura-kid", "Laura", "Kid", { birthdate: tenYearsAgo() });
	await person("p-lauren-noacct", "Lauren", "Nobody", { account: false });
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("_findAdultsWithAccounts", () => {
	it("shows only grown-ups with accounts, as first name + last initial", async () => {
		const r = await _findAdultsWithAccounts(me, { q: "lau" });
		expect(r.status).toBe("ok");
		if (r.status !== "ok") return;
		expect(r.results).toEqual([
			{ personId: "p-lauren", label: "Lauren O.", pending: false },
		]);
		// Nothing else about them leaks out.
		expect(Object.keys(r.results[0] ?? {}).sort()).toEqual([
			"label",
			"pending",
			"personId",
		]);
	});

	it("needs 3 letters of a first name; a last name alone finds nobody", async () => {
		expect((await _findAdultsWithAccounts(me, { q: "la" })).status).toBe(
			"short",
		);
		const r = await _findAdultsWithAccounts(me, { q: "Ortiz" });
		expect(r.status === "ok" && r.results.length).toBe(0);
	});

	it("narrows by last name", async () => {
		await person("p-lauren2", "Lauren", "Smith");
		const r = await _findAdultsWithAccounts(me, { q: "Lauren Sm" });
		expect(r.status === "ok" && r.results.map((x) => x.label)).toEqual([
			"Lauren S.",
		]);
	});

	it("stops after too many searches in an hour", async () => {
		await db.familySearch.createMany({
			data: Array.from({ length: FAMILY_SEARCHES_PER_HOUR }, () => ({
				userId: me.id,
			})),
		});
		expect((await _findAdultsWithAccounts(me, { q: "lauren" })).status).toBe(
			"limited",
		);
	});

	it("refuses an account with no record", async () => {
		await expect(
			_findAdultsWithAccounts({ ...me, personId: null }, { q: "lauren" }),
		).rejects.toThrow();
	});
});

describe("requests", () => {
	it("Add sends a request; nobody moves until they accept", async () => {
		const sent = await _sendFamilyRequest(me, {
			personId: "p-lauren",
			role: "spouse",
		});
		expect(sent.label).toBe("Lauren O.");
		const myHousehold = (
			await db.person.findUniqueOrThrow({ where: { id: "seed-person-member" } })
		).householdId as string;
		expect(myHousehold).toBeTruthy();
		const laurenRow = await db.person.findUniqueOrThrow({
			where: { id: "p-lauren" },
		});
		expect(laurenRow.householdId).toBeNull();

		const mine = await listOpenFamilyInvites(myHousehold);
		expect(mine[0]?.invitedLabel).toBe("Lauren O.");

		expect(await countFamilyRequestsForMe(lauren)).toBe(1);
		const forHer = await listFamilyRequestsForMe(lauren);
		expect(forHer).toHaveLength(1);
		expect(forHer[0]).toMatchObject({ from: "Dev Member", role: "spouse" });

		// The search now shows "Asked".
		const r = await _findAdultsWithAccounts(me, { q: "lauren" });
		expect(r.status === "ok" && r.results[0]?.pending).toBe(true);

		await expect(
			_sendFamilyRequest(me, { personId: "p-lauren", role: "spouse" }),
		).rejects.toThrow(ConflictError);

		const res = await _answerFamilyRequest(lauren, {
			inviteId: forHer[0]?.id,
			accept: true,
		});
		expect(res.status).toBe("joined");
		const member = await db.householdMember.findFirst({
			where: { householdId: myHousehold, personId: "p-lauren" },
		});
		expect(member?.role).toBe("spouse");
		expect(await countFamilyRequestsForMe(lauren)).toBe(0);
	});

	it("No thanks cancels it and moves nobody", async () => {
		await _sendFamilyRequest(me, { personId: "p-lauren", role: "spouse" });
		const [req] = await listFamilyRequestsForMe(lauren);
		const res = await _answerFamilyRequest(lauren, {
			inviteId: req?.id,
			accept: false,
		});
		expect(res.status).toBe("declined");
		expect(
			(await db.person.findUniqueOrThrow({ where: { id: "p-lauren" } }))
				.householdId,
		).toBeNull();
		expect(await listFamilyRequestsForMe(lauren)).toHaveLength(0);
	});

	it("only the person asked can accept", async () => {
		await _sendFamilyRequest(me, { personId: "p-lauren", role: "spouse" });
		const inv = await db.householdInvite.findFirstOrThrow({
			where: { invitedPersonId: "p-lauren" },
		});
		const other = await person("p-other", "Olive", "Other");
		await expect(
			_answerFamilyRequest(other, { inviteId: inv.id, accept: true }),
		).rejects.toThrow(NotFoundError);
		// Even with the code itself.
		await expect(_joinFamily(other, { code: inv.code })).rejects.toThrow(
			NotFoundError,
		);
	});

	it("children and people without accounts can't be asked", async () => {
		await expect(
			_sendFamilyRequest(me, { personId: "p-laura-kid", role: "adult" }),
		).rejects.toThrow(NotFoundError);
		await expect(
			_sendFamilyRequest(me, { personId: "p-lauren-noacct", role: "spouse" }),
		).rejects.toThrow(NotFoundError);
		await expect(
			_sendFamilyRequest(me, {
				personId: "seed-person-member",
				role: "spouse",
			}),
		).rejects.toThrow(NotFoundError);
	});
});
