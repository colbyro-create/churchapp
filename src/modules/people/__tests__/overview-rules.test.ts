import { describe, expect, it } from "vitest";
import {
	arcPath,
	CHART_COLORS,
	CHART_NEUTRAL,
	niceScale,
	statusSlices,
	timeAgo,
} from "../overview-rules";

const now = new Date("2026-12-12T18:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);

describe("timeAgo", () => {
	it("reads like Planning Center", () => {
		expect(timeAgo(ago(10_000), now)).toBe("just now");
		expect(timeAgo(ago(5 * 60_000), now)).toBe("5 minutes ago");
		expect(timeAgo(ago(8 * 3_600_000), now)).toBe("about 8 hours ago");
		expect(timeAgo(ago(3 * 86_400_000), now)).toBe("3 days ago");
		expect(timeAgo(ago(1 * 86_400_000), now)).toBe("1 day ago");
		expect(timeAgo(ago(65 * 86_400_000), now)).toBe("2 months ago");
		expect(timeAgo(ago(800 * 86_400_000), now)).toBe("2 years ago");
		expect(timeAgo(new Date(now.getTime() + 5000), now)).toBe("just now");
	});
});

describe("niceScale", () => {
	it("rounds the top up to a tidy step", () => {
		expect(niceScale(340)).toEqual({
			top: 400,
			steps: [0, 100, 200, 300, 400],
		});
		expect(niceScale(7).top).toBeGreaterThanOrEqual(7);
		expect(niceScale(0).top).toBe(5);
		const s = niceScale(3);
		expect(s.steps[0]).toBe(0);
		expect(s.steps.at(-1)).toBe(s.top);
	});
});

describe("statusSlices", () => {
	it("colors statuses in order and keeps 'No status' gray", () => {
		const s = statusSlices([
			{ key: "Visitor", label: "Visitor", count: 2 },
			{ key: "Member", label: "Member", count: 0 },
			{ key: "none", label: "No status", count: 4 },
		]);
		expect(s.map((x) => [x.label, x.color])).toEqual([
			["Visitor", CHART_COLORS[0]],
			["Member", CHART_COLORS[1]],
			["No status", CHART_NEUTRAL],
		]);
	});
	it("folds statuses past the fourth into Other", () => {
		const s = statusSlices(
			["A", "B", "C", "D", "E", "F"].map((k) => ({
				key: k,
				label: k,
				count: 1,
			})),
		);
		expect(s).toHaveLength(5);
		expect(s[4]).toMatchObject({ label: "Other / no status", count: 2 });
	});
});

describe("arcPath", () => {
	it("draws a closed ring slice", () => {
		const d = arcPath(0, 0.25, 50, 30);
		expect(d.startsWith("M 50.00 0.00")).toBe(true);
		expect(d.endsWith("Z")).toBe(true);
	});
});
