// The leader app's "Set up" checklist (docs/07 §§ 97, 114). Pure;
// unit-tested. Six steps, each with a tick and a one-line summary of
// what's set; the last publishes it to the members app — until then it's a
// draft only leaders see. Everything most events don't need (add-ons,
// discounts, scholarships, rooms, forms, automations, approval)
// live under "More options", shown after the steps.

export type StepKey =
	| "basics"
	| "calendar"
	| "tickets"
	| "questions"
	| "messages"
	| "publish"
	| "more";

export type SetupFacts = {
	name: string;
	hasDescription: boolean;
	/** Connected calendar event's name (null = on its own). */
	eventName: string | null;
	/** "Sat, Jan 16 · 9:00 AM", or null with no date. */
	dateText: string | null;
	capacity: number | null;
	costCents: number | null;
	types: { name: string; priceCents: number | null }[];
	addOns: number;
	discounts: number;
	attendeeQuestions: number;
	registrationQuestions: number;
	forms: number;
	assignmentTypes: number;
	hasConfirmation: boolean;
	reminders: number;
	hasAutomations: boolean;
	scholarships?: boolean;
	requiresApproval?: boolean;
	checkinConnected: boolean;
	draft: boolean;
	isClosed: boolean;
};

export type SetupStep = {
	key: StepKey;
	n: number;
	label: string;
	/** Path after /registrations/<id>/configuration ("" = Basics). */
	path: string;
	done: boolean;
	summary: string;
};

export const STEP_PATH: Record<StepKey, string> = {
	basics: "",
	calendar: "/calendar",
	tickets: "/settings",
	questions: "/attendee-questions",
	messages: "/confirmation",
	publish: "/publish",
	more: "/more",
};

/** $85, or $85.50 when it has cents. */
export function price(cents: number): string {
	const d = cents / 100;
	return Number.isInteger(d)
		? `$${d.toLocaleString("en-US")}`
		: `$${d.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const plural = (n: number, one: string, many = `${one}s`) =>
	`${n} ${n === 1 ? one : many}`;

function ticketsSummary(f: SetupFacts): string {
	const parts: string[] = [];
	if (f.types.length) {
		const shown = f.types
			.slice(0, 2)
			.map((t) => `${t.name} ${t.priceCents ? price(t.priceCents) : "free"}`);
		if (f.types.length > 2) shown.push(`+${f.types.length - 2} more`);
		parts.push(shown.join(" · "));
	} else {
		parts.push(f.costCents ? price(f.costCents) : "Free");
	}
	parts.push(f.capacity ? plural(f.capacity, "spot") : "No limit");
	return parts.join(" · ");
}

export function setupSteps(f: SetupFacts): SetupStep[] {
	const questions = f.attendeeQuestions + f.registrationQuestions;
	const messageBits = [
		f.hasConfirmation ? "Confirmation" : null,
		f.reminders ? plural(f.reminders, "reminder") : null,
	].filter(Boolean);
	const rows: Omit<SetupStep, "n" | "path">[] = [
		{
			key: "basics",
			label: "Basics",
			done: Boolean(f.name) && f.hasDescription,
			summary: f.hasDescription ? "Name and about" : "Add a description",
		},
		{
			key: "calendar",
			label: "Date & calendar",
			done: Boolean(f.eventName || f.dateText),
			summary: [
				f.dateText ?? "No date",
				f.eventName ? "on the calendar" : "not on the calendar",
				f.checkinConnected ? "check-in" : null,
			]
				.filter(Boolean)
				.join(" · "),
		},
		{
			key: "tickets",
			label: "Tickets & prices",
			done: f.types.length > 0 || f.capacity !== null || f.costCents !== null,
			summary: ticketsSummary(f),
		},
		{
			key: "questions",
			label: "Questions",
			done: questions > 0,
			summary: questions ? plural(questions, "question") : "None yet",
		},
		{
			key: "messages",
			label: "Messages",
			done: messageBits.length > 0,
			summary: messageBits.length
				? messageBits.join(" + ").replace(/^./, (c) => c.toUpperCase())
				: "None yet",
		},
		{
			key: "publish",
			label: "Publish",
			done: !f.draft,
			summary: f.draft
				? "Draft · not live"
				: f.isClosed
					? "Closed"
					: "Live in the members app",
		},
	];
	return rows.map((r, i) => ({ ...r, n: i + 1, path: STEP_PATH[r.key] }));
}

/** What's turned on under More options ("2 discounts · Approval"). */
export function moreBits(f: SetupFacts): string[] {
	return [
		f.addOns ? plural(f.addOns, "add-on") : null,
		f.discounts ? plural(f.discounts, "discount") : null,
		f.scholarships ? "Scholarships" : null,
		f.assignmentTypes ? "Rooms & groups" : null,
		f.forms ? plural(f.forms, "form") : null,
		f.hasAutomations ? "Automations" : null,
		f.requiresApproval ? "Approval" : null,
	].filter((x): x is string => Boolean(x));
}

/** "More options": not a numbered step, never needed to publish. */
export function moreStep(f: SetupFacts): SetupStep {
	const bits = moreBits(f);
	return {
		key: "more",
		n: 0,
		label: "More options",
		path: STEP_PATH.more,
		done: false,
		summary: bits.length ? bits.join(" · ") : "Add-ons, discounts, waivers…",
	};
}

/** Which step a Set up page belongs to, from its path after /configuration. */
export function stepForPath(rest: string): StepKey {
	const seg = rest.replace(/^\//, "").split("/")[0] ?? "";
	const map: Record<string, StepKey> = {
		"": "basics",
		calendar: "calendar",
		settings: "tickets",
		selections: "tickets",
		"attendee-questions": "questions",
		"registration-questions": "questions",
		confirmation: "messages",
		reminders: "messages",
		publish: "publish",
		more: "more",
		"add-ons": "more",
		discounts: "more",
		scholarships: "more",
		assignments: "more",
		forms: "more",
		automations: "more",
		approval: "more",
	};
	return map[seg] ?? "basics";
}

/** The pages inside each step, shown as small pills above the form. */
export const STEP_PAGES: Record<StepKey, { path: string; label: string }[]> = {
	basics: [],
	calendar: [],
	tickets: [
		{ path: "/settings", label: "Spots & dates" },
		{ path: "/selections", label: "Ticket types" },
	],
	questions: [
		{ path: "/attendee-questions", label: "About each person" },
		{ path: "/registration-questions", label: "Once per sign-up" },
	],
	messages: [
		{ path: "/confirmation", label: "Confirmation" },
		{ path: "/reminders", label: "Reminders" },
	],
	publish: [],
	more: [
		{ path: "/more", label: "All options" },
		{ path: "/approval", label: "Approval" },
		{ path: "/add-ons", label: "Add-ons" },
		{ path: "/discounts", label: "Discounts" },
		{ path: "/scholarships", label: "Scholarships" },
		{ path: "/assignments", label: "Rooms & groups" },
		{ path: "/forms", label: "Forms & waivers" },
		{ path: "/automations", label: "Automations" },
	],
};

export function doneCount(steps: SetupStep[]): number {
	return steps.filter((s) => s.done).length;
}
