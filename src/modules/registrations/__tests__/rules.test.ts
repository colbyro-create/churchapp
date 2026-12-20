import { describe, expect, it } from "vitest";
import {
	answerText,
	checkAnswers,
	formatCost,
	parseCost,
	placeGroup,
	promotable,
	signupWindow,
	spotsLeft,
	waitlistPositions,
} from "../rules";

const d = (s: string) => new Date(`2027-01-${s}:00Z`);
const win = {
	isClosed: false,
	opensAt: null,
	closesAt: null,
	eventStartsAt: d("20T18:00"),
	eventApproved: true,
};

describe("signupWindow", () => {
	it("open until the event starts by default", () => {
		expect(signupWindow(win, d("20T17:59"))).toEqual({ open: true });
		expect(signupWindow(win, d("20T18:00"))).toEqual({
			open: false,
			reason: "ended",
		});
	});
	it("a draft is never open, whatever else is set (docs/07 § 97)", () => {
		expect(signupWindow({ ...win, draft: true }, d("10T12:00"))).toEqual({
			open: false,
			reason: "draft",
		});
		expect(
			signupWindow({ ...win, draft: true, isClosed: true }, d("10T12:00")),
		).toMatchObject({ reason: "draft" });
		expect(signupWindow({ ...win, draft: false }, d("10T12:00"))).toEqual({
			open: true,
		});
	});
	it("respects open/close dates, the manual close and approval", () => {
		expect(
			signupWindow({ ...win, opensAt: d("10T12:00") }, d("09T12:00")),
		).toMatchObject({ reason: "not_yet" });
		expect(
			signupWindow({ ...win, closesAt: d("15T00:00") }, d("16T00:00")),
		).toMatchObject({ reason: "ended" });
		expect(
			signupWindow({ ...win, isClosed: true }, d("01T00:00")),
		).toMatchObject({ reason: "closed" });
		expect(
			signupWindow({ ...win, eventApproved: false }, d("01T00:00")),
		).toMatchObject({ reason: "pending" });
	});
});

describe("placeGroup", () => {
	const c = {
		capacity: 10,
		confirmed: 7,
		waitlistEnabled: true,
		waiting: false,
	};
	it("no limit → always in", () => {
		expect(placeGroup({ ...c, capacity: null }, 50)).toBe("confirmed");
	});
	it("fits → confirmed; doesn't → waitlist or full", () => {
		expect(placeGroup(c, 3)).toBe("confirmed");
		expect(placeGroup(c, 4)).toBe("waitlisted");
		expect(placeGroup({ ...c, waitlistEnabled: false }, 4)).toBe("full");
	});
	it("a family isn't split", () => {
		expect(placeGroup({ ...c, confirmed: 9 }, 2)).toBe("waitlisted");
	});
	it("newcomers don't jump people already waiting", () => {
		expect(placeGroup({ ...c, waiting: true }, 1)).toBe("waitlisted");
	});
	it("spots left", () => {
		expect(spotsLeft(10, 12)).toBe(0);
		expect(spotsLeft(null, 3)).toBeNull();
	});
});

describe("promotable", () => {
	const g = (groupId: string, size: number, day: string) => ({
		groupId,
		size,
		queuedAt: d(`${day}T00:00`),
	});
	it("fills open spots in line order, letting smaller groups past a big one", () => {
		const line = [
			g("big", 4, "03"),
			g("first", 1, "02"),
			g("small", 2, "04"),
			g("late", 1, "05"),
		];
		expect(promotable(10, 7, line)).toEqual(["first", "small"]);
	});
	it("nothing when full; everyone when there's no limit", () => {
		expect(promotable(5, 5, [g("a", 1, "01")])).toEqual([]);
		expect(promotable(null, 5, [g("a", 1, "01"), g("b", 3, "02")])).toEqual([
			"a",
			"b",
		]);
	});
	it("places in line", () => {
		const pos = waitlistPositions([g("b", 1, "05"), g("a", 3, "02")]);
		expect([...pos]).toEqual([
			["a", 1],
			["b", 2],
		]);
	});
});

describe("checkAnswers", () => {
	const qs = [
		{
			id: "shirt",
			label: "T-shirt size",
			kind: "choice" as const,
			options: ["S", "M", "L"],
			required: true,
		},
		{
			id: "first",
			label: "First time?",
			kind: "yesno" as const,
			options: [],
			required: false,
		},
		{
			id: "note",
			label: "Anything else",
			kind: "text" as const,
			options: [],
			required: false,
		},
	];
	it("asks each person the required questions", () => {
		const r = checkAnswers(qs, ["a", "b"], {
			a: { shirt: "M", first: "yes", note: "  hi " },
			b: {},
		});
		expect(r.values.a).toEqual({ shirt: "M", first: "yes", note: "hi" });
		expect(r.errors).toEqual([
			{
				personId: "b",
				questionId: "shirt",
				message: 'Please answer "T-shirt size".',
			},
		]);
	});
	it("rejects made-up choices", () => {
		const r = checkAnswers(qs, ["a"], { a: { shirt: "XXL", first: "maybe" } });
		expect(r.errors.map((e) => e.questionId)).toEqual(["shirt", "first"]);
	});
});

describe("more question types (docs/07 § 114)", () => {
	const q = (id: string, kind: string, options: string[] = []) => ({
		id,
		label: id,
		kind: kind as "text",
		options,
		required: false,
	});
	const qs = [
		q("picks", "checkboxes", ["Pizza", "Tacos", "Salad"]),
		q("count", "number"),
		q("day", "date"),
		q("phone", "phone"),
		q("email", "email"),
		q("addr", "address"),
		q("story", "long_text"),
	];
	it("accepts good answers and tidies them", () => {
		const r = checkAnswers(qs, ["a"], {
			a: {
				picks: "Tacos\nPizza\nTacos",
				count: "3",
				day: "2027-03-04",
				phone: "(979) 555-0100",
				email: "sam@example.com",
				addr: "1 Main St\nAngleton TX",
				story: "Line one\n\nLine two",
			},
		});
		expect(r.errors).toEqual([]);
		expect(r.values.a?.picks).toBe("Tacos\nPizza");
		expect(r.values.a?.story).toContain("\n");
	});
	it("rejects bad ones", () => {
		const r = checkAnswers(qs, ["a"], {
			a: {
				picks: "Burgers",
				count: "lots",
				day: "2027-02-30",
				phone: "12",
				email: "not-an-email",
			},
		});
		expect(r.errors.map((e) => e.questionId)).toEqual([
			"picks",
			"count",
			"day",
			"phone",
			"email",
		]);
	});
	it("shows answers in plain words", () => {
		expect(answerText("yesno", "yes")).toBe("Yes");
		expect(answerText("checkboxes", "Pizza\nTacos")).toBe("Pizza, Tacos");
		expect(answerText("date", "2027-03-04")).toBe("Mar 4, 2027");
		expect(answerText("address", "1 Main St\nAngleton TX")).toBe(
			"1 Main St, Angleton TX",
		);
		expect(answerText("text", "hi")).toBe("hi");
	});
});

describe("cost", () => {
	it("formats and parses", () => {
		expect(formatCost(null)).toBe("Free");
		expect(formatCost(2500)).toBe("$25");
		expect(formatCost(1250)).toBe("$12.50");
		expect(parseCost("$12.50")).toBe(1250);
		expect(parseCost("")).toBeNull();
		expect(parseCost("0")).toBeNull();
		expect(parseCost("ten")).toBe("invalid");
	});
});
