import { describe, expect, it } from "vitest";
import {
	CODE_LENGTH,
	CODE_RE,
	invitePath,
	inviteUrl,
	membersOrigin,
	newCode,
} from "../rules";

describe("invite rules (docs/07 § 111)", () => {
	it("makes short, easy-to-read codes", () => {
		const code = newCode((n) =>
			Uint8Array.from({ length: n }, (_, i) => i * 37),
		);
		expect(code).toHaveLength(CODE_LENGTH);
		expect(code).toMatch(CODE_RE);
		expect(code).not.toMatch(/[01ilo]/);
	});

	it("points leader-app links at the members app", () => {
		expect(membersOrigin("https://leaders.heartcitychurch.net/")).toBe(
			"https://my.heartcitychurch.net",
		);
		expect(inviteUrl("https://churchapp.vercel.app", "ab3k9x")).toBe(
			"https://churchapp.vercel.app/i/ab3k9x",
		);
	});

	it("opens the members-app page (guests are sent on by the proxy)", () => {
		expect(invitePath("event", "e1")).toBe("/my/events/e1");
		expect(invitePath("signup", "r1")).toBe("/my/signups/r1");
		expect(invitePath("group", "g1")).toBe("/my/groups/g1");
		expect(invitePath("team", "t 1")).toBe("/my/serving/join?team=t%201");
		expect(invitePath("form", "f1")).toBe("/forms/f1");
		expect(invitePath("page", "easter")).toBe("/my/news/easter");
		expect(invitePath("sunday", "p1")).toBe("/sunday/p1");
		expect(invitePath("groupevent", "e1")).toBe("/my/group-events/e1");
	});
});
