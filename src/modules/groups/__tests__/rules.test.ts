import { describe, expect, it } from "vitest";
import {
	canSeeGroup,
	crossedAlert,
	enrollment,
	isShareableGroup,
	joinOutcome,
	scheduleText,
	visibleRoster,
} from "../rules";

describe("joinOutcome", () => {
	it("open joins now, request waits, closed refuses", () => {
		expect(joinOutcome("open")).toBe("active");
		expect(joinOutcome("request")).toBe("pending");
		expect(joinOutcome("closed")).toBe("refused");
	});
});

describe("visibleRoster", () => {
	const rows = [
		{ personId: "adult", isChild: false, householdId: "h1" },
		{ personId: "my-kid", isChild: true, householdId: "h2" },
		{ personId: "other-kid", isChild: true, householdId: "h3" },
	];
	it("hides other people's children from ordinary members", () => {
		const r = visibleRoster(rows, {
			seesMinors: false,
			familyPersonIds: new Set(["me", "my-kid"]),
		});
		expect(r.shown.map((x) => x.personId)).toEqual(["adult", "my-kid"]);
		expect(r.hiddenChildren).toBe(1);
	});
	it("staff see everyone", () => {
		const r = visibleRoster(rows, {
			seesMinors: true,
			familyPersonIds: new Set(),
		});
		expect(r.shown).toHaveLength(3);
		expect(r.hiddenChildren).toBe(0);
	});
});

describe("scheduleText", () => {
	const base = {
		meetsEvery: null,
		meetsDay: null,
		meetsStart: null,
		meetsEnd: null,
		schedule: null,
	} as const;
	it("reads like Planning Center", () => {
		expect(
			scheduleText({
				...base,
				meetsEvery: "weekly",
				meetsDay: 0,
				meetsStart: "19:00",
				meetsEnd: "20:00",
			}),
		).toBe("Meets weekly on Sundays from 7–8 PM");
		expect(
			scheduleText({
				...base,
				meetsEvery: "biweekly",
				meetsDay: 2,
				meetsStart: "11:30",
				meetsEnd: "13:00",
				schedule: "Starts Jan 12",
			}),
		).toBe(
			"Meets every other week on Tuesdays from 11:30 AM–1 PM · Starts Jan 12",
		);
		expect(scheduleText({ ...base, schedule: "Tuesdays at 7" })).toBe(
			"Tuesdays at 7",
		);
		expect(scheduleText(base)).toBeNull();
	});
});

describe("enrollment", () => {
	const g = {
		joinMode: "open" as const,
		autoCloseOn: null,
		closeAtCount: null,
	};
	it("closed by hand, by date (on the day), or when full", () => {
		expect(enrollment(g, 3, "2026-12-10")).toEqual({
			open: true,
			mode: "open",
		});
		expect(enrollment({ ...g, joinMode: "closed" }, 0, "2026-12-10").open).toBe(
			false,
		);
		expect(
			enrollment({ ...g, autoCloseOn: "2026-12-10" }, 0, "2026-12-09").open,
		).toBe(true);
		expect(
			enrollment({ ...g, autoCloseOn: "2026-12-10" }, 0, "2026-12-10"),
		).toEqual({
			open: false,
			reason: "date",
		});
		expect(enrollment({ ...g, closeAtCount: 3 }, 3, "2026-12-10")).toEqual({
			open: false,
			reason: "full",
		});
	});
	it("alerts once when crossing the number", () => {
		expect(crossedAlert(10, 10, 11)).toBe(true);
		expect(crossedAlert(10, 11, 12)).toBe(false);
		expect(crossedAlert(null, 1, 100)).toBe(false);
	});
	it("private groups only for people in them and staff", () => {
		expect(
			canSeeGroup("link", { familyInGroup: false, leaderViewer: false }),
		).toBe(true);
		expect(
			canSeeGroup("private", { familyInGroup: false, leaderViewer: false }),
		).toBe(false);
		expect(
			canSeeGroup("private", { familyInGroup: true, leaderViewer: false }),
		).toBe(true);
	});
});

describe("isShareableGroup (docs/07 § 112)", () => {
	it("Public and Link only groups share their events; Private and the prayer group don't", () => {
		expect(isShareableGroup({ visibility: "public" })).toBe(true);
		expect(isShareableGroup({ visibility: "link" })).toBe(true);
		expect(isShareableGroup({ visibility: "private" })).toBe(false);
		expect(isShareableGroup({ visibility: "public", everyone: true })).toBe(
			false,
		);
	});
});
