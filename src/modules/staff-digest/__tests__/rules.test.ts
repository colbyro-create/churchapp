import { describe, expect, it } from "vitest";
import { type DigestData, digestEmail, digestWeek } from "../rules";

const tz = "America/Chicago";

describe("digestWeek", () => {
	it("keys the week by its Monday, in church time", () => {
		// Mon Dec 14 2026, 9am Central.
		expect(digestWeek(new Date("2026-12-14T15:00:00Z"), tz)).toEqual({
			weekKey: "2026-12-14",
			isMonday: true,
		});
		// Sun Dec 20, 11pm Central = Mon 05:00 UTC: still Sunday.
		expect(digestWeek(new Date("2026-12-21T05:00:00Z"), tz)).toEqual({
			weekKey: "2026-12-14",
			isMonday: false,
		});
	});
});

describe("digestEmail", () => {
	const data: DigestData = {
		newPeople: { adults: ["Ann Lee"], adultCount: 3, children: 2 },
		plans: [
			{
				title: "Sunday Service",
				when: "Sun, Dec 20",
				waiting: 2,
				declined: 1,
				people: 9,
			},
		],
		unplannedSundays: ["Dec 27"],
		signups: [{ name: "Marriage Night", count: 4 }],
		waiting: {
			prayer: 2,
			forms: 0,
			approvals: 1,
			facility: 0,
			overdueTasks: 1,
		},
	};
	it("counts children without naming them and never includes prayer text", () => {
		const { subject, text } = digestEmail(data, "https://leaders.example");
		expect(subject).toBe("This week at Heart City: 5 new people, 4 sign-ups");
		expect(text).toContain("  • Ann Lee");
		expect(text).toContain("  • and 2 more");
		expect(text).toContain("  • 2 children");
		expect(text).toContain("9 people scheduled (2 waiting, 1 said no)");
		expect(text).toContain("1 Sunday in the next 4 weeks with no plan: Dec 27");
		expect(text).toContain("  • 2 prayer requests");
		expect(text).toContain("1 event to approve");
		expect(text).toContain("https://leaders.example/");
	});
	it("says all caught up when nothing waits", () => {
		const { text } = digestEmail(
			{
				...data,
				waiting: {
					prayer: 0,
					forms: 0,
					approvals: 0,
					facility: 0,
					overdueTasks: 0,
				},
			},
			"https://x",
		);
		expect(text).toContain("Nothing — all caught up");
	});
});
