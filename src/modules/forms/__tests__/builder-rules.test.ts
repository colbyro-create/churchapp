// Forms v2 (docs/07 § 135): palette, workflow questions, show-only-if,
// profile fields and the new question types.

import { describe, expect, it } from "vitest";
import {
	CONTACT_FIELDS,
	checkAnswer,
	checkAnswers,
	conditionChoices,
	countAutomations,
	displayAnswer,
	type FieldDef,
	isLocked,
	isShown,
	PALETTE,
	PERSON_FIELDS,
	profileFill,
	readShowIf,
	readWorkflowMap,
	workflowsFor,
} from "../rules";
import { paletteFieldSchema } from "../schema";

const field = (over: Partial<FieldDef>): FieldDef => ({
	id: "f1",
	label: "Q",
	type: "short_text",
	options: [],
	required: false,
	mapsTo: null,
	...over,
});

describe("blank start + palette", () => {
	it("always asks first name, last name and email, which can't be removed", () => {
		expect(CONTACT_FIELDS.map((f) => f.mapsTo)).toEqual([
			"first_name",
			"last_name",
			"email",
		]);
		for (const f of CONTACT_FIELDS) expect(isLocked(f)).toBe(true);
		expect(isLocked({ mapsTo: "phone" })).toBe(false);
		expect(isLocked({ mapsTo: null })).toBe(false);
	});

	it("every palette item is accepted by the schema and fits its profile detail", () => {
		for (const p of PALETTE) {
			expect(
				paletteFieldSchema.safeParse({ formId: "x", key: p.key }).success,
			).toBe(true);
			if (p.make.mapsTo) {
				const pf = PERSON_FIELDS.find((x) => x.value === p.make.mapsTo);
				expect(pf?.types).toContain(p.make.type);
			}
			// Workflow questions start with an empty map; others have none.
			expect(p.make.workflowMap !== null).toBe(p.group === "workflow");
		}
	});
});

describe("workflow questions", () => {
	const fields = [
		field({
			id: "a",
			type: "checkboxes",
			options: ["Get baptized", "Serve", "Talk to a pastor"],
			workflowMap: { "Get baptized": "wf-bap", Serve: "wf-serve" },
		}),
		field({
			id: "b",
			type: "single_checkbox",
			workflowMap: { yes: "wf-bap" },
		}),
		field({ id: "c", type: "short_text" }),
	];

	it("adds people only for the answers they picked, each workflow once", () => {
		expect(
			workflowsFor(fields, [
				{
					fieldId: "a",
					label: "",
					type: "checkboxes",
					value: ["Get baptized", "Talk to a pastor"],
				},
				{ fieldId: "b", label: "", type: "single_checkbox", value: "yes" },
			]),
		).toEqual(["wf-bap"]);
		expect(
			workflowsFor(fields, [
				{ fieldId: "a", label: "", type: "checkboxes", value: ["Serve"] },
				{ fieldId: "b", label: "", type: "single_checkbox", value: null },
			]),
		).toEqual(["wf-serve"]);
		expect(workflowsFor(fields, [])).toEqual([]);
	});

	it("reads a map defensively", () => {
		expect(readWorkflowMap(null)).toBeNull();
		expect(readWorkflowMap([1])).toBeNull();
		expect(readWorkflowMap({})).toEqual({});
		expect(readWorkflowMap({ A: "w", B: 3, C: "" })).toEqual({ A: "w" });
	});

	it("counts automations: tag, whole-form workflow and each mapped answer", () => {
		expect(countAutomations({ tagId: "t", workflowId: "w", fields })).toBe(5);
		expect(
			countAutomations({ tagId: null, workflowId: null, fields: [] }),
		).toBe(0);
	});
});

