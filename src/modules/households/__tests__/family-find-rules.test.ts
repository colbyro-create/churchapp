import { describe, expect, it } from "vitest";
import { parseNameSearch, privateNameLabel } from "../family-rules";

describe("parseNameSearch", () => {
	it("needs 3+ letters of a first name", () => {
		expect(parseNameSearch("La")).toEqual({ ok: false });
		expect(parseNameSearch("")).toEqual({ ok: false });
		expect(parseNameSearch("  Lauren ")).toEqual({
			ok: true,
			first: "lauren",
			last: null,
		});
	});
	it("splits first and last name, dropping odd characters", () => {
		expect(parseNameSearch("Lauren O'Neil%")).toEqual({
			ok: true,
			first: "lauren",
			last: "o'neil",
		});
		expect(parseNameSearch("%%%")).toEqual({ ok: false });
	});
});

describe("privateNameLabel", () => {
	it("first name (or nickname) + last initial only", () => {
		expect(privateNameLabel({ firstName: "Lauren", lastName: "Ortiz" })).toBe(
			"Lauren O.",
		);
		expect(
			privateNameLabel({
				firstName: "Elizabeth",
				nickname: "Liz",
				lastName: "smith",
			}),
		).toBe("Liz S.");
		expect(privateNameLabel({ firstName: "Cher", lastName: "" })).toBe("Cher");
	});
});
