// Pure rules for follow-up workflows (docs/07 § 65). No database here.

import { clip, type PushPayload } from "@/modules/notifications/payload";

export type StepKind = "task" | "email";

export const NAME_MAX = 120;
export const DESCRIPTION_MAX = 2000;
export const STEP_NAME_MAX = 120;
export const SUBJECT_MAX = 150;
export const BODY_MAX = 5000;
export const NOTE_MAX = 2000;
export const MAX_STEPS = 30;
export const MAX_DUE_DAYS = 365;

const DAY = 24 * 3600 * 1000;

export type StepDef = {
	id: string;
	position: number;
	name: string;
	kind: StepKind;
	dueAfterDays: number;
	assigneeUserId: string | null;
};

/** When a card that reaches a step now is due. */
export function dueAtFor(enteredAt: Date, dueAfterDays: number): Date {
	return new Date(enteredAt.getTime() + Math.max(0, dueAfterDays) * DAY);
}

/** The step after `currentId` (by position), or null at the end. */
export function nextStep<T extends Pick<StepDef, "id" | "position">>(
	steps: ReadonlyArray<T>,
	currentId: string | null,
): T | null {
	const sorted = [...steps].sort((a, b) => a.position - b.position);
	if (currentId === null) return sorted[0] ?? null;
	const i = sorted.findIndex((s) => s.id === currentId);
	return i === -1 ? null : (sorted[i + 1] ?? null);
}

/**
 * Who has the card on a new step: the step's person, else whoever had it,
 * else the workflow's default.
 */
export function assigneeFor(
	step: Pick<StepDef, "assigneeUserId">,
	current: string | null,
	workflowDefault: string | null,
): string | null {
	return step.assigneeUserId ?? current ?? workflowDefault;
}

export type DueState = "overdue" | "today" | "soon" | "later" | "none";

/** How urgent a card's due date is, in Central time days. */
export function dueState(dueAt: Date | null, now: Date): DueState {
	if (!dueAt) return "none";
	const day = (d: Date) =>
		d.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
	const a = day(dueAt);
	const b = day(now);
	if (a < b) return "overdue";
	if (a === b) return "today";
	return dueAt.getTime() - now.getTime() <= 3 * DAY ? "soon" : "later";
}

export function dueLabel(dueAt: Date | null, now: Date): string {
	const s = dueState(dueAt, now);
	if (s === "none" || !dueAt) return "No due date";
	if (s === "today") return "Due today";
	const date = dueAt.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		timeZone: "America/Chicago",
	});
	return s === "overdue" ? `Overdue (${date})` : `Due ${date}`;
}

/** Fill {first_name}, {last_name} and {church} in an email step. */
export function fillTemplate(
	text: string,
	v: { firstName: string; lastName: string },
): string {
	return text
		.replaceAll("{first_name}", v.firstName)
		.replaceAll("{last_name}", v.lastName)
		.replaceAll("{church}", "Heart City Church");
}

/** The email a person gets from an email step. */
export function stepEmail(
	step: { emailSubject: string | null; emailBody: string | null; name: string },
	person: { firstName: string; lastName: string },
) {
	const subject = fillTemplate(step.emailSubject || step.name, person).slice(
		0,
		SUBJECT_MAX,
	);
	const body = fillTemplate(step.emailBody ?? "", person);
	return {
		subject,
		text: `${body.trim()}\n\n— Heart City Church`,
	};
}

/**
 * Whether an email step can go to this person: an adult with an email.
 * Children never get workflow emails (their parents are reached by staff).
 */
export function emailSkipReason(p: {
	email: string | null;
	isMinor: boolean;
}): string | null {
	if (p.isMinor) return "Not sent: 18 or under.";
	if (!p.email) return "Not sent: no email on their profile.";
	return null;
}

// ─── Task alerts ───────────────────────────────────────────────────────────

