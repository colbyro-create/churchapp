// Delete my account against a real database (docs/07 § 140).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _deleteMyAccount, removeSignIn } from "../delete";

const member: AppUser = {
	id: "seed-user-member",
	clerkId: null,
	role: "member",
	firstName: "Dev",
	lastName: "Member",
	email: "member@dev.local",
	campusId: "seed-campus-main",
	personId: "seed-person-member",
};
const admin: AppUser = {
	...member,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const staff: AppUser = { ...admin, role: "staff" };

beforeEach(async () => {
	await resetTestDb();
});
afterAll(async () => {
	await disconnectTestDb();
});

async function giveMemberPersonalData() {
	await db.pushSubscription.create({
		data: {
			userId: member.id,
			endpoint: "https://push.test/1",
			p256dh: "k",
			auth: "a",
		},
	});
	await db.prayerRequest.create({
		data: { userId: member.id, personId: member.personId, body: "Pray for me" },
	});
	await db.appVisitDay.create({
		data: { day: "2026-12-27", userId: member.id },
	});
}

describe("_deleteMyAccount", () => {
	it("wipes the account, deletes personal things, keeps the church record", async () => {
		await giveMemberPersonalData();
		const res = await _deleteMyAccount(member, {
			confirm: "delete",
			removeRecord: false,
		});
		expect(res.recordRemoved).toBe(false);

		const row = await db.user.findUniqueOrThrow({ where: { id: member.id } });
		expect(row.deletedAt).not.toBeNull();
		expect(row.authUserId).toBeNull();
		expect(row.email).toBe(`deleted-${member.id}@deleted.invalid`);
		expect(row.firstName).toBe("Former");

		expect(
			await db.pushSubscription.count({ where: { userId: member.id } }),
		).toBe(0);
		expect(await db.prayerRequest.count({ where: { userId: member.id } })).toBe(
			0,
		);
		expect(await db.appVisitDay.count({ where: { userId: member.id } })).toBe(
			0,
		);

		const person = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-member" },
		});
		expect(person.userId).toBeNull();
		expect(person.deletedAt).toBeNull();

		const log = await db.auditLog.findFirst({
			where: { action: "account.deleted", entityId: member.id },
		});
		expect(log).not.toBeNull();
	});

	it("also removes the church record when asked", async () => {
		const res = await _deleteMyAccount(member, {
			confirm: "DELETE",
			removeRecord: true,
		});
		expect(res.recordRemoved).toBe(true);
		const person = await db.person.findUniqueOrThrow({
			where: { id: "seed-person-member" },
		});
		expect(person.deletedAt).not.toBeNull();
	});

	it("frees the email so the same person can sign up again", async () => {
		await _deleteMyAccount(member, { confirm: "DELETE", removeRecord: false });
		const again = await db.user.create({
			data: {
				email: "member@dev.local",
				firstName: "Dev",
				lastName: "Member",
				role: "member",
			},
		});
		expect(again.id).not.toBe(member.id);
	});

	it("refuses without the confirm word, and twice", async () => {
		await expect(
			_deleteMyAccount(member, { confirm: "yes", removeRecord: false }),
		).rejects.toBeInstanceOf(ValidationError);
		await _deleteMyAccount(member, { confirm: "DELETE", removeRecord: false });
		await expect(
			_deleteMyAccount(member, { confirm: "DELETE", removeRecord: false }),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("admins and staff can't delete themselves here", async () => {
		for (const u of [admin, staff]) {
			await expect(
				_deleteMyAccount(u, { confirm: "DELETE", removeRecord: false }),
			).rejects.toBeInstanceOf(ForbiddenError);
		}
		const row = await db.user.findUniqueOrThrow({ where: { id: admin.id } });
		expect(row.deletedAt).toBeNull();
	});

	it("removeSignIn is a no-op without an auth schema", async () => {
		expect(
			await removeSignIn(member.id, "00000000-0000-0000-0000-000000000000"),
		).toBe(true);
		expect(await removeSignIn(member.id, null)).toBe(true);
	});
});
