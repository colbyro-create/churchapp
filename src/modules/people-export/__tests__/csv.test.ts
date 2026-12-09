import { describe, expect, it } from "vitest";
import { type ExportPerson, exportHeaders, personToRow } from "../build";
import { safeCell, toCsv } from "../csv";

describe("toCsv", () => {
	it("quotes commas, quotes and new lines; adds BOM + CRLF", () => {
		expect(toCsv([["a", 'say "hi"', "x,y", "two\nlines"]])).toBe(
			'﻿a,"say ""hi""","x,y","two\nlines"\r\n',
		);
	});
	it("defuses spreadsheet formulas", () => {
		expect(safeCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
		expect(safeCell("+1 555")).toBe("'+1 555");
		expect(safeCell("-5")).toBe("'-5");
		expect(safeCell("@cmd")).toBe("'@cmd");
		expect(safeCell("Grace")).toBe("Grace");
	});
});

describe("personToRow", () => {
	const person: ExportPerson = {
		id: "p1",
		pcoId: "900",
		firstName: "Linda",
		nickname: null,
		middleName: null,
		lastName: "Walker",
		email: "l@example.com",
		phone: "979-555-0100",
		birthdate: new Date("1980-05-02T00:00:00Z"),
		anniversary: null,
		gender: "female",
		maritalStatus: "married",
		joinDate: null,
		membershipStatus: { name: "Member" },
		addressLine1: "1 Main",
		addressLine2: null,
		city: "Angleton",
		state: "TX",
		postalCode: "77515",
		household: { name: "Walker" },
		householdMemberships: [{ role: "spouse" }],
		tags: [{ tag: { name: "Choir" } }, { tag: { name: "Greeters" } }],
		customValues: [
			{ fieldId: "f1", value: "yes" },
			{ fieldId: "f2", value: "2020-01-05" },
		],
	};
	const fields = [
		{ id: "f1", name: "Baptized", fieldType: "yes_no" as const, options: [] },
		{ id: "f2", name: "Baptism date", fieldType: "date" as const, options: [] },
		{ id: "f3", name: "Shirt", fieldType: "text" as const, options: [] },
	];

	it("lines up with the headers", () => {
		const headers = exportHeaders(fields);
		const row = personToRow(person, fields);
		expect(row).toHaveLength(headers.length);
		const get = (h: string) => row[headers.indexOf(h)];
		expect(get("Planning Center ID")).toBe("900");
		expect(get("Birthdate")).toBe("1980-05-02");
		expect(get("Gender")).toBe("Female");
		expect(get("Household Role")).toBe("Spouse");
		expect(get("Tags")).toBe("Choir, Greeters");
		expect(get("Baptized")).toBe("Yes");
		expect(get("Baptism date")).toBe("2020-01-05");
		expect(get("Shirt")).toBe("");
		expect(get("Heart City ID")).toBe("p1");
	});
});
