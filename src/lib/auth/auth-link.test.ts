import { describe, expect, it } from "vitest";
import { decideAuthLink, type LinkCandidate } from "./auth-link";
import { safeNextPath } from "./safe-redirect";

const row = (over: Partial<LinkCandidate> = {}): LinkCandidate => ({
	id: "user-1",
	authUserId: null,
	deletedAt: null,
	...over,
});

describe("decideAuthLink", () => {
	it("uses the row already linked to this auth user", () => {
		expect(
			decideAuthLink({
				authUserId: "a1",
				emailConfirmed: false,
				byAuthId: row({ authUserId: "a1" }),
				byEmail: null,
			}),
		).toEqual({ kind: "existing", userId: "user-1" });
	});

	it("refuses a linked row that has been deleted", () => {
		expect(
			decideAuthLink({
				authUserId: "a1",
				emailConfirmed: true,
				byAuthId: row({ authUserId: "a1", deletedAt: new Date() }),
				byEmail: null,
			}),
		).toEqual({ kind: "reject", reason: "deleted" });
	});

	it("links an unclaimed row with a matching, confirmed email (invite / import)", () => {
		expect(
			decideAuthLink({
				authUserId: "a1",
				emailConfirmed: true,
				byAuthId: null,
				byEmail: row(),
			}),
		).toEqual({ kind: "link", userId: "user-1" });
	});

	it("never links a row by email while the email is unconfirmed", () => {
		expect(
			decideAuthLink({
				authUserId: "a1",
				emailConfirmed: false,
				byAuthId: null,
				byEmail: row(),
			}),
		).toEqual({ kind: "reject", reason: "email-unconfirmed" });
	});

	it("never re-links a row that belongs to a different auth user", () => {
		expect(
			decideAuthLink({
				authUserId: "a1",
				emailConfirmed: true,
				byAuthId: null,
				byEmail: row({ authUserId: "someone-else" }),
			}),
		).toEqual({ kind: "reject", reason: "email-taken" });
	});

	it("refuses to claim a deleted row by email", () => {
		expect(
			decideAuthLink({
				authUserId: "a1",
				emailConfirmed: true,
				byAuthId: null,
				byEmail: row({ deletedAt: new Date() }),
			}),
		).toEqual({ kind: "reject", reason: "deleted" });
	});

	it("creates a new member row for a confirmed, unknown email", () => {
		expect(
			decideAuthLink({
				authUserId: "a1",
				emailConfirmed: true,
				byAuthId: null,
				byEmail: null,
			}),
		).toEqual({ kind: "create" });
	});

	it("does not create a row for an unconfirmed email", () => {
		expect(
			decideAuthLink({
				authUserId: "a1",
				emailConfirmed: false,
				byAuthId: null,
				byEmail: null,
			}),
		).toEqual({ kind: "reject", reason: "email-unconfirmed" });
	});
});

describe("safeNextPath", () => {
	it.each([
		["/people", "/people"],
		["/services/abc?tab=team", "/services/abc?tab=team"],
		["https://evil.example", "/"],
		["//evil.example", "/"],
		["/\\evil.example", "/"],
		["/auth/confirm", "/"],
		["/sign-in", "/"],
		[undefined, "/"],
		["people", "/"],
	])("%s → %s", (input, expected) => {
		expect(safeNextPath(input)).toBe(expected);
	});
});
