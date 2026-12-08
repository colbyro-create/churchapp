import { describe, expect, it } from "vitest";
import {
	INVITE_TTL_DAYS,
	type InviteCandidate,
	inviteExpiry,
	isInvitePending,
	pickPendingInvite,
} from "./invites";

const now = new Date("2026-12-09T12:00:00Z");
const day = 24 * 60 * 60 * 1000;

function invite(over: Partial<InviteCandidate> = {}): InviteCandidate {
	return {
		id: "i1",
		role: "staff",
		createdAt: new Date(now.getTime() - day),
		expiresAt: new Date(now.getTime() + day),
		acceptedAt: null,
		revokedAt: null,
		...over,
	};
}

describe("invites", () => {
	it("expires after the TTL", () => {
		expect(inviteExpiry(now).getTime() - now.getTime()).toBe(
			INVITE_TTL_DAYS * day,
		);
	});

	it("is pending only when not accepted, revoked or expired", () => {
		expect(isInvitePending(invite(), now)).toBe(true);
		expect(isInvitePending(invite({ acceptedAt: now }), now)).toBe(false);
		expect(isInvitePending(invite({ revokedAt: now }), now)).toBe(false);
		expect(isInvitePending(invite({ expiresAt: now }), now)).toBe(false);
	});

	it("picks the newest pending invite", () => {
		const older = invite({ id: "old", role: "volunteer" });
		const newer = invite({ id: "new", createdAt: now });
		const revoked = invite({ id: "rev", createdAt: now, revokedAt: now });
		expect(pickPendingInvite([older, revoked, newer], now)?.id).toBe("new");
	});

	it("returns null when nothing is pending", () => {
		expect(pickPendingInvite([invite({ acceptedAt: now })], now)).toBeNull();
		expect(pickPendingInvite([], now)).toBeNull();
	});
});
