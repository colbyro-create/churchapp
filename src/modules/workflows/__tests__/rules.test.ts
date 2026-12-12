import { describe, expect, it } from "vitest";
import {
	assigneeFor,
	dueAtFor,
	dueLabel,
	dueState,
	emailSkipReason,
	fillTemplate,
	nextStep,
	stepEmail,
	TEMPLATES,
	taskAlertEmail,
	taskAlertPayload,
} from "../rules";

const steps = [
	{ id: "b", position: 2 },
	{ id: "a", position: 0 },
	{ id: "c", position: 5 },
];

describe("steps", () => {
	it("finds the next step by position", () => {
		expect(nextStep(steps, null)?.id).toBe("a");
		expect(nextStep(steps, "a")?.id).toBe("b");
		expect(nextStep(steps, "c")).toBeNull();
		expect(nextStep(steps, "gone")).toBeNull();
		expect(nextStep([], null)).toBeNull();
	});

	it("picks the assignee: step, then current, then default", () => {
		expect(assigneeFor({ assigneeUserId: "s" }, "c", "d")).toBe("s");
		expect(assigneeFor({ assigneeUserId: null }, "c", "d")).toBe("c");
		expect(assigneeFor({ assigneeUserId: null }, null, "d")).toBe("d");
		expect(assigneeFor({ assigneeUserId: null }, null, null)).toBeNull();
	});
});

describe("due dates", () => {
	const now = new Date("2026-12-12T18:00:00Z"); // noon in Angleton
	it("adds whole days", () => {
		expect(dueAtFor(now, 2).toISOString()).toBe("2026-12-14T18:00:00.000Z");
		expect(dueAtFor(now, -3).getTime()).toBe(now.getTime());
	});
	it("labels urgency in Central time", () => {
		expect(dueState(null, now)).toBe("none");
		expect(dueState(new Date("2026-12-11T18:00:00Z"), now)).toBe("overdue");
		expect(dueState(new Date("2026-12-13T03:00:00Z"), now)).toBe("today"); // 9 PM CST
		expect(dueState(new Date("2026-12-14T18:00:00Z"), now)).toBe("soon");
		expect(dueState(new Date("2026-12-30T18:00:00Z"), now)).toBe("later");
		expect(dueLabel(new Date("2026-12-10T18:00:00Z"), now)).toBe(
			"Overdue (Dec 10)",
		);
		expect(dueLabel(now, now)).toBe("Due today");
	});
});

describe("emails", () => {
	it("fills names", () => {
		expect(
			fillTemplate("Hi {first_name} {last_name} from {church}", {
				firstName: "Ann",
				lastName: "Lee",
			}),
		).toBe("Hi Ann Lee from Heart City Church");
	});
	it("builds the email and falls back to the step name", () => {
		const m = stepEmail(
			{ name: "Welcome", emailSubject: null, emailBody: "Hi {first_name}" },
			{ firstName: "Ann", lastName: "Lee" },
		);
		expect(m.subject).toBe("Welcome");
		expect(m.text).toBe("Hi Ann\n\n— Heart City Church");
	});
	it("never emails children or people without an email", () => {
		expect(emailSkipReason({ email: "a@b.c", isMinor: true })).toMatch(/18/);
		expect(emailSkipReason({ email: null, isMinor: false })).toMatch(
			/no email/,
		);
		expect(emailSkipReason({ email: "a@b.c", isMinor: false })).toBeNull();
	});
	it("task alerts name adults only", () => {
		const t = {
			stepName: "Call",
			workflowName: "Welcome",
			personName: null,
			origin: "https://x",
			path: "/people/workflows/cards/1",
		};
		expect(taskAlertEmail(t).text).toContain("for someone.");
		expect(taskAlertPayload({ ...t, personName: "Ann Lee" }).body).toBe(
			"Welcome · Ann Lee",
		);
	});
});

describe("templates", () => {
	it("the guest welcome covers about six weeks with emails and tasks", () => {
		const t = TEMPLATES.find((x) => x.key === "guest_welcome");
		const days = t?.steps.reduce((n, s) => n + s.dueAfterDays, 0) ?? 0;
		expect(days).toBe(42);
		expect(t?.steps.some((s) => s.kind === "email")).toBe(true);
		for (const s of t?.steps ?? [])
			if (s.kind === "email")
				expect(s.emailSubject && s.emailBody).toBeTruthy();
	});
});
