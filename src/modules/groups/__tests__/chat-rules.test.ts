import { describe, expect, it } from "vitest";
import {
	canChangePrayer,
	canRemoveMessage,
	chatAccess,
	chatPhotoKey,
	cleanPollOptions,
	isChatPhotoKey,
	isReaction,
	pickedOptions,
	pollResults,
	reactionSummary,
} from "../chat-rules";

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

describe("church-wide chat (the prayer group)", () => {
	const base = {
		familyPersonIds: new Set<string>(),
		leaderPersonIds: ["lead"],
		memberPersonIds: ["p1", "lead", "kid"],
		oversee: false,
		youth: false,
		everyone: true,
	};
	it("adults read and post", () => {
		const a = chatAccess({ ...base, personId: "p1", adult: true });
		expect(a).toMatchObject({
			read: true,
			post: true,
			moderate: false,
			youth: false,
		});
	});
	it("adults take part without joining (joining = alerts, § 160)", () => {
		const a = chatAccess({ ...base, personId: "p2", adult: true });
		expect(a).toMatchObject({ read: true, post: true, react: true });
	});
	it("children and people without a record are left out", () => {
		expect(chatAccess({ ...base, personId: "kid", adult: false }).read).toBe(
			false,
		);
		expect(chatAccess({ ...base, personId: null, adult: false }).read).toBe(
			false,
		);
	});
	it("its leaders and staff moderate", () => {
		expect(
			chatAccess({ ...base, personId: "lead", adult: true }).moderate,
		).toBe(true);
		const staff = chatAccess({
			...base,
			personId: null,
			adult: false,
			oversee: true,
		});
		expect(staff).toMatchObject({
			read: true,
			post: false,
			moderate: true,
			oversight: true,
		});
	});
});

describe("chat extras (docs/07 § 115)", () => {
	const youth = {
		familyPersonIds: new Set<string>(),
		leaderPersonIds: ["lead"],
		memberPersonIds: ["lead", "kid"],
		oversee: false,
		youth: true,
	};
	it("students in a youth group react and vote but don't post; parents don't react", () => {
		const kid = chatAccess({ ...youth, personId: "kid" });
		expect(kid.post).toBe(false);
		expect(kid.react).toBe(true);
		const parent = chatAccess({
			...youth,
			personId: "mom",
			familyPersonIds: new Set(["kid"]),
		});
		expect(parent.read).toBe(true);
		expect(parent.react).toBe(false);
		const staff = chatAccess({ ...youth, personId: "s", oversee: true });
		expect(staff.react).toBe(false);
		expect(chatAccess({ ...youth, personId: "lead" }).react).toBe(true);
	});

	it("cleans poll answers", () => {
		expect(cleanPollOptions(["Tue", " tue ", "", "Thu"])).toEqual({
			ok: true,
			options: ["Tue", "Thu"],
		});
		expect(cleanPollOptions(["Only"]).ok).toBe(false);
		expect(cleanPollOptions(["a", "b", "c", "d", "e", "f", "g"]).ok).toBe(
			false,
		);
		expect(cleanPollOptions(["x".repeat(81), "b"]).ok).toBe(false);
	});

	it("keeps one pick unless many are allowed", () => {
		expect(pickedOptions(["a", "b", "z"], ["a", "b"], false)).toEqual(["a"]);
		expect(pickedOptions(["a", "b", "z", "a"], ["a", "b"], true)).toEqual([
			"a",
			"b",
		]);
	});

	it("counts poll results by voter", () => {
		const r = pollResults(
			[
				{ id: "a", label: "A" },
				{ id: "b", label: "B" },
			],
			[
				{ optionId: "a", userId: "u1" },
				{ optionId: "b", userId: "u1" },
				{ optionId: "a", userId: "u2" },
			],
			"u2",
		);
		expect(r.voters).toBe(2);
		expect(r.voted).toBe(true);
		expect(r.options[0]).toMatchObject({ votes: 2, percent: 100, mine: true });
		expect(r.options[1]).toMatchObject({ votes: 1, percent: 50, mine: false });
	});

	it("summarises reactions in a fixed order", () => {
		expect(
			reactionSummary(
				[
					{ emoji: "🙏", userId: "u1" },
					{ emoji: "👍", userId: "u2" },
					{ emoji: "🙏", userId: "u2" },
				],
				"u1",
			),
		).toEqual([
			{ emoji: "👍", count: 1, mine: false },
			{ emoji: "🙏", count: 2, mine: true },
		]);
		expect(isReaction("👍")).toBe(true);
		expect(isReaction("💩")).toBe(false);
	});

	it("only accepts this group's photo keys", () => {
		const k = chatPhotoKey("g1", "123e4567-e89b-12d3-a456-426614174000");
		expect(isChatPhotoKey(k, "g1")).toBe(true);
		expect(isChatPhotoKey(k, "g2")).toBe(false);
		expect(isChatPhotoKey("group-chat/g1/../x.jpg", "g1")).toBe(false);
	});

	it("lets the author or a moderator change a prayer request", () => {
		const member = chatAccess({
			...youth,
			youth: false,
			personId: "kid",
		});
		expect(canChangePrayer(member, { authorUserId: "me" }, "me")).toBe(true);
		expect(canChangePrayer(member, { authorUserId: "x" }, "me")).toBe(false);
	});
});
