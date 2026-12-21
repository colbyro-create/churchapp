// "Set up your profile" (docs/07 § 118): a signed-in account with no person
// record makes one for itself, and a blank account name gets filled in.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _setUpMyProfile } from "../profile-setup";

const loner: AppUser = {
	id: "u-loner",
	clerkId: null,
	firstName: "",
	lastName: "",
	email: "loner@test.local",
	campusId: "seed-campus-main",
	role: "admin",
	personId: null,
};
const input = { firstName: "Pat", lastName: "Rivers", phone: "", adult: "on" };

beforeEach(async () => {
	await resetTestDb();
	await db.user.create({
		data: {
			id: loner.id,
			email: loner.email,
			firstName: "",
			lastName: "",
			role: "admin",
		},
	});
});
afterAll(disconnectTestDb);

describe("_setUpMyProfile", () => {
	it("creates a Visitor record linked to the account and fills the blank name", async () => {
		const personId = await _setUpMyProfile(loner, input);
		const person = await db.person.findUniqueOrThrow({
			where: { id: personId },
		});
		expect(person.firstName).toBe("Pat");
		expect(person.email).toBe("loner@test.local");
		const user = await db.user.findUniqueOrThrow({ where: { id: loner.id } });
		expect(person.userId).toBe(user.id);
		expect(user.firstName).toBe("Pat");
		expect(user.lastName).toBe("Rivers");
	});

	it("keeps a name the account already has", async () => {
		await db.user.update({
			where: { id: loner.id },
			data: { firstName: "Patricia" },
		});
		await _setUpMyProfile({ ...loner, firstName: "Patricia" }, input);
		const user = await db.user.findUniqueOrThrow({ where: { id: loner.id } });
		expect(user.firstName).toBe("Patricia");
		expect(user.lastName).toBe("Rivers");
	});

	it("needs the 18-or-older box", async () => {
		await expect(
			_setUpMyProfile(loner, { ...input, adult: undefined }),
		).rejects.toThrow();
		expect(await db.person.count({ where: { email: loner.email } })).toBe(0);
	});

	it("refuses an account that already has a record", async () => {
		const linked: AppUser = {
			...loner,
			id: "seed-user-member",
			personId: "seed-person-member",
		};
		await expect(_setUpMyProfile(linked, input)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});
});
