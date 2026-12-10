import { describe, expect, it } from "vitest";
import { compare, findDuplicatePairs, normPhone, pairKey } from "../duplicates";
import {
	defaultChoices,
	differingFields,
	type MergeRecord,
	mergedValues,
} from "../plan";

const p = (id: string, over: Partial<Parameters<typeof compare>[0]> = {}) => ({
	id,
	firstName: "Sam",
	nickname: null,
	lastName: "Lee",
	email: null,
	phone: null,
	birthdate: null,
	...over,
});

describe("finding duplicates", () => {
	it("same name, plus email/phone/birthday make it likelier", () => {
		expect(compare(p("a"), p("b"))?.reasons).toEqual(["name"]);
		const strong = compare(
			p("a", {
				email: "Sam@X.org",
				phone: "+1 (979) 555-0100",
				birthdate: "1980-01-02",
			}),
			p("b", {
				email: "sam@x.org ",
				phone: "979.555.0100",
				birthdate: "1980-01-02",
			}),
		);
		expect(strong?.reasons).toEqual(["name", "email", "phone", "birthdate"]);
		expect(strong?.score).toBeGreaterThan(100);
	});
	it("accents, case and nicknames still match", () => {
		expect(
			compare(p("a", { firstName: "José" }), p("b", { firstName: "jose" })),
		).not.toBeNull();
		expect(
			compare(p("a", { firstName: "Samuel", nickname: "Sam" }), p("b")),
		).not.toBeNull();
	});
	it("a changed last name matches only with the same email or phone", () => {
		expect(compare(p("a"), p("b", { lastName: "Ray" }))).toBeNull();
		expect(
			compare(
				p("a", { email: "s@x.org" }),
				p("b", { lastName: "Ray", email: "s@x.org" }),
			)?.reasons,
		).toEqual(["first-name", "email"]);
	});
	it("a shared family email isn't enough, and different birthdays mean two people", () => {
		expect(
			compare(
				p("a", { email: "f@x.org" }),
				p("b", { firstName: "Ann", email: "f@x.org" }),
			),
		).toBeNull();
		expect(
			compare(
				p("a", { birthdate: "1960-01-01" }),
				p("b", { birthdate: "1990-01-01" }),
			),
		).toBeNull();
	});
	it("lists each pair once, best first, skipping dismissed pairs", () => {
		const people = [
			p("a"),
			p("b", { email: "s@x.org" }),
			p("c", { email: "s@x.org" }),
			p("d", { firstName: "Ann" }),
		];
		const pairs = findDuplicatePairs(people);
		expect(pairs.map((x) => `${x.aId}${x.bId}`)).toEqual(["bc", "ab", "ac"]);
		expect(
			findDuplicatePairs(people, new Set([pairKey("c", "b")])).map(
				(x) => `${x.aId}${x.bId}`,
			),
		).toEqual(["ab", "ac"]);
		expect(normPhone("555")).toBe("");
	});
});

const rec = (over: Partial<MergeRecord> = {}): MergeRecord => ({
	firstName: "Sam",
	middleName: null,
	nickname: null,
	lastName: "Lee",
	email: null,
	phone: null,
	birthdate: null,
	gender: null,
	maritalStatus: null,
	anniversary: null,
	joinDate: null,
	membershipStatusId: null,
	addressLine1: null,
	addressLine2: null,
	city: null,
	state: null,
	postalCode: null,
	photoR2Key: null,
	...over,
});

describe("merge choices", () => {
	it("keeps the kept record's details and fills its blanks from the other", () => {
		const keep = rec({ email: "k@x.org" });
		const other = rec({
			email: "o@x.org",
			phone: "555-0100",
			city: "Angleton",
		});
		const c = defaultChoices(keep, other);
		expect(c.email).toBe("keep");
		expect(c.phone).toBe("other");
		expect(c.address).toBe("other");
		expect(differingFields(keep, other)).toEqual(["email", "phone", "address"]);
		expect(mergedValues(keep, other, c)).toEqual({
			phone: "555-0100",
			addressLine1: null,
			addressLine2: null,
			city: "Angleton",
			state: null,
			postalCode: null,
		});
	});
	it("a whole name is taken together", () => {
		expect(
			mergedValues(rec(), rec({ firstName: "Samuel", middleName: "J" }), {
				name: "other",
			}),
		).toEqual({ firstName: "Samuel", middleName: "J", lastName: "Lee" });
	});
});
