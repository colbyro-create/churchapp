import { describe, expect, it } from "vitest";
import {
	acceptLine,
	gapAlertDue,
	gapDaysLabel,
	gapLines,
	visibleTeamIds,
} from "../team-rules";

describe("gap alerts", () => {
	it("is due from today up to N days ahead", () => {
		expect(gapAlertDue("2027-01-10", "2027-01-07", 3)).toBe(true);
		expect(gapAlertDue("2027-01-07", "2027-01-07", 3)).toBe(true);
		expect(gapAlertDue("2027-01-11", "2027-01-07", 3)).toBe(false);
		expect(gapAlertDue("2027-01-06", "2027-01-07", 3)).toBe(false);
	});
	it("lists only positions with a gap, counts only", () => {
		expect(
			gapLines([
				{ name: "Vocals", open: 1, waiting: 2 },
				{ name: "Camera", open: 0, waiting: 0 },
				{ name: "Bass", open: 0, waiting: 1 },
			]),
		).toEqual(["Bass: 1 hasn't replied", "Vocals: 1 open, 2 haven't replied"]);
	});
	it("labels", () => {
		expect(gapDaysLabel(null)).toBe("Off");
		expect(gapDaysLabel(1)).toBe("1 day before");
		expect(gapDaysLabel(5)).toBe("5 days before");
	});
});

describe("who scheduled people see", () => {
	it("everyone unless every team they serve on is team only", () => {
		expect(visibleTeamIds([])).toBeNull();
		expect(
			visibleTeamIds([
				{ id: "a", viewerAccess: "team_only" },
				{ id: "b", viewerAccess: "full_plan" },
			]),
		).toBeNull();
		expect(
			visibleTeamIds([
				{ id: "a", viewerAccess: "team_only" },
				{ id: "c", viewerAccess: "team_only" },
			]),
		).toEqual(new Set(["a", "c"]));
		expect(
			visibleTeamIds([{ id: null, viewerAccess: "team_only" }]),
		).toBeNull();
	});
});

describe("accept message", () => {
	it("never names a child", () => {
		const a = {
			planTitle: "Sunday",
			positionName: "Vocals",
			when: "Sun",
			origin: "https://x",
			path: "/services/p",
		};
		expect(acceptLine({ ...a, personName: null })).toMatch(
			/^A youth volunteer/,
		);
		expect(acceptLine({ ...a, personName: "Pat Lee" })).toMatch(/^Pat Lee/);
	});
});
