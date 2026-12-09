import { describe, expect, it } from "vitest";
import { startOfDay } from "../grid";
import { summarizeMonth } from "../share/summary";

const tz = "America/Chicago";
const sunday = (d: number) => ({
	name: "Sunday Service",
	color: "#0197B2",
	allDay: false,
	startsAt: new Date(`2027-01-${String(d).padStart(2, "0")}T16:00:00Z`), // 10 AM CST
	endsAt: null,
});

describe("summarizeMonth", () => {
	it("folds weekly repeats and describes one-offs", () => {
		const lines = summarizeMonth(
			[
				{
					name: "Contend Men's Breakfast",
					color: "#111111",
					allDay: false,
					startsAt: new Date("2027-01-16T15:00:00Z"),
					endsAt: new Date("2027-01-16T16:30:00Z"),
				},
				...[3, 10, 17, 24, 31].map(sunday),
				{
					name: "21 Days of Prayer & Fasting",
					color: "#F5B841",
					allDay: true,
					startsAt: startOfDay("2027-01-03", tz),
					endsAt: startOfDay("2027-01-25", tz),
				},
			],
			tz,
		);
		expect(lines.map((l) => [l.name, l.when, l.detail])).toEqual([
			["Sunday Service", "Every Sunday · 10 AM", "Jan 3 · 10 · 17 · 24 · 31"],
			["21 Days of Prayer & Fasting", "Jan 3–24", "All days"],
			["Contend Men's Breakfast", "Sat · Jan 16", "9–10:30 AM"],
		]);
	});
});
