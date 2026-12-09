import { describe, expect, it } from "vitest";
import {
	displayFieldValue,
	normalizeFieldValue,
	parseOptions,
	readOptions,
} from "../values";

const def = (
	fieldType: Parameters<typeof normalizeFieldValue>[0]["fieldType"],
	options: string[] = [],
) => ({
	fieldType,
	options,
});

describe("normalizeFieldValue", () => {
	it("blank clears any type", () => {
		for (const t of ["text", "number", "date", "yes_no", "choice"] as const) {
			expect(normalizeFieldValue(def(t), "   ")).toEqual({
				ok: true,
				value: null,
			});
		}
	});
	it("text trims and caps length", () => {
		expect(normalizeFieldValue(def("text"), "  hi ")).toEqual({
			ok: true,
			value: "hi",
		});
		expect(normalizeFieldValue(def("text"), "x".repeat(501)).ok).toBe(false);
	});
	it("number accepts commas, rejects words", () => {
		expect(normalizeFieldValue(def("number"), "1,200")).toEqual({
			ok: true,
			value: "1200",
		});
		expect(normalizeFieldValue(def("number"), "-3.50")).toEqual({
			ok: true,
			value: "-3.5",
		});
		expect(normalizeFieldValue(def("number"), "ten").ok).toBe(false);
	});
	it("date must be a real calendar date", () => {
		expect(normalizeFieldValue(def("date"), "2024-02-29")).toEqual({
			ok: true,
			value: "2024-02-29",
		});
		expect(normalizeFieldValue(def("date"), "2023-02-29").ok).toBe(false);
		expect(normalizeFieldValue(def("date"), "03/01/2024").ok).toBe(false);
	});
	it("yes/no and choice only take allowed values", () => {
		expect(normalizeFieldValue(def("yes_no"), "yes")).toEqual({
			ok: true,
			value: "yes",
		});
		expect(normalizeFieldValue(def("yes_no"), "maybe").ok).toBe(false);
		const shirt = def("choice", ["S", "M", "L"]);
		expect(normalizeFieldValue(shirt, "M")).toEqual({ ok: true, value: "M" });
		expect(normalizeFieldValue(shirt, "XL").ok).toBe(false);
	});
});

describe("display + options", () => {
	it("formats yes/no and dates", () => {
		expect(displayFieldValue(def("yes_no"), "no")).toBe("No");
		expect(displayFieldValue(def("date"), "2026-12-10")).toBe(
			"December 10, 2026",
		);
		expect(displayFieldValue(def("text"), "Blue")).toBe("Blue");
	});
	it("parses choices from lines or commas, dropping repeats", () => {
		expect(parseOptions("Small\nmedium, Medium\n\n Large ")).toEqual([
			"Small",
			"medium",
			"Large",
		]);
		expect(readOptions(["a", 1, "b"])).toEqual(["a", "b"]);
		expect(readOptions(null)).toEqual([]);
	});
});
