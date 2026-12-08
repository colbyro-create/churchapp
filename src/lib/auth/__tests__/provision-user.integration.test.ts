// Invite-only leader roles end to end (docs/07 § 3.2): admin invites →
// person signs in with that email → account is created with the invited role.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createInvite, _revokeInvite } from "@/modules/identity/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { provisionUserFromAuth } from "../provision-user";

const admin: AppUser = {
	id: "seed-user-admin",
	clerkId: null,
	role: "admin",
	firstName: "Dev",
	lastName: "Admin",
	email: "admin@dev.local",
	campusId: "seed-campus-main",
	personId: "seed-person-admin",
};

const SELECT = { id: true, role: true, email: true } as const;

function signIn(email: string, now?: Date) {
	return provisionUserFromAuth(
		{
			authUserId: `auth-${email}`,
			email,
			firstName: "New",
			lastName: "Person",
		},
		SELECT,
		now,
	);
}

beforeEach(async () => {
	await resetTestDb();
});

afterAll(async () => {
	await disconnectTestDb();
});

describe("invites + first sign-in", () => {
	it("an invited email gets the invited role, and the invite is used up", async () => {
		await _createInvite(admin, { email: "Leader@Example.com", role: "leader" });
		const user = await signIn("leader@example.com");
		expect(user.role).toBe("leader");

		const invite = await db.invite.findFirstOrThrow({
			where: { email: "leader@example.com" },
		});
		expect(invite.acceptedByUserId).toBe(user.id);
		expect(
			await db.auditLog.count({
				where: { action: "user.invite_accepted", entityId: user.id },
			}),
		).toBe(1);
	});

	it("without an invite, a new sign-in is a member", async () => {
		const user = await signIn("someone@example.com");
		expect(user.role).toBe("member");
		expect(
			await db.auditLog.count({ where: { action: "user.self_signup" } }),
		).toBe(1);
	});

	it("a cancelled invite gives no role", async () => {
		const { id } = await _createInvite(admin, {
			email: "x@example.com",
			role: "staff",
		});
		await _revokeInvite(admin, { inviteId: id });
		expect((await signIn("x@example.com")).role).toBe("member");
	});

	it("an expired invite gives no role", async () => {
		await _createInvite(
			admin,
			{ email: "late@example.com", role: "staff" },
			new Date("2026-01-01T00:00:00Z"),
		);
		expect((await signIn("late@example.com")).role).toBe("member");
	});

	it("a new invite replaces the pending one", async () => {
		await _createInvite(admin, { email: "v@example.com", role: "staff" });
		await _createInvite(admin, { email: "v@example.com", role: "volunteer" });
		expect(
			await db.invite.count({
				where: { email: "v@example.com", revokedAt: null },
			}),
		).toBe(1);
		expect((await signIn("v@example.com")).role).toBe("volunteer");
	});

	it("can't invite an email that already has an account", async () => {
		await expect(
			_createInvite(admin, { email: "member@dev.local", role: "staff" }),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});

	it("only admins can invite, and only into leader-app roles", async () => {
		await expect(
			_createInvite(
				{ ...admin, id: "seed-user-planner", role: "planner" },
				{ email: "y@example.com", role: "staff" },
			),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		await expect(
			_createInvite(admin, { email: "y@example.com", role: "member" }),
		).rejects.toThrow();
	});
});
