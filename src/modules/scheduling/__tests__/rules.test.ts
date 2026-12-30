import { describe, expect, it } from "vitest";
import {
	blockedOn,
	blockoutDayChoices,
	blockoutProblem,
	claimAllowed,
	claimedLine,
	DECLINE_MODES,
	dayBlocked,
	declineEmail,
	declineLine,
	eligibleForSpot,
	openSpotEmail,
	optionLabel,
	outcomeLine,
	pickNext,
	rangeText,
	reminderEmail,
	type SpotCandidate,
	scheduledEmail,
	scheduledPayload,
	scheduleWarnings,
	servingReminderDue,
	shortName,
	visibleTeammates,
} from "../rules";

const today = new Date("2026-12-10T12:00:00Z");

describe("blockouts", () => {
	it("cover the first and last day", () => {
		const r = [{ startsOn: "2026-12-20", endsOn: "2026-12-27" }];
		expect(blockedOn(r, "2026-12-20")).toBe(true);
		expect(blockedOn(r, "2026-12-27")).toBe(true);
		expect(blockedOn(r, "2026-12-28")).toBe(false);
		expect(blockedOn([], "2026-12-20")).toBe(false);
	});

	it("are checked before saving", () => {
		const t = "2026-12-10";
		expect(blockoutProblem({ startsOn: t, endsOn: t }, t)).toBeNull();
		expect(
			blockoutProblem({ startsOn: "2026-12-12", endsOn: "2026-12-11" }, t),
		).toMatch(/before/);
		expect(
			blockoutProblem({ startsOn: "2026-12-01", endsOn: "2026-12-05" }, t),
		).toMatch(/passed/);
		expect(
			blockoutProblem({ startsOn: "2026-12-10", endsOn: "2028-01-01" }, t),
		).toMatch(/year/);
		expect(
			blockoutProblem({ startsOn: "2029-01-01", endsOn: "2029-01-02" }, t),
		).toMatch(/two years/);
		// Started already but still going: fine.
		expect(
			blockoutProblem({ startsOn: "2026-12-01", endsOn: "2026-12-12" }, t),
		).toBeNull();
	});

	it("read nicely", () => {
		expect(rangeText({ startsOn: "2026-12-24", endsOn: "2026-12-24" })).toBe(
			"Dec 24",
		);
		expect(rangeText({ startsOn: "2026-12-20", endsOn: "2026-12-27" })).toBe(
			"Dec 20 – Dec 27",
		);
		expect(rangeText({ startsOn: "2026-12-30", endsOn: "2027-01-02" })).toBe(
			"Dec 30, 2026 – Jan 2, 2027",
		);
	});
});

describe("scheduling warnings", () => {
	const none = {
		blockedOut: false,
		sameDay: [],
		recentCount: 0,
		declinedHere: false,
	};
	it("are empty when all is well", () => {
		expect(scheduleWarnings(none)).toEqual([]);
		expect(scheduleWarnings({ ...none, recentCount: 2 })).toEqual([]);
	});
	it("list problems, most serious first", () => {
		expect(
			scheduleWarnings({
				blockedOut: true,
				declinedHere: true,
				sameDay: [
					{ positionName: "Greeter", samePlan: true },
					{ positionName: "Vocals", samePlan: false },
				],
				recentCount: 3,
			}),
		).toEqual([
			"blocked out",
			"declined this",
			"already Greeter",
			"serving another service (Vocals)",
			"served 3× in 4 weeks",
		]);
	});
	it("go after the name", () => {
		expect(optionLabel("Mike T", [])).toBe("Mike T");
		expect(optionLabel("Mike T", ["blocked out"])).toBe("Mike T — blocked out");
	});
});

describe("teammates (pastor: adults' first names)", () => {
	const row = (
		personId: string,
		over: Partial<Parameters<typeof visibleTeammates>[0][number]> = {},
	) => ({
		personId,
		firstName: personId,
		nickname: null,
		birthdate: new Date("1990-01-01"),
		positionName: "Greeter",
		status: "confirmed" as const,
		...over,
	});
	it("hide children, people who declined, and yourself", () => {
		const out = visibleTeammates(
			[
				row("Me"),
				row("Kid", { birthdate: new Date("2010-05-01") }),
				row("Nope", { status: "declined" }),
				row("Sam", { positionName: "Vocals", nickname: "Sammy" }),
				row("Ann", { status: "unconfirmed" }),
			],
			"Me",
			today,
		);
		expect(out).toEqual([
			{ firstName: "Ann", positionName: "Greeter" },
			{ firstName: "Sammy", positionName: "Vocals" },
		]);
		// First names only — never a last name.
		expect(JSON.stringify(out)).not.toContain("lastName");
	});
});

describe("reminders", () => {
	it("are due two church-days ahead", () => {
		expect(servingReminderDue("2026-12-13", "2026-12-11")).toBe(true);
		expect(servingReminderDue("2026-12-13", "2026-12-12")).toBe(false);
		expect(servingReminderDue("2027-01-01", "2026-12-30")).toBe(true);
	});
});

