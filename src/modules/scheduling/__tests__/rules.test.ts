import { describe, expect, it } from "vitest";
import {
	blockedOn,
	blockoutProblem,
	declineEmail,
	declineLine,
	optionLabel,
	rangeText,
	reminderEmail,
	scheduledEmail,
	scheduledPayload,
	scheduleWarnings,
	servingReminderDue,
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
