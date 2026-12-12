import { describe, expect, it } from "vitest";
import {
	checkAnswer,
	checkAnswers,
	displayAnswer,
	type FieldDef,
	parseOptions,
	personDetails,
	readAnswers,
	staffAlertEmail,
	staffAlertPayload,
	TEMPLATES,
} from "../rules";

const field = (over: Partial<FieldDef>): FieldDef => ({
	id: "f1",
	label: "Q",
	type: "short_text",
	options: [],
	required: false,
	mapsTo: null,
	...over,
});

describe("checkAnswer", () => {
	it("requires required answers and trims text", () => {
		expect(checkAnswer(field({ required: true }), " ")).toEqual({
			problem: 'Please answer "Q".',
		});
		expect(checkAnswer(field({}), "  hi  ")).toEqual({ value: "hi" });
		expect(checkAnswer(field({}), undefined)).toEqual({ value: null });
	});

	it("checks emails, phones, dates and numbers", () => {
		expect(checkAnswer(field({ type: "email" }), "A@B.co")).toEqual({
			value: "a@b.co",
		});
		expect("problem" in checkAnswer(field({ type: "email" }), "nope")).toBe(
			true,
		);
		expect(checkAnswer(field({ type: "phone" }), "(979) 555-0100")).toEqual({
			value: "(979) 555-0100",
		});
		expect("problem" in checkAnswer(field({ type: "phone" }), "12")).toBe(true);
		expect(checkAnswer(field({ type: "date" }), "2020-02-29")).toEqual({
			value: "2020-02-29",
		});
		expect("problem" in checkAnswer(field({ type: "date" }), "02/29")).toBe(
			true,
		);
		expect("problem" in checkAnswer(field({ type: "number" }), "1e5")).toBe(
			true,
		);
	});

	it("only accepts listed choices", () => {
		const choice = field({ type: "choice", options: ["A", "B"] });
		expect(checkAnswer(choice, "A")).toEqual({ value: "A" });
		expect("problem" in checkAnswer(choice, "C")).toBe(true);
		const boxes = field({
			type: "checkboxes",
			options: ["A", "B"],
			required: true,
		});
		expect(checkAnswer(boxes, ["A", "A", "B"])).toEqual({ value: ["A", "B"] });
		expect("problem" in checkAnswer(boxes, [])).toBe(true);
		expect("problem" in checkAnswer(boxes, ["A", "Z"])).toBe(true);
		expect(checkAnswer(field({ type: "yes_no" }), "yes")).toEqual({
			value: "yes",
		});
		expect("problem" in checkAnswer(field({ type: "yes_no" }), "maybe")).toBe(
			true,
		);
	});

	it("limits long text", () => {
		expect(
			"problem" in checkAnswer(field({ type: "long_text" }), "x".repeat(4001)),
		).toBe(true);
	});
});

describe("checkAnswers + personDetails", () => {
	const fields: FieldDef[] = [
		field({ id: "h", type: "heading", label: "Welcome" }),
		field({ id: "fn", mapsTo: "first_name", required: true }),
		field({ id: "em", type: "email", mapsTo: "email" }),
		field({ id: "x", label: "Other" }),
	];

	it("skips headings, keeps labels, and stops at the first problem", () => {
		const bad = checkAnswers(fields, {});
		expect(bad).toEqual({
			ok: false,
			fieldId: "fn",
			message: 'Please answer "Q".',
		});
		const ok = checkAnswers(fields, { fn: "Ann", em: "ANN@x.org", x: "" });
		expect(ok.ok).toBe(true);
		if (!ok.ok) return;
		expect(ok.answers.map((a) => a.fieldId)).toEqual(["fn", "em", "x"]);
		expect(personDetails(fields, ok.answers)).toEqual({
			first_name: "Ann",
			email: "ann@x.org",
		});
	});

	it("ignores answers to questions that aren't on the form", () => {
		const ok = checkAnswers(fields, { fn: "Ann", sneaky: "x" });
		expect(ok.ok && ok.answers.some((a) => a.fieldId === "sneaky")).toBe(false);
	});
});

describe("helpers", () => {
	it("displays answers", () => {
		expect(displayAnswer({ type: "yes_no", value: "no" })).toBe("No");
		expect(displayAnswer({ type: "checkboxes", value: ["A", "B"] })).toBe(
			"A, B",
		);
		expect(displayAnswer({ type: "date", value: "2026-12-25" })).toBe(
			"December 25, 2026",
		);
		expect(displayAnswer({ type: "short_text", value: null })).toBe("—");
	});

	it("reads stored answers safely", () => {
		expect(readAnswers(null)).toEqual([]);
		expect(
			readAnswers([
				{ fieldId: "a", label: "A", type: "short_text", value: "1" },
				5,
			]),
		).toHaveLength(1);
	});

	it("parses choices one per line", () => {
		expect(parseOptions(" A \n\nB\r\nA\n")).toEqual(["A", "B"]);
	});

	it("templates with names fill name + email", () => {
		for (const t of TEMPLATES.filter((x) => x.key !== "blank")) {
			const maps = t.fields.map((f) => f.mapsTo);
			expect(maps).toEqual(
				expect.arrayContaining(["first_name", "last_name", "email"]),
			);
		}
	});

	it("staff alerts carry the name only, never answers", () => {
		const t = {
			formTitle: "Connect card",
			personName: null,
			origin: "https://x",
			path: "/people/forms/1/responses/2",
		};
		expect(staffAlertEmail(t).subject).toBe("New Connect card: Someone");
		expect(staffAlertPayload({ ...t, personName: "Ann Lee" }).body).toBe(
			"Ann Lee sent the form.",
		);
	});
});
