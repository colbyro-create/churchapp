import { describe, expect, it } from "vitest";
import {
	createdLabel,
	lastScheduledLabel,
	parseTeamView,
	personInitials,
	sortPeople,
} from "../team-format";

describe("team page helpers", () => {
	it("shows dates in church time", () => {
		expect(lastScheduledLabel(new Date("2026-04-18T23:00:00Z"))).toBe(
			"Apr 18, 2026 6:00 PM",
		);
		expect(lastScheduledLabel(null)).toBe("—");
		// 1 AM UTC is still the day before in Texas.
		expect(createdLabel(new Date("2026-03-02T01:00:00Z"))).toBe("Mar 1, 2026");
	});

	it("makes initials", () => {
		expect(personInitials("ava", "Bell")).toBe("AB");
		expect(personInitials("", "")).toBe("?");
	});

	it("sorts by first or last name", () => {
		const rows = [
			{ firstName: "Zoe", lastName: "Adams" },
			{ firstName: "Amy", lastName: "Young" },
			{ firstName: "Amy", lastName: "Brown" },
		];
		expect(sortPeople(rows, "first").map((r) => r.lastName)).toEqual([
			"Brown",
			"Young",
			"Adams",
		]);
		expect(sortPeople(rows, "last").map((r) => r.lastName)).toEqual([
			"Adams",
			"Brown",
			"Young",
		]);
	});

	it("only opens positions on this team", () => {
		expect(parseTeamView(undefined, ["p1"])).toEqual({ kind: "all" });
		expect(parseTeamView("leaders", ["p1"])).toEqual({ kind: "leaders" });
		expect(parseTeamView("p1", ["p1"])).toEqual({ kind: "position", id: "p1" });
		expect(parseTeamView("other", ["p1"])).toEqual({ kind: "all" });
	});
});
