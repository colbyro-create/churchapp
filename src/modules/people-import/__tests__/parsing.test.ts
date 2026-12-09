import { describe, expect, it } from "vitest";
import { autoMapColumns } from "../columns";
import { parseCsv } from "../csv";
import { parseDate, rowsToRecords } from "../records";

// Header shaped like a Planning Center People export.
const PCO_HEADER = [
	"Person ID",
	"Name Prefix",
	"Given Name",
	"First Name",
	"Nickname",
	"Middle Name",
	"Last Name",
	"Birthdate",
	"Anniversary",
	"Gender",
	"Child",
	"Marital Status",
	"Status",
	"Membership",
	"Home Address Street Line 1",
	"Home Address Street Line 2",
	"Home Address City",
	"Home Address State",
	"Home Address Zip Code",
	"Mobile Phone Number",
	"Home Phone Number",
	"Home Email",
	"Work Email",
	"Household ID",
	"Household Name",
	"Household Primary Contact",
];

describe("parseCsv", () => {
	it("handles quotes, commas, newlines inside quotes, CRLF and a BOM", () => {
		const text = '﻿a,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n\r\n1,2,3';
		expect(parseCsv(text)).toEqual([
			["a", "b", "c"],
			["x, y", 'say "hi"', "line1\nline2"],
			["1", "2", "3"],
		]);
	});
});

describe("autoMapColumns", () => {
	it("maps a Planning Center export header", () => {
		const m = autoMapColumns(PCO_HEADER);
		expect(m.pcoId).toBe(0);
		expect(m.firstName).toBe(3);
		expect(m.email).toBe(PCO_HEADER.indexOf("Home Email"));
		expect(m.mobilePhone).toBe(PCO_HEADER.indexOf("Mobile Phone Number"));
		expect(m.addressLine1).toBe(
			PCO_HEADER.indexOf("Home Address Street Line 1"),
		);
		expect(m.postalCode).toBe(PCO_HEADER.indexOf("Home Address Zip Code"));
		expect(m.householdId).toBe(PCO_HEADER.indexOf("Household ID"));
		expect(m.householdPrimary).toBe(
			PCO_HEADER.indexOf("Household Primary Contact"),
		);
		expect(m.membership).toBe(PCO_HEADER.indexOf("Membership"));
	});

	it("maps a simple hand-made sheet", () => {
		const m = autoMapColumns([
			"First",
			"Last",
			"E-mail Address",
			"Cell",
			"Zip",
		]);
		expect(m).toMatchObject({
			firstName: 0,
			lastName: 1,
			mobilePhone: 3,
			postalCode: 4,
		});
	});
});

describe("parseDate", () => {
	it("reads ISO and US dates, rejects nonsense", () => {
		expect(parseDate("1980-03-04")).toBe("1980-03-04");
		expect(parseDate("3/4/1980")).toBe("1980-03-04");
		expect(parseDate("2024-01-07T00:00:00Z")).toBe("2024-01-07");
		expect(parseDate("2/30/1980")).toBeNull();
		expect(parseDate("03/04/80")).toBeNull();
		expect(parseDate("")).toBeNull();
	});
});

describe("rowsToRecords", () => {
	const mapping = autoMapColumns(PCO_HEADER);
	const row = (over: Record<string, string>) =>
		PCO_HEADER.map((h) => over[h] ?? "");

	it("builds a clean record", () => {
		const { records, problems } = rowsToRecords(
			[
				row({
					"Person ID": "123",
					"Given Name": "Robert",
					"First Name": "Robert",
					Nickname: "Bob",
					"Last Name": "Smith",
					Birthdate: "1980-03-04",
					Gender: "M",
					"Marital Status": "Married",
					Membership: "Member",
					"Home Email": "BOB@Example.com",
					"Mobile Phone Number": "",
					"Home Phone Number": "979-555-0100",
					"Home Address City": "Angleton",
					"Household ID": "h9",
					"Household Primary Contact": "true",
					Status: "active",
				}),
			],
			mapping,
		);
		expect(problems).toEqual([]);
		expect(records[0]).toMatchObject({
			row: 2,
			pcoId: "123",
			firstName: "Robert",
			nickname: "Bob",
			lastName: "Smith",
			email: "bob@example.com",
			phone: "979-555-0100",
			birthdate: "1980-03-04",
			gender: "male",
			maritalStatus: "married",
			membership: "Member",
			city: "Angleton",
			householdKey: "h9",
			householdPrimary: true,
			inactive: false,
			child: false,
		});
	});

	it("skips rows without names and notes unreadable values", () => {
		const { records, problems } = rowsToRecords(
			[
				row({ "First Name": "", "Last Name": "Nobody" }),
				row({
					"First Name": "Amy",
					"Last Name": "Lee",
					Birthdate: "someday",
					"Home Email": "not-an-email",
					Status: "inactive",
					Child: "Yes",
				}),
			],
			mapping,
		);
		expect(records).toHaveLength(1);
		expect(records[0]).toMatchObject({
			birthdate: null,
			email: null,
			inactive: true,
			child: true,
		});
		expect(problems.map((p) => p.row)).toEqual([2, 3, 3]);
	});
});
