import { describe, expect, it } from "vitest";
import {
	addDays,
	attendanceNudgeDue,
	attendanceRate,
	meetingDates,
	reminderDue,
	rsvpCounts,
} from "../events-rules";

describe("meetingDates", () => {
	it("weekly and every other week from the next matching day", () => {
		// 2026-12-10 is a Thursday; Sunday = 0.
		expect(meetingDates({ every: "weekly", day: 0 }, "2026-12-10", 3)).toEqual([
			"2026-12-13",
			"2026-12-20",
			"2026-12-27",
		]);
		expect(
			meetingDates({ every: "biweekly", day: 4 }, "2026-12-10", 2),
		).toEqual(["2026-12-10", "2026-12-24"]);
	});
	it("monthly keeps the nth weekday and crosses the year", () => {
		// 2nd Tuesday: Dec 8 is the 2nd Tuesday of Dec 2026, but we start Dec 10.
		expect(meetingDates({ every: "monthly", day: 2 }, "2026-12-10", 3)).toEqual(
			["2026-12-15", "2027-01-19", "2027-02-16"],
		);
	});
	it("addDays handles month ends", () => {
		expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
		expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
	});
});

describe("RSVPs and reminders", () => {
	it("counts responses; guests only for yes/maybe", () => {
		expect(
			rsvpCounts([
				{ response: "yes", guests: 2 },
				{ response: "maybe", guests: 1 },
				{ response: "no", guests: 3 },
			]),
		).toEqual({ yes: 1, maybe: 1, no: 1, guests: 3 });
	});
	it("reminder from N days before until the day, once", () => {
		const e = {
			reminderDaysBefore: 3,
			reminderSentAt: null,
			canceled: false,
			startKey: "2026-12-20",
		};
		expect(reminderDue(e, "2026-12-16")).toBe(false);
		expect(reminderDue(e, "2026-12-17")).toBe(true);
		expect(reminderDue(e, "2026-12-20")).toBe(true);
		expect(reminderDue(e, "2026-12-21")).toBe(false);
		expect(
			reminderDue({ ...e, reminderSentAt: new Date() }, "2026-12-18"),
		).toBe(false);
		expect(reminderDue({ ...e, reminderDaysBefore: null }, "2026-12-18")).toBe(
			false,
		);
		expect(reminderDue({ ...e, canceled: true }, "2026-12-18")).toBe(false);
	});
	it("attendance nudge after it ends, within a week, once", () => {
		const ended = new Date("2026-12-10T02:00:00Z");
		const e = {
			groupWantsIt: true,
			attendanceTakenAt: null,
			attendanceReminderSentAt: null,
			canceled: false,
			endsAt: ended,
		};
		expect(attendanceNudgeDue(e, new Date("2026-12-10T14:00:00Z"))).toBe(true);
		expect(attendanceNudgeDue(e, new Date("2026-12-09T14:00:00Z"))).toBe(false);
		expect(attendanceNudgeDue(e, new Date("2026-12-20T14:00:00Z"))).toBe(false);
		expect(
			attendanceNudgeDue(
				{ ...e, attendanceTakenAt: ended },
				new Date("2026-12-10T14:00:00Z"),
			),
		).toBe(false);
		expect(attendanceRate(3, 4)).toBe(75);
		expect(attendanceRate(0, 0)).toBeNull();
	});
});
