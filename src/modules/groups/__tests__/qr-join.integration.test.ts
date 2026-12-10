// QR join for first-time guests (docs/07 § 45).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_createGroup,
	_joinAsNewPerson,
	_updateGroupSection,
} from "../actions";

const today = new Date("2026-12-10T12:00:00Z");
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
/** Signed up with the QR code; the church has no record for them. */
const guest: AppUser = {
	...admin,
	id: "u-guest",
	role: "member",
	email: "guest@test.local",
	personId: null,
};
const name = { firstName: "Gail", lastName: "Guest", phone: "979-555-0100" };

let groupId: string;
beforeEach(async () => {
	await resetTestDb();
	await db.user.create({
		data: {
			id: "u-guest",
			email: "guest@test.local",
			firstName: "",
			lastName: "",
			role: "member",
		},
	});
	({ id: groupId } = await _createGroup(admin, {
		name: "Newcomers",
		joinMode: "request",
	}));
});
afterAll(disconnectTestDb);

describe("first-time guest joins from a QR code", () => {
	it("gets a Visitor record linked to their account, and asks to join", async () => {
		const r = await _joinAsNewPerson(guest, { groupId, ...name }, today);
		expect(r).toEqual({ status: "pending", added: 1 });
		const p = await db.person.findFirstOrThrow({
			where: { userId: "u-guest" },
			select: {
				id: true,
				firstName: true,
				email: true,
				phone: true,
				membershipStatus: { select: { name: true } },
				groupMemberships: { select: { groupId: true, status: true } },
			},
		});
		expect(p).toMatchObject({
			firstName: "Gail",
			email: "guest@test.local",
			phone: "979-555-0100",
			membershipStatus: { name: "Visitor" },
			groupMemberships: [{ groupId, status: "pending" }],
		});
		expect(
			await db.auditLog.count({
				where: { action: "person.self_created", entityId: p.id },
			}),
		).toBe(1);
	});

	it("someone who already has a record can't make another", async () => {
		await expect(
			_joinAsNewPerson(admin, { groupId, ...name }, today),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _joinAsNewPerson(guest, { groupId, ...name }, today);
		// A stale session that still thinks it's unlinked.
		await expect(
			_joinAsNewPerson(guest, { groupId, ...name }, today),
		).rejects.toBeInstanceOf(ConflictError);
		expect(await db.person.count({ where: { userId: "u-guest" } })).toBe(1);
	});

	it("private groups can't be joined this way, and nothing is created", async () => {
		await _updateGroupSection(admin, "availability", {
			id: groupId,
			joinMode: "request",
			visibility: "private",
			membersConfidential: false,
		});
		await expect(
			_joinAsNewPerson(guest, { groupId, ...name }, today),
		).rejects.toBeInstanceOf(NotFoundError);
		expect(await db.person.count({ where: { userId: "u-guest" } })).toBe(0);
	});

	it("needs a name; a bad phone number is refused", async () => {
		await expect(
			_joinAsNewPerson(guest, { groupId, ...name, firstName: " " }, today),
		).rejects.toThrow();
		await expect(
			_joinAsNewPerson(guest, { groupId, ...name, phone: "call me" }, today),
		).rejects.toThrow();
		expect(await db.person.count({ where: { userId: "u-guest" } })).toBe(0);
	});
});