describe("messages", () => {
	const s = {
		planTitle: "Sunday Service",
		positionName: "Greeter",
		when: "Sunday, December 13, 2026 at 9:00 AM CST",
		origin: "https://my.heartcitychurch.net",
	};
	it("ask the volunteer to reply", () => {
		const m = scheduledEmail(s);
		expect(m.subject).toBe("You're scheduled: Greeter — Sunday Service");
		expect(m.text).toContain("https://my.heartcitychurch.net/my/serving");
		expect(scheduledPayload(s).url).toBe("/my/serving");
	});
	it("tell parents about their child", () => {
		expect(scheduledEmail({ ...s, childName: "Ella" }).subject).toBe(
			"Ella is scheduled: Greeter — Sunday Service",
		);
		expect(reminderEmail({ ...s, childName: "Ella" }).subject).toContain(
			"Ella is serving",
		);
	});
	it("never name a child to leaders", () => {
		const d = {
			personName: null,
			planId: "p1",
			planTitle: "Sunday Service",
			positionName: "Camera",
			when: "Dec 13",
			origin: "https://leaders.heartcitychurch.net",
		};
		expect(declineLine(d)).toBe(
			"A youth volunteer can't serve Camera at Sunday Service (Dec 13).",
		);
		expect(declineEmail({ ...d, personName: "Mike Thompson" }).text).toContain(
			"https://leaders.heartcitychurch.net/services/p1",
		);
	});
});

describe("covering a spot (docs/07 § 48)", () => {
	const c = (
		personId: string,
		over: Partial<SpotCandidate> = {},
	): SpotCandidate => ({
		personId,
		name: personId,
		isMinor: false,
		blockedOut: false,
		servingThatDay: false,
		recentCount: 0,
		...over,
	});

	it("only free adults other than the person giving it up", () => {
		expect(eligibleForSpot(c("a"), "me")).toBe(true);
		expect(eligibleForSpot(c("me"), "me")).toBe(false);
		expect(eligibleForSpot(c("a", { isMinor: true }), "me")).toBe(false);
		expect(eligibleForSpot(c("a", { blockedOut: true }), "me")).toBe(false);
		expect(eligibleForSpot(c("a", { servingThatDay: true }), "me")).toBe(false);
	});

	it("auto asks whoever served least, then by name", () => {
		expect(
			pickNext(
				[
					c("x", { name: "Zoe", recentCount: 1 }),
					c("y", { name: "Amy", recentCount: 1 }),
					c("z", { name: "Bob", recentCount: 3 }),
					c("k", { name: "Kid", isMinor: true }),
				],
				[],
			)?.name,
		).toBe("Amy");
		expect(pickNext([c("me")], ["me"])).toBeNull();
	});

	it("claiming needs an open spot the team lets people take", () => {
		const on = { signupsOn: true, declineMode: "leader" as const };
		expect(claimAllowed({ ...on, open: 1, anyDeclined: false })).toBe(true);
		expect(claimAllowed({ ...on, open: 2, anyDeclined: true })).toBe(true);
		expect(claimAllowed({ ...on, open: 0, anyDeclined: false })).toBe(false);
		const open = { signupsOn: false, declineMode: "open_to_team" as const };
		expect(claimAllowed({ ...open, open: 1, anyDeclined: true })).toBe(true);
		expect(claimAllowed({ ...open, open: 1, anyDeclined: false })).toBe(false);
		expect(claimAllowed({ ...open, open: 0, anyDeclined: true })).toBe(false);
		expect(
			claimAllowed({
				signupsOn: false,
				declineMode: "auto",
				open: 1,
				anyDeclined: true,
			}),
		).toBe(false);
	});

	it("short names tell teammates apart", () => {
		expect(shortName("Michael", "Mike", "Thompson")).toBe("Mike T.");
		expect(shortName("Ann", null, "")).toBe("Ann");
	});

	it("leaders hear what happened next", () => {
		expect(
			outcomeLine({ kind: "replacement", coverName: "Sarah T." }),
		).toContain("Sarah T. to cover");
		expect(outcomeLine({ kind: "open_to_team", asked: 3 })).toContain(
			"asked 3 people",
		);
		expect(outcomeLine({ kind: "open_to_team", asked: 0 })).toContain(
			"please schedule",
		);
		expect(outcomeLine({ kind: "auto", coverName: null })).toContain(
			"please schedule",
		);
		const d = {
			personName: "Mike Thompson",
			planId: "p1",
			planTitle: "Sunday",
			positionName: "Vocals",
			when: "Dec 13",
			origin: "https://x",
		};
		expect(declineEmail(d).subject).toBe("Open spot: Vocals — Sunday");
		expect(
			declineEmail({ ...d, outcome: { kind: "auto", coverName: "Pat N." } })
				.subject,
		).toBe("Covered: Vocals — Sunday");
		expect(openSpotEmail({ ...d }).text).toContain("https://x/my/serving/open");
		expect(
			claimedLine({
				personName: "Sarah T.",
				positionName: "Vocals",
				planTitle: "Sunday",
				when: "Dec 13",
			}),
		).toBe("Sarah T. signed up for Vocals at Sunday (Dec 13).");
		expect(DECLINE_MODES.map((m) => m.value)).toEqual([
			"leader",
			"replacement",
			"open_to_team",
			"auto",
		]);
	});
});

describe("blockoutDayChoices (docs/07 § 150)", () => {
	it("every Sunday from today, plus other service days in range", () => {
		// 2026-12-30 is a Wednesday; first Sunday is Jan 3.
		expect(
			blockoutDayChoices("2026-12-30", 3, ["2027-01-06", "2027-03-01"]),
		).toEqual(["2027-01-03", "2027-01-06", "2027-01-10", "2027-01-17"]);
		// Today is a Sunday: it counts.
		expect(blockoutDayChoices("2027-01-03", 1)).toEqual(["2027-01-03"]);
	});
	it("dayBlocked checks ranges", () => {
		const r = [{ startsOn: "2027-01-02", endsOn: "2027-01-04" }];
		expect(dayBlocked("2027-01-03", r)).toBe(true);
		expect(dayBlocked("2027-01-05", r)).toBe(false);
	});
});
