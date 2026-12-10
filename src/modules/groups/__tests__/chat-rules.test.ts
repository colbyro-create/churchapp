import { describe, expect, it } from "vitest";
import { canRemoveMessage, chatAccess } from "../chat-rules";

const group = {
	leaderPersonIds: ["lead"],
	memberPersonIds: ["lead", "mem", "kid"],
};
const access = (
	personId: string | null,
	over: Partial<Parameters<typeof chatAccess>[0]> = {},
) =>
	chatAccess({
		personId,
		familyPersonIds: new Set(),
		oversee: false,
		youth: false,
		...group,
		...over,
	});

describe("chatAccess", () => {
	it("members read and post; outsiders get nothing", () => {
		expect(access("mem")).toMatchObject({
			read: true,
			post: true,
			moderate: false,
		});
		expect(access("stranger")).toMatchObject({ read: false, post: false });
		expect(access(null).read).toBe(false);
	});

	it("youth groups: only leaders post", () => {
		expect(access("mem", { youth: true }).post).toBe(false);
		expect(access("mem", { youth: true }).read).toBe(true);
		expect(access("lead", { youth: true }).post).toBe(true);
	});

	it("parents of a member read along but don't post", () => {
		const parent = access("mom", { familyPersonIds: new Set(["mom", "kid"]) });
		expect(parent).toMatchObject({ read: true, post: false, oversight: false });
	});

	it("staff oversight reads and moderates, and is flagged for the audit log", () => {
		expect(access("staffer", { oversee: true })).toMatchObject({
			read: true,
			post: false,
			moderate: true,
			oversight: true,
		});
		// Staff who are in the group aren't "oversight".
		expect(access("mem", { oversee: true }).oversight).toBe(false);
	});

	it("leaders moderate; members remove only their own", () => {
		const mem = access("mem");
		expect(canRemoveMessage(mem, { authorUserId: "u1" }, "u1")).toBe(true);
		expect(canRemoveMessage(mem, { authorUserId: "u2" }, "u1")).toBe(false);
		expect(canRemoveMessage(access("lead"), { authorUserId: "u2" }, "u1")).toBe(
			true,
		);
	});
});
