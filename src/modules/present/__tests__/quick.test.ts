import { describe, expect, it } from "vitest";
import {
	COMING_UP_SHOWN,
	comingUp,
	isQuickShow,
	QUICK_SHOW_ID,
} from "../quick";

describe("quick show + coming up (docs/07 § 129)", () => {
	it("knows the quick show id", () => {
		expect(isQuickShow(QUICK_SHOW_ID)).toBe(true);
		expect(isQuickShow("seed-plan-sunday")).toBe(false);
	});
	it("shows the next 4 and counts the rest", () => {
		const rows = [1, 2, 3, 4, 5, 6, 7];
		expect(COMING_UP_SHOWN).toBe(4);
		expect(comingUp(rows, false)).toEqual({ shown: [1, 2, 3, 4], hidden: 3 });
		expect(comingUp(rows, true)).toEqual({ shown: rows, hidden: 0 });
		expect(comingUp([1, 2], false)).toEqual({ shown: [1, 2], hidden: 0 });
	});
});
