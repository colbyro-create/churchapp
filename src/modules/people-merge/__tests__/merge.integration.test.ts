// Merging duplicate records against a real database (docs/07 § 46).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _dismissDuplicate, _mergePeople } from "../merge";
import { getMergePreview, listDuplicatePairs, mergedInto } from "../queries";

const admin: AppUser = {
	id: "seed-user-admin",
	clerkId: null,
	role: "admin",
	firstName: "A",
	lastName: "D",
	email: "a@d",
	campusId: "seed-campus-main",
	personId: "seed-person-admin",
};
const member: AppUser = {
	...admin,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};

const KEEP = "seed-person-mike";
const DUP = "dup-mike";

/** A second "Mike Thompson" (say, from a QR sign-up) with things attached. */
beforeEach(async () => {
	await resetTestDb();
	const mike = await db.person.findUniqueOrThrow({ where: { id: KEEP } });
	await db.person.create({
		data: {
			id: DUP,
			campusId: mike.campusId,
			firstName: "Mike",
			lastName: "Thompson",
			email: mike.email,
			phone: "979-555-0199",
			pcoId: "pco-dup",
		},
	});
	await db.user.create({
		data: {
			id: "u-dup",
			email: "dupmike@test.local",
			firstName: "Mike",
			lastName: "T",
			role: "member",
		},
	});
	await db.person.update({ where: { id: DUP }, data: { userId: "u-dup" } });
	const tag = await db.tag.create({ data: { name: "Guest" } });
	const tag2 = await db.tag.create({ data: { name: "Both" } });
	await db.personTag.createMany({
		data: [
			{ personId: DUP, tagId: tag.id },
			{ personId: DUP, tagId: tag2.id },
			{ personId: KEEP, tagId: tag2.id },
		],
	});
	await db.personNote.create({
		data: {
			personId: DUP,
			authorUserId: "seed-user-admin",
			visibility: "staff",
			body: "Met at coffee",
		},
	});
	// Same group on both: the duplicate leads it, the kept record is asking.
	const g = await db.group.create({
		data: {
			name: "Men's Group",
			campusId: mike.campusId,
			createdByUserId: "seed-user-admin",
		},
	});
	await db.groupMember.createMany({
		data: [
			{ groupId: g.id, personId: KEEP, role: "member", status: "pending" },
			{
				groupId: g.id,
				personId: DUP,
				role: "leader",
				status: "active",
				joinedAt: new Date(),
			},
		],
	});
});
afterAll(disconnectTestDb);

describe("finding duplicates", () => {
	it("suggests the pair until it's dismissed", async () => {
		const pairs = await listDuplicatePairs(admin, { personId: KEEP });
		expect(pairs.map((p) => [p.aId, p.bId].sort())).toContainEqual(
			[DUP, KEEP].sort(),
		);
		await _dismissDuplicate(admin, { aId: DUP, bId: KEEP });
		expect(await listDuplicatePairs(admin, { personId: KEEP })).toEqual([]);
	});

	it("members and leaders can't use it", async () => {
		await expect(listDuplicatePairs(member)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(
			_mergePeople(member, { keepId: KEEP, otherId: DUP, choices: {} }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("merging", () => {
	it("moves everything to the kept record and hides the other", async () => {
		const preview = await getMergePreview(admin, KEEP, DUP);
		expect(preview?.defaults.phone).toBe(
			preview?.keep.phone ? "keep" : "other",
		);
		const { moved } = await _mergePeople(admin, {
			keepId: KEEP,
			otherId: DUP,
			choices: { phone: "other" },
		});
		const keep = await db.person.findUniqueOrThrow({
			where: { id: KEEP },
			include: {
				tags: true,
				notes: true,
				groupMemberships: true,
			},
		});
		expect(keep.phone).toBe("979-555-0199");
		expect(keep.userId).toBe("u-dup"); // sign-in moved over
		expect(keep.pcoId).toBe("pco-dup");
		expect(keep.tags).toHaveLength(2); // Guest + Both (not twice)
		expect(keep.notes.map((n) => n.body)).toEqual(["Met at coffee"]);
		// The better membership wins: active leader.
		expect(keep.groupMemberships).toMatchObject([
			{ role: "leader", status: "active" },
		]);
		expect(moved.tags).toBe(1);

		const gone = await db.person.findUniqueOrThrow({ where: { id: DUP } });
		expect(gone.deletedAt).not.toBeNull();
		expect(gone.mergedIntoId).toBe(KEEP);
		expect(gone.userId).toBeNull();
		expect(gone.firstName).toBe("Mike"); // old details kept as history
		expect(await db.groupMember.count({ where: { personId: DUP } })).toBe(0);
		expect(await mergedInto(DUP)).toBe(KEEP);
		expect(await mergedInto(KEEP)).toBeNull();

		const log = await db.auditLog.findFirstOrThrow({
			where: { action: "person.merged" },
		});
		expect(log.entityId).toBe(KEEP);
		expect(log.metadata).toMatchObject({ mergedId: DUP, movedAccount: true });
	});

	it("refuses two records that both have a sign-in", async () => {
		await db.user.create({
			data: {
				id: "u-mike",
				email: "mike2@test.local",
				firstName: "M",
				lastName: "T",
				role: "member",
			},
		});
		await db.person.update({ where: { id: KEEP }, data: { userId: "u-mike" } });
		expect((await getMergePreview(admin, KEEP, DUP))?.blocked).toBe(true);
		await expect(
			_mergePeople(admin, { keepId: KEEP, otherId: DUP, choices: {} }),
		).rejects.toBeInstanceOf(ConflictError);
		expect(
			(await db.person.findUniqueOrThrow({ where: { id: DUP } })).deletedAt,
		).toBeNull();
	});

	it("can't merge a record into itself or into a hidden record", async () => {
		await expect(
			_mergePeople(admin, { keepId: KEEP, otherId: KEEP, choices: {} }),
		).rejects.toThrow(/two different/);
		await _mergePeople(admin, { keepId: KEEP, otherId: DUP, choices: {} });
		await expect(
			_mergePeople(admin, { keepId: DUP, otherId: KEEP, choices: {} }),
		).rejects.toThrow();
	});
});