describe("show only if", () => {
	const first = field({ id: "first", type: "yes_no", label: "First Sunday?" });
	const follow = field({
		id: "how",
		label: "How did you hear about us?",
		required: true,
		showIf: { fieldId: "first", values: ["yes"] },
	});

	it("shows a question only when an earlier answer matches", () => {
		expect(isShown(follow, [{ fieldId: "first", value: "yes" }])).toBe(true);
		expect(isShown(follow, [{ fieldId: "first", value: "no" }])).toBe(false);
		expect(isShown(follow, [])).toBe(false);
		expect(isShown(first, [])).toBe(true);
	});

	it("a hidden required question isn't asked or kept", () => {
		const hidden = checkAnswers([first, follow], { first: "no" });
		expect(hidden.ok).toBe(true);
		if (hidden.ok)
			expect(hidden.answers.find((a) => a.fieldId === "how")?.value).toBeNull();
		const shown = checkAnswers([first, follow], { first: "yes" });
		expect(shown).toMatchObject({ ok: false, fieldId: "how" });
	});

	it("only choice-style questions can be a condition", () => {
		expect(conditionChoices(first)).toEqual(["yes", "no"]);
		expect(conditionChoices(field({ type: "single_checkbox" }))).toEqual([
			"yes",
		]);
		expect(
			conditionChoices(field({ type: "dropdown", options: ["A", "B"] })),
		).toEqual(["A", "B"]);
		expect(conditionChoices(field({ type: "short_text" }))).toEqual([]);
		expect(readShowIf({ fieldId: "x", values: [] })).toBeNull();
		expect(readShowIf("nope")).toBeNull();
	});
});

describe("new question types", () => {
	it("single checkbox: ticked or not, and required means ticked", () => {
		expect(checkAnswer(field({ type: "single_checkbox" }), "yes")).toEqual({
			value: "yes",
		});
		expect(checkAnswer(field({ type: "single_checkbox" }), undefined)).toEqual({
			value: null,
		});
		expect(
			checkAnswer(
				field({ type: "single_checkbox", required: true }),
				undefined,
			),
		).toHaveProperty("problem");
	});

	it("drop-down only takes one of its choices", () => {
		const f = field({ type: "dropdown", options: ["A", "B"] });
		expect(checkAnswer(f, "A")).toEqual({ value: "A" });
		expect(checkAnswer(f, "Z")).toHaveProperty("problem");
	});

	it("address keeps street, city, state, ZIP and needs street + city when required", () => {
		const f = field({ type: "address", required: true });
		expect(checkAnswer(f, ["1 Main St", "Angleton", "TX", "77515"])).toEqual({
			value: "1 Main St\nAngleton\nTX\n77515",
		});
		expect(checkAnswer(f, ["", "Angleton", "TX", ""])).toHaveProperty(
			"problem",
		);
		expect(
			displayAnswer({
				type: "address",
				value: "1 Main St\nAngleton\nTX\n77515",
			}),
		).toBe("1 Main St, Angleton, TX, 77515");
	});
});

describe("profile fields", () => {
	it("turns answers into profile details", () => {
		const fields = [
			field({ id: "p", type: "phone", mapsTo: "phone" }),
			field({
				id: "g",
				type: "dropdown",
				mapsTo: "gender",
				options: ["Male", "Female"],
			}),
			field({ id: "m", type: "dropdown", mapsTo: "marital_status" }),
			field({ id: "ad", type: "address", mapsTo: "address" }),
			field({ id: "an", type: "date", mapsTo: "anniversary" }),
		];
		expect(
			profileFill(fields, [
				{ fieldId: "p", label: "", type: "phone", value: "555-0100" },
				{ fieldId: "g", label: "", type: "dropdown", value: "Female" },
				{ fieldId: "m", label: "", type: "dropdown", value: "Married" },
				{
					fieldId: "ad",
					label: "",
					type: "address",
					value: "1 Main St\nAngleton\nTX\n77515",
				},
				{ fieldId: "an", label: "", type: "date", value: "2010-06-01" },
			]),
		).toEqual({
			phone: "555-0100",
			gender: "female",
			maritalStatus: "married",
			address: {
				line1: "1 Main St",
				city: "Angleton",
				state: "TX",
				postalCode: "77515",
			},
			anniversary: "2010-06-01",
		});
		expect(profileFill(fields, [])).toEqual({});
	});
});
