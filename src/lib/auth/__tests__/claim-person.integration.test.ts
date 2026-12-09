// Account → Person linking on first sign-in (docs/07 § 21).

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { claimPersonForUser } from "../claim-person";
import { provisionUserFromAuth } from "../provision-user";

const SELECT = {
	id: true,
	firstName: true,
	lastName: true,
	person: { select: { id: true } },
} as const;

function signIn(email: string, name = { firstName: "", lastName: "" }) {
	return provisionUserFromAuth(
		{ authUserId: `auth-${email}`, email, ...name },
		SELECT,
	);
}

async function addPerson(
	id: string,
	email: string,
	extra: { birthdate?: Date; userId?: string; deletedAt?: Date } = {},
) {
	await db.person.create({
		data: {
			id,
			campusId: "seed-campus-main",
			firstName: id,
			lastName: "Imported",
			email,
			...extra,
		},
	});
}

beforeEach(async () => {
	await resetTestDb();
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("claiming an imported record on first sign-in", () => {
	it("links the matching record and fills in the account's name", async () => {
		await addPerson("pat", "Pat@Example.com");
		const user = await signIn("pat@example.com");
		expect(user.person?.id).toBe("pat");
		expect(user.firstName).toBe("pat");
		expect(user.lastName).toBe("Imported");
		expect(
			await db.auditLog.count({
				where: { action: "person.claimed", entityId: "pat" },
			}),
		).toBe(1);
	});

	it("gives a parent their own record, not their child's", async () => {
		await addPerson("kid", "family@example.com", {
			birthdate: new Date(Date.UTC(2016, 0, 1)),
		});
		await addPerson("parent", "family@example.com");
		const user = await signIn("family@example.com");
		expect(user.person?.id).toBe("parent");
		const kid = await db.person.findUniqueOrThrow({ where: { id: "kid" } });
		expect(kid.userId).toBeNull();
	});

	it("leaves two adults sharing an email unlinked", async () => {
		await addPerson("a", "couple@example.com");
		await addPerson("b", "couple@example.com");
		const user = await signIn("couple@example.com");
		expect(user.person).toBeNull();
	});

	it("skips deleted records and records linked to someone else", async () => {
		await addPerson("gone", "x@example.com", { deletedAt: new Date() });
		const other = await db.user.create({
			data: {
				email: "other@example.com",
				firstName: "O",
				lastName: "T",
				role: "member",
			},
		});
		await addPerson("taken", "x@example.com", { userId: other.id });
		const user = await signIn("x@example.com");
		expect(user.person).toBeNull();
		expect(await db.person.count({ where: { email: "x@example.com" } })).toBe(
			2,
		);
	});

	it("creates a record when none exists and the name is known", async () => {
		const user = await signIn("new@example.com", {
			firstName: "New",
			lastName: "Person",
		});
		expect(user.person).not.toBeNull();
		const p = await db.person.findUniqueOrThrow({
			where: { id: user.person?.id },
		});
		expect(p.email).toBe("new@example.com");
		expect(p.campusId).toBe("seed-campus-main");
	});

	it("links later if the record is imported after the first sign-in", async () => {
		const user = await signIn("late@example.com");
		expect(user.person).toBeNull();
		await addPerson("late", "late@example.com");
		const id = await db.$transaction((tx) => claimPersonForUser(tx, user.id));
		expect(id).toBe("late");
		// No-op once linked.
		expect(
			await db.$transaction((tx) => claimPersonForUser(tx, user.id)),
		).toBeNull();
	});
});
