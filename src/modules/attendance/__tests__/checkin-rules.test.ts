import { describe, expect, it } from "vitest";
import {
	ageInMonths,
	CODE_ALPHABET,
	cleanCode,
	fitsRoom,
	freshCode,
	gradeFor,
	gradeLabel,
	makeCode,
	parseFamilySearch,
	precheckOpen,
	type RoomRule,
	roomRuleText,
	shortName,
	suggestRoom,
} from "../checkin-rules";

const room = (r: Partial<RoomRule> & { id: string }): RoomRule => ({
	name: r.id,
	minMonths: null,
	maxMonths: null,
	minGrade: null,
	maxGrade: null,
	isActive: true,
	...r,
});

// Heart City's rooms (seeded).
const nursery = room({ id: "nursery", minMonths: 0, maxMonths: 35 });
const preschool = room({ id: "preschool", minMonths: 36, maxGrade: 0 });
const elementary = room({ id: "elementary", minGrade: 1, maxGrade: 5 });
const rooms = [nursery, preschool, elementary];

describe("ages and grades", () => {
	it("counts whole months", () => {
		expect(ageInMonths("2024-03-15", "2026-03-14")).toBe(23);
		expect(ageInMonths("2024-03-15", "2026-03-15")).toBe(24);
	});
	it("uses the Texas Sept 1 cutoff and an Aug 1 school year", () => {
		// 5 on Sept 1 2026 → kindergarten for 2026-27.
		expect(gradeFor("2021-08-31", "2026-12-13")).toBe(0);
		// Turns 5 on Sept 2 → still pre-K.
		expect(gradeFor("2021-09-02", "2026-12-13")).toBe(-1);
		// Same child in July 2027 is still pre-K; in August, kindergarten.
		expect(gradeFor("2021-09-02", "2027-07-31")).toBe(-1);
		expect(gradeFor("2021-09-02", "2027-08-01")).toBe(0);
		expect(gradeFor("2016-05-01", "2026-12-13")).toBe(5);
	});
	it("labels grades", () => {
		expect(gradeLabel(-1)).toBe("Pre-K");
		expect(gradeLabel(0)).toBe("Kindergarten");
		expect(gradeLabel(1)).toBe("1st grade");
		expect(gradeLabel(2)).toBe("2nd grade");
		expect(gradeLabel(3)).toBe("3rd grade");
		expect(gradeLabel(11)).toBe("11th grade");
	});
});

describe("room suggestions", () => {
	const day = "2026-12-13";
	it("babies and toddlers → Nursery", () => {
		expect(suggestRoom(rooms, "2026-10-01", day)?.id).toBe("nursery");
		expect(suggestRoom(rooms, "2024-01-01", day)?.id).toBe("nursery");
	});
	it("3-year-olds through kindergarten → Preschool", () => {
		expect(suggestRoom(rooms, "2023-12-13", day)?.id).toBe("preschool");
		expect(suggestRoom(rooms, "2021-06-01", day)?.id).toBe("preschool");
	});
	it("1st–5th grade → Elementary", () => {
		expect(suggestRoom(rooms, "2020-06-01", day)?.id).toBe("elementary");
		expect(suggestRoom(rooms, "2016-05-01", day)?.id).toBe("elementary");
	});
	it("6th grade and up, or no birthday → no room", () => {
		expect(suggestRoom(rooms, "2015-05-01", day)).toBeNull();
		expect(suggestRoom(rooms, null, day)).toBeNull();
	});
	it("skips rooms that are turned off, and rooms with no rules", () => {
		const off = [{ ...nursery, isActive: false }, preschool];
		expect(suggestRoom(off, "2026-10-01", day)).toBeNull();
		expect(fitsRoom(room({ id: "x" }), "2020-01-01", day)).toBe(false);
	});
	it("not born yet → no room", () => {
		expect(fitsRoom(nursery, "2027-01-01", day)).toBe(false);
	});
	it("describes rules", () => {
		expect(roomRuleText(nursery)).toBe("Birth – under 3 yrs");
		expect(roomRuleText(preschool)).toBe("3 yrs and up, up to Kindergarten");
		expect(roomRuleText(elementary)).toBe("1st grade – 5th grade");
		expect(roomRuleText(room({ id: "x" }))).toBe("Picked by hand");
	});
});

describe("security codes", () => {
	it("uses only easy-to-read characters", () => {
		for (const ch of "0O1IL2Z5S8B") expect(CODE_ALPHABET).not.toContain(ch);
		const c = makeCode();
		expect(c).toHaveLength(4);
		for (const ch of c) expect(CODE_ALPHABET).toContain(ch);
	});
	it("never repeats a code still in use", () => {
		let i = 0;
		const seq = [0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5];
		const random = () => seq[i++ % seq.length] as number;
		const taken = new Set([makeCode(() => 0)]);
		const c = freshCode(taken, random);
		expect(taken.has(c)).toBe(false);
	});
	it("cleans what volunteers type", () => {
		expect(cleanCode(" k7m 4 ")).toBe("K7M4");
		expect(cleanCode("abc")).toBeNull();
		expect(cleanCode(12)).toBeNull();
	});
});

describe("family search", () => {
	it("phone digits (4 or more)", () => {
		expect(parseFamilySearch("4567")).toEqual({
			kind: "phone",
			digits: "4567",
		});
		expect(parseFamilySearch("(979) 555-1234")).toEqual({
			kind: "phone",
			digits: "9795551234",
		});
	});
	it("last names (2+ letters)", () => {
		expect(parseFamilySearch(" O'Brien ")).toEqual({
			kind: "name",
			text: "O'Brien",
		});
	});
	it("too short finds nothing", () => {
		expect(parseFamilySearch("1")).toBeNull();
		expect(parseFamilySearch("123")).toBeNull();
		expect(parseFamilySearch("a")).toBeNull();
		expect(parseFamilySearch("")).toBeNull();
	});
	it("short names", () => {
		expect(shortName("Ava", "smith")).toBe("Ava S.");
		expect(shortName("Ava", "")).toBe("Ava");
	});
});

describe("pre-check window", () => {
	const start = new Date("2026-12-13T16:00:00Z");
	const at = (h: number) => new Date(start.getTime() + h * 3_600_000);
	it("opens 36 hours before and closes an hour after the start", () => {
		expect(precheckOpen(start, at(-37))).toBe(false);
		expect(precheckOpen(start, at(-36))).toBe(true);
		expect(precheckOpen(start, at(-1))).toBe(true);
		expect(precheckOpen(start, at(1))).toBe(true);
		expect(precheckOpen(start, at(1.01))).toBe(false);
	});
});