export type TaskAlertText = {
	stepName: string;
	workflowName: string;
	/** Adult's name, or null for a child (never named in alerts). */
	personName: string | null;
	origin: string;
	path: string;
};

export function taskAlertEmail(t: TaskAlertText) {
	const who = t.personName ?? "someone";
	return {
		subject: `New task: ${t.stepName}`,
		text: `You have a new task in "${t.workflowName}": ${t.stepName} for ${who}.\n\nOpen it: ${t.origin}${t.path}\n\n— Heart City Church`,
	};
}

export function taskAlertPayload(t: TaskAlertText): PushPayload {
	return {
		title: clip(`New task: ${t.stepName}`, 60),
		body: clip(
			`${t.workflowName}${t.personName ? ` · ${t.personName}` : ""}`,
			160,
		),
		url: t.path,
		tag: `workflow-${t.path}`,
	};
}

// ─── Starter workflows ─────────────────────────────────────────────────────

export type TemplateStep = Omit<
	StepDef,
	"id" | "position" | "assigneeUserId"
> & {
	description?: string;
	emailSubject?: string;
	emailBody?: string;
};
export type WorkflowTemplate = {
	key: "guest_welcome" | "next_steps" | "blank";
	name: string;
	description: string;
	steps: TemplateStep[];
};

export const TEMPLATES: ReadonlyArray<WorkflowTemplate> = [
	{
		key: "guest_welcome",
		name: "New guest welcome (6 weeks)",
		description:
			"Six weeks of follow-up for first-time guests: a welcome email, a personal call, invitations to a group and a team, and a check-in.",
		steps: [
			{
				name: "Welcome email",
				kind: "email",
				dueAfterDays: 0,
				emailSubject: "So glad you visited, {first_name}!",
				emailBody:
					"Hi {first_name},\n\nThank you for visiting Heart City Church! It was great to have you with us. If you have any questions, just reply to this email. We'd love to hear from you.\n\nSee you Sunday at 10 AM!",
			},
			{
				name: "Personal call or text",
				kind: "task",
				dueAfterDays: 2,
				description:
					"Say thank you for coming, ask how their visit went, and ask how we can pray for them.",
			},
			{
				name: "Week 1 email: next steps",
				kind: "email",
				dueAfterDays: 5,
				emailSubject: "Your next step at Heart City",
				emailBody:
					"Hi {first_name},\n\nWe hope you had a great week! Getting connected is the best way to feel at home. Our groups meet all through the week, and there's a place for everyone.\n\nFind a group in the Heart City app: my.heartcitychurch.net",
			},
			{
				name: "Invite to a group",
				kind: "task",
				dueAfterDays: 7,
				description:
					"Personally invite them to a group that fits them. Offer to meet them there.",
			},
			{
				name: "Week 4 email: serving",
				kind: "email",
				dueAfterDays: 14,
				emailSubject: "There's a place for you to serve",
				emailBody:
					"Hi {first_name},\n\nChurch is better when we serve together. Whether it's greeting, kids, worship or production, there's a team for you.\n\nAsk to join a team in the Heart City app: my.heartcitychurch.net",
			},
			{
				name: "Week 6 check-in",
				kind: "task",
				dueAfterDays: 14,
				description:
					"Check in: are they connected to a group or team? Update their status if they've become a regular.",
			},
		],
	},
	{
		key: "next_steps",
		name: "Next steps",
		description:
			"For someone who asked about baptism, membership or meeting a pastor.",
		steps: [
			{
				name: "Reach out",
				kind: "task",
				dueAfterDays: 2,
				description: "Call or text to set up a time to talk.",
			},
			{
				name: "Meet with a pastor",
				kind: "task",
				dueAfterDays: 14,
			},
			{
				name: "Follow up",
				kind: "task",
				dueAfterDays: 7,
				description: "Make sure their next step happened.",
			},
		],
	},
	{ key: "blank", name: "New workflow", description: "", steps: [] },
];
