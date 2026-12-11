import { describe, expect, it } from "vitest";
import {
	checkAgreements,
	parseAlertEmails,
	registrationReminderDue,
	reminderLabel,
	spotsLeft,
	staffAlertEmail,
	uniqueEmails,
} from "../extras-rules";

describe("registrationReminderDue", () => {
	const e = {
		startKey: "2027-06-14",
		startsAt: new Date("2027-06-14T14:00:00Z"),
	};
	const r = { daysBefore: 2, sentAt: null };
	it("waits for its day, then sends until the event starts", () => {
		expect(
			registrationReminderDue(
				r,
				e,
				"2027-06-11",
				new Date("2027-06-11T15:00:00Z"),
			),
		).toBe(false);
		expect(
			registrationReminderDue(
				r,
				e,
				"2027-06-12",
				new Date("2027-06-12T15:00:00Z"),
			),
		).toBe(true);
		expect(
			registrationReminderDue(
				r,
				e,
				"2027-06-14",
				new Date("2027-06-14T13:00:00Z"),
			),
		).toBe(true);
		expect(
			registrationReminderDue(
				r,
				e,
				"2027-06-14",
				new Date("2027-06-14T14:00:00Z"),
			),
		).toBe(false);
	});
	it("never twice", () => {
		expect(
			registrationReminderDue(
				{ ...r, sentAt: new Date() },
				e,
				"2027-06-12",
				new Date("2027-06-12T15:00:00Z"),
			),
		).toBe(false);
	});
	it("labels", () => {
		expect(reminderLabel(0)).toBe("The morning of the event");
		expect(reminderLabel(1)).toBe("1 day before");
		expect(reminderLabel(7)).toBe("7 days before");
	});
});

describe("parseAlertEmails", () => {
	it("cleans, de-duplicates and checks", () => {
		expect(parseAlertEmails(" A@x.org, a@x.org; b@y.org ")).toEqual({
			ok: true,
			emails: ["a@x.org", "b@y.org"],
		});
		expect(parseAlertEmails("")).toEqual({ ok: true, emails: [] });
		expect(parseAlertEmails("nope").ok).toBe(false);
		expect(
			parseAlertEmails("a@x.io b@x.io c@x.io d@x.io e@x.io f@x.io").ok,
		).toBe(false);
	});
});

describe("staffAlertEmail", () => {
	it("counts children and never names a child contact", () => {
		const m = staffAlertEmail({
			eventName: "Camp",
			number: 1001,
			contactName: null,
			adults: 1,
			children: 2,
			waitlisted: 0,
			link: "https://x/1",
		});
		expect(m.subject).toBe("New registration #1001: Camp");
		expect(m.text).toContain(
			"A family registered for Camp — 3 people, 2 children.",
		);
	});
});

describe("checkAgreements", () => {
	const forms = [
		{ id: "a", title: "Waiver" },
		{ id: "b", title: "Photos" },
	];
	it("needs every form ticked and a name", () => {
		expect(checkAgreements([], undefined)).toEqual({ ok: true });
		expect(
			checkAgreements(forms, { signedName: "Pat", agreed: ["a"] }),
		).toMatchObject({
			ok: false,
			path: "agree:b",
		});
		expect(
			checkAgreements(forms, { signedName: " ", agreed: ["a", "b"] }),
		).toMatchObject({
			ok: false,
			path: "signedName",
		});
		expect(
			checkAgreements(forms, { signedName: "Pat Lee", agreed: ["b", "a"] }),
		).toEqual({
			ok: true,
		});
	});
});

describe("small helpers", () => {
	it("spotsLeft and uniqueEmails", () => {
		expect(spotsLeft(null, 5)).toBeNull();
		expect(spotsLeft(3, 5)).toBe(0);
		expect(uniqueEmails(["A@x.org", null, "a@x.org", " ", "b@x.org"])).toEqual([
			"a@x.org",
			"b@x.org",
		]);
	});
});
