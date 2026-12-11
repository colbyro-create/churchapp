import { describe, expect, it } from "vitest";
import {
	clock,
	decisionEmail,
	describeWhen,
	staffAlert,
	timingProblem,
	toEventForm,
} from "../rules";

const t = {
	startDate: "2027-01-09",
	endDate: null,
	startTime: "18:00",
	endTime: "21:00",
};

describe("facility request rules (docs/07 § 52)", () => {
	it("checks the dates and times", () => {
		expect(timingProblem(t, "2026-12-11")).toBeNull();
		expect(timingProblem(t, "2027-01-10")?.field).toBe("startDate");
		expect(timingProblem({ ...t, endTime: "17:00" }, "2026-12-11")?.field).toBe(
			"endTime",
		);
		expect(
			timingProblem({ ...t, endDate: "2027-01-08" }, "2026-12-11")?.field,
		).toBe("endDate");
		// Overnight across two days is fine.
		expect(
			timingProblem(
				{ ...t, endDate: "2027-01-10", endTime: "09:00" },
				"2026-12-11",
			),
		).toBeNull();
		expect(
			timingProblem({ ...t, startDate: "2029-06-01" }, "2026-12-11")?.field,
		).toBe("startDate");
	});

	it("writes times the way people read them", () => {
		expect(clock("18:30")).toBe("6:30 PM");
		expect(clock("00:05")).toBe("12:05 AM");
		expect(clock("12:00")).toBe("12:00 PM");
		expect(describeWhen(t)).toBe("Sat, Jan 9, 2027 · 6:00 PM – 9:00 PM");
	});

	it("makes a private event unless they choose public", () => {
		const choice = {
			name: "Smith baby shower",
			calendarId: "cal",
			isPublic: false,
			resourceIds: ["hall"],
			allowConflicts: false,
		};
		const f = toEventForm({ ...t, description: "Shower" }, choice);
		expect(f).toMatchObject({
			name: "Smith baby shower",
			startDate: "2027-01-09",
			endDate: "2027-01-09",
			startTime: "18:00",
			endTime: "21:00",
			hideFromPublic: true,
			resourceIds: ["hall"],
			repeat: "none",
		});
		expect(
			toEventForm({ ...t, description: null }, { ...choice, isPublic: true })
				.hideFromPublic,
		).toBe(false);
	});

	it("emails say what was decided; staff alerts link to the inbox", () => {
		const s = { ...t, name: "Ann", eventName: "Shower" };
		expect(decisionEmail(s, true, null).subject).toBe("Approved: Shower");
		expect(decisionEmail(s, false, "Booked that day.").text).toContain(
			"Booked that day.",
		);
		const a = staffAlert(s, "https://leaders.example");
		expect(a.email.text).toContain("https://leaders.example/calendar/requests");
		expect(a.push.url).toBe("/calendar/requests");
	});
});
