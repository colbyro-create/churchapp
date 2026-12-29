import { describe, expect, it } from "vitest";
import {
	inInviteWindow,
	reminderDue,
	rolloverMoves,
	SUGGESTED_2027,
	sessionDatesProblem,
	sessionMeetingDays,
	sessionMessage,
	sessionRangeLabel,
	sessionStatus,
	sessionsAround,
	sessionsOverlap,
	sessionWeeks,
	signupsOpenOn,
	weekOfSession,
} from "../session-rules";

const winter = {
	startsOn: "2027-01-17",
	endsOn: "2027-03-14",
	signupsOpenOn: null,
};
const spring = {
	startsOn: "2027-03-28",
	endsOn: "2027-05-23",
	signupsOpenOn: null,
};

describe("session weeks", () => {
	it("counts Heart City's 2027 sessions", () => {
		expect(sessionWeeks(winter)).toBe(8);
		expect(sessionWeeks(spring)).toBe(8);
		expect(sessionWeeks(SUGGESTED_2027[2])).toBe(9); // Summer Aug 1 – Oct 3
	});
	it("gives the week number inside the session only", () => {
		expect(weekOfSession(winter, "2027-01-17")).toBe(1);
		expect(weekOfSession(winter, "2027-01-23")).toBe(1);
		expect(weekOfSession(winter, "2027-01-24")).toBe(2);
		expect(weekOfSession(winter, "2027-03-14")).toBe(8);
		expect(weekOfSession(winter, "2027-03-15")).toBeNull();
		expect(weekOfSession(winter, "2027-01-16")).toBeNull();
	});
});

describe("status and sign-ups", () => {
	it("opens sign-ups 3 weeks before by default", () => {
		expect(signupsOpenOn(spring)).toBe("2027-03-07");
		expect(signupsOpenOn({ ...spring, signupsOpenOn: "2027-03-01" })).toBe(
			"2027-03-01",
		);
	});
	it("moves later → signups → running → done", () => {
		expect(sessionStatus(spring, "2027-03-06")).toBe("later");
		expect(sessionStatus(spring, "2027-03-07")).toBe("signups");
		expect(sessionStatus(spring, "2027-03-27")).toBe("signups");
		expect(sessionStatus(spring, "2027-03-28")).toBe("running");
		expect(sessionStatus(spring, "2027-05-24")).toBe("done");
		expect(inInviteWindow(spring, "2027-03-10")).toBe(true);
	});
	it("reminds a week before the start", () => {
		expect(reminderDue(spring, "2027-03-20")).toBe(false);
		expect(reminderDue(spring, "2027-03-21")).toBe(true);
	});
	it("finds the current and next session", () => {
		const rows = [spring, winter].map((s, i) => ({ ...s, id: String(i) }));
		const mid = sessionsAround(rows, "2027-02-01");
		expect(mid.current?.startsOn).toBe(winter.startsOn);
		expect(mid.next?.startsOn).toBe(spring.startsOn);
		const gap = sessionsAround(rows, "2027-03-20");
		expect(gap.current).toBeNull();
		expect(gap.focus?.startsOn).toBe(spring.startsOn);
	});
});

describe("checks", () => {
	it("rejects bad dates and overlaps", () => {
		expect(sessionDatesProblem({ ...winter, endsOn: "2027-01-10" })).toMatch(
			/after/,
		);
		expect(
			sessionDatesProblem({ ...winter, signupsOpenOn: "2027-02-01" }),
		).toMatch(/before/);
		expect(sessionDatesProblem(winter)).toBeNull();
		expect(sessionsOverlap(winter, spring)).toBe(false);
		expect(
			sessionsOverlap(winter, { startsOn: "2027-03-14", endsOn: "2027-04-01" }),
		).toBe(true);
		for (let i = 1; i < SUGGESTED_2027.length; i++) {
			expect(sessionsOverlap(SUGGESTED_2027[i - 1], SUGGESTED_2027[i])).toBe(
				false,
			);
		}
	});
	it("labels ranges", () => {
		expect(sessionRangeLabel(winter, 2027)).toBe("Jan 17 – Mar 14");
		expect(sessionRangeLabel(winter, 2026)).toBe("Jan 17 – Mar 14, 2027");
	});
});

describe("meeting days", () => {
	it("lists the group's weekday through the session", () => {
		const tues = sessionMeetingDays({ every: "weekly", day: 2 }, winter);
		expect(tues[0]).toBe("2027-01-19");
		expect(tues.at(-1)).toBe("2027-03-09");
		expect(tues).toHaveLength(8);
		expect(
			sessionMeetingDays({ every: "weekly", day: 0 }, winter),
		).toHaveLength(9);
	});
});

describe("rollover", () => {
	const invited = new Date("2027-03-07T12:00:00Z");
	const before = new Date("2027-01-10T12:00:00Z");
	const after = new Date("2027-03-15T12:00:00Z");
	it("moves only members who were asked and didn't keep their spot", () => {
		const moves = rolloverMoves(
			[
				{ personId: "lead", role: "leader", joinedAt: before },
				{ personId: "kept", role: "member", joinedAt: before },
				{ personId: "quiet", role: "member", joinedAt: before },
				{ personId: "new", role: "member", joinedAt: after },
				{ personId: "old", role: "member", joinedAt: null },
			],
			new Set(["kept"]),
			invited,
		);
		expect(moves).toEqual(["quiet", "old"]);
	});
	it("moves nobody when nobody was asked", () => {
		expect(
			rolloverMoves(
				[{ personId: "a", role: "member", joinedAt: before }],
				new Set(),
				null,
			),
		).toEqual([]);
	});
});

describe("messages", () => {
	const base = {
		groupName: "Tuesday Men",
		sessionName: "Spring Groups",
		startsOn: "2027-03-28",
		url: "https://x/my/groups/g1",
	};
	it("asks adults about their own spot", () => {
		const m = sessionMessage({
			...base,
			kind: "invite",
			childNames: [],
			includesSelf: true,
		});
		expect(m.body).toBe(
			"Spring Groups starts Sun, Mar 28. Keep your spot in Tuesday Men?",
		);
		expect(m.text).toContain("https://x/my/groups/g1");
	});
	it("names a child only to their grown-up", () => {
		const m = sessionMessage({
			...base,
			kind: "reminder",
			childNames: ["Ellie"],
			includesSelf: false,
		});
		expect(m.body).toContain("Ellie's spot");
	});
	it("invites past members back", () => {
		const m = sessionMessage({
			...base,
			kind: "past",
			childNames: [],
			includesSelf: true,
		});
		expect(m.title).toBe("Come back to Tuesday Men");
	});
});
