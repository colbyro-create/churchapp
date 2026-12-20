import { describe, expect, it } from "vitest";
import {
	doneCount,
	moreStep,
	price,
	type SetupFacts,
	setupSteps,
	stepForPath,
} from "../setup-rules";

const empty: SetupFacts = {
	name: "Youth Camp",
	hasDescription: false,
	eventName: null,
	dateText: null,
	capacity: null,
	costCents: null,
	types: [],
	addOns: 0,
	discounts: 0,
	attendeeQuestions: 0,
	registrationQuestions: 0,
	forms: 0,
	assignmentTypes: 0,
	hasConfirmation: false,
	reminders: 0,
	hasAutomations: false,
	checkinConnected: false,
	draft: true,
	isClosed: false,
};

describe("price", () => {
	it("drops .00 and keeps real cents", () => {
		expect(price(8500)).toBe("$85");
		expect(price(8550)).toBe("$85.50");
		expect(price(125000)).toBe("$1,250");
	});
});

describe("setupSteps", () => {
	it("six steps in order, nothing done on a fresh draft", () => {
		const steps = setupSteps(empty);
		expect(steps.map((s) => s.key)).toEqual([
			"basics",
			"calendar",
			"tickets",
			"questions",
			"messages",
			"publish",
		]);
		expect(steps.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6]);
		expect(doneCount(steps)).toBe(0);
		expect(steps[5]?.summary).toBe("Draft · not live");
		expect(steps[2]?.summary).toBe("Free · No limit");
		expect(steps[1]?.summary).toBe("No date · not on the calendar");
	});

	it("ticks each step from what's set", () => {
		const steps = setupSteps({
			...empty,
			hasDescription: true,
			eventName: "Camp",
			dateText: "Jun 14 – Jun 18",
			capacity: 40,
			types: [
				{ name: "Student", priceCents: 8500 },
				{ name: "Leader", priceCents: null },
				{ name: "Late", priceCents: 9500 },
			],
			attendeeQuestions: 2,
			registrationQuestions: 1,
			forms: 1,
			reminders: 2,
			checkinConnected: true,
			draft: false,
		});
		expect(doneCount(steps)).toBe(6);
		const by = Object.fromEntries(steps.map((s) => [s.key, s.summary]));
		expect(by.calendar).toBe("Jun 14 – Jun 18 · on the calendar · check-in");
		expect(by.tickets).toBe("Student $85 · Leader free · +1 more · 40 spots");
		expect(by.questions).toBe("3 questions");
		expect(by.messages).toBe("2 reminders");
		expect(by.publish).toBe("Live in the members app");
	});

	it("own dates count for Date & calendar; a one-price cost counts for tickets", () => {
		const steps = setupSteps({
			...empty,
			dateText: "Sat, Jan 16",
			costCents: 500,
		});
		expect(steps[1]?.done).toBe(true);
		expect(steps[2]).toMatchObject({ done: true, summary: "$5 · No limit" });
	});
});

describe("stepForPath", () => {
	it("maps every Set up page to its step", () => {
		expect(stepForPath("")).toBe("basics");
		expect(stepForPath("/calendar")).toBe("calendar");
		expect(stepForPath("/selections")).toBe("tickets");
		expect(stepForPath("/assignments")).toBe("more");
		expect(stepForPath("/approval")).toBe("more");
		expect(stepForPath("/registration-questions")).toBe("questions");
		expect(stepForPath("/automations")).toBe("more");
		expect(stepForPath("/reminders")).toBe("messages");
		expect(stepForPath("/publish")).toBe("publish");
		expect(stepForPath("/nope")).toBe("basics");
	});
});

describe("moreStep", () => {
	it("says what's turned on, or what's there", () => {
		expect(moreStep(empty).summary).toBe("Add-ons, discounts, waivers…");
		expect(
			moreStep({
				...empty,
				discounts: 2,
				forms: 1,
				requiresApproval: true,
			}).summary,
		).toBe("2 discounts · 1 form · Approval");
	});
});
