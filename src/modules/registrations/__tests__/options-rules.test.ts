import { describe, expect, it } from "vitest";
import {
	approvalState,
	limitProblem,
	limitsText,
	limitValue,
	makeTicketCode,
	normalizeTicket,
	parseLimit,
	showTicket,
	TICKET_ALPHABET,
} from "../options-rules";

const none = { minAge: null, maxAge: null, minGrade: null, maxGrade: null };

describe("age / grade limits", () => {
	it("describes the limits", () => {
		expect(limitsText(none)).toBeNull();
		expect(limitsText({ ...none, minAge: 12, maxAge: 18 })).toBe("Ages 12–18");
		expect(limitsText({ ...none, minAge: 18 })).toBe("Ages 18+");
		expect(limitsText({ ...none, minGrade: 0, maxGrade: 5 })).toBe(
			"K – 5th grade",
		);
		expect(limitsText({ ...none, minGrade: 6, maxGrade: 6 })).toBe("6th grade");
	});

	it("checks age on the event's first day", () => {
		const t = { ...none, name: "Student", minAge: 12, maxAge: 18 };
		expect(limitProblem(t, "Sam", "2015-07-01", "2027-06-30")).toMatch(
			/Ages 12–18/,
		);
		expect(limitProblem(t, "Sam", "2015-07-01", "2027-07-01")).toBeNull();
		expect(limitProblem(t, "Sam", "2008-01-01", "2027-06-30")).toMatch(/Sam/);
	});

	it("checks grade with the Texas cut-off", () => {
		const t = { ...none, name: "Middle school", minGrade: 6, maxGrade: 8 };
		// 11 on Sept 1, 2026 → 6th grade in the 2026–27 school year.
		expect(limitProblem(t, "Ava", "2015-08-31", "2027-03-01")).toBeNull();
		// 10 on Sept 1, 2026 → 5th grade.
		expect(limitProblem(t, "Ava", "2015-09-02", "2027-03-01")).not.toBeNull();
	});

	it("no birthday: only a type without limits can be picked", () => {
		expect(
			limitProblem({ ...none, name: "Adult" }, "Jo", null, "2027-01-01"),
		).toBeNull();
		expect(
			limitProblem(
				{ ...none, name: "Kids", maxAge: 12 },
				"Jo",
				null,
				"2027-01-01",
			),
		).toMatch(/birthday/);
	});

	it("reads the boxes", () => {
		expect(parseLimit("", "age")).toBeNull();
		expect(parseLimit("12", "age")).toBe(12);
		expect(parseLimit("121", "age")).toBe("invalid");
		expect(parseLimit("k", "grade")).toBe(0);
		expect(parseLimit("13", "grade")).toBe("invalid");
		expect(parseLimit("six", "grade")).toBe("invalid");
		expect(limitValue(0, "grade")).toBe("K");
		expect(limitValue(0, "age")).toBe("0");
		expect(limitValue(null, "age")).toBe("");
	});
});

describe("approval state", () => {
	const d = new Date();
	it("declined wins, then waiting, then approved", () => {
		expect(
			approvalState({
				awaitingApprovalSince: null,
				approvedAt: null,
				declinedAt: null,
			}),
		).toBe("none");
		expect(
			approvalState({
				awaitingApprovalSince: d,
				approvedAt: null,
				declinedAt: null,
			}),
		).toBe("waiting");
		expect(
			approvalState({
				awaitingApprovalSince: null,
				approvedAt: d,
				declinedAt: null,
			}),
		).toBe("approved");
		expect(
			approvalState({
				awaitingApprovalSince: null,
				approvedAt: null,
				declinedAt: d,
			}),
		).toBe("declined");
	});
});

describe("tickets", () => {
	it("makes 8 easy-to-read characters", () => {
		let i = 0;
		const code = makeTicketCode((n) => i++ % n);
		expect(code).toHaveLength(8);
		for (const c of code) expect(TICKET_ALPHABET).toContain(c);
		expect(TICKET_ALPHABET).not.toMatch(/[01OIL]/);
	});

	it("normalizes what people type", () => {
		expect(normalizeTicket("abcd-2345")).toBe("ABCD2345");
		expect(normalizeTicket(" ABCD 2345 ")).toBe("ABCD2345");
		expect(normalizeTicket("ABCD-234")).toBeNull();
		expect(normalizeTicket("ABCD-23O5")).toBeNull();
		expect(showTicket("ABCD2345")).toBe("ABCD-2345");
	});
});
