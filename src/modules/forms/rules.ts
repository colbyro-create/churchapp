// Forms (docs/07 § 64). Pure: question types, checking answers, finding the
// person details in a form, starter templates, and message text. No I/O.

import { clip, type PushPayload } from "@/modules/notifications/payload";

export type FieldType =
	| "short_text"
	| "long_text"
	| "email"
	| "phone"
	| "date"
	| "number"
	| "choice"
	| "checkboxes"
	| "yes_no"
	| "heading";

export type PersonField =
	| "first_name"
	| "last_name"
	| "email"
	| "phone"
	| "birthdate";

export const FIELD_TYPES: ReadonlyArray<{ value: FieldType; label: string }> = [
	{ value: "short_text", label: "Short answer" },
	{ value: "long_text", label: "Paragraph" },
	{ value: "email", label: "Email" },
	{ value: "phone", label: "Phone" },
	{ value: "date", label: "Date" },
	{ value: "number", label: "Number" },
	{ value: "choice", label: "Pick one" },
	{ value: "checkboxes", label: "Pick any" },
	{ value: "yes_no", label: "Yes / No" },
	{ value: "heading", label: "Heading or text (no answer)" },
];

export const PERSON_FIELDS: ReadonlyArray<{
	value: PersonField;
	label: string;
	/** Question types that can fill it. */
	types: ReadonlyArray<FieldType>;
}> = [
	{ value: "first_name", label: "First name", types: ["short_text"] },
	{ value: "last_name", label: "Last name", types: ["short_text"] },
	{ value: "email", label: "Email", types: ["email"] },
	{ value: "phone", label: "Phone", types: ["phone"] },
	{ value: "birthdate", label: "Birthday", types: ["date"] },
];

export const fieldTypeLabel = (t: FieldType) =>
	FIELD_TYPES.find((f) => f.value === t)?.label ?? t;

export const hasChoices = (t: FieldType) =>
	t === "choice" || t === "checkboxes";

/** Limits. */
export const TITLE_MAX = 120;
export const LABEL_MAX = 200;
export const HELP_MAX = 500;
export const OPTION_MAX = 120;
export const MAX_OPTIONS = 40;
export const MAX_FIELDS = 60;
export const SHORT_MAX = 200;
export const LONG_MAX = 4000;
/** Spam limits for sending (per email per day, and per form per hour). */
export const DAILY_LIMIT_PER_EMAIL = 5;
export const HOURLY_LIMIT_PER_FORM = 60;

export type FieldDef = {
	id: string;
	label: string;
	type: FieldType;
	options: string[];
	required: boolean;
	mapsTo: PersonField | null;
};

export type AnswerValue = string | string[] | null;

export type StoredAnswer = {
	fieldId: string;
	label: string;
	type: FieldType;
	value: AnswerValue;
};

export type CheckResult =
	| { ok: true; answers: StoredAnswer[] }
	| { ok: false; fieldId: string; message: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Check one answer. Returns the cleaned value or a friendly problem. */
export function checkAnswer(
	f: FieldDef,
	raw: string | string[] | undefined,
): { value: AnswerValue } | { problem: string } {
	if (f.type === "heading") return { value: null };
	const list = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
	if (f.type === "checkboxes") {
		const picked = [...new Set(list.map((v) => v.trim()).filter(Boolean))];
		if (picked.some((v) => !f.options.includes(v)))
			return { problem: `Pick from the list for "${f.label}".` };
		if (f.required && !picked.length)
			return { problem: `Pick at least one for "${f.label}".` };
		return { value: picked.length ? picked : null };
	}
	const v = (list[0] ?? "").trim();
	if (!v) {
		return f.required
			? { problem: `Please answer "${f.label}".` }
			: { value: null };
	}
	switch (f.type) {
		case "short_text":
			if (v.length > SHORT_MAX)
				return { problem: `Keep "${f.label}" under ${SHORT_MAX} characters.` };
			return { value: v };
		case "long_text":
			if (v.length > LONG_MAX)
				return { problem: `Keep "${f.label}" under ${LONG_MAX} characters.` };
			return { value: v };
		case "email":
			if (v.length > 254 || !EMAIL_RE.test(v))
				return { problem: `Check the email for "${f.label}".` };
			return { value: v.toLowerCase() };
		case "phone": {
			const digits = v.replace(/\D/g, "");
			if (digits.length < 7 || digits.length > 15 || v.length > 40)
				return { problem: `Check the phone number for "${f.label}".` };
			return { value: v };
		}
		case "date":
			if (!DATE_RE.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)))
				return { problem: `Pick a date for "${f.label}".` };
			return { value: v };
		case "number":
			if (!/^-?\d+(\.\d+)?$/.test(v) || v.length > 15)
				return { problem: `Use a number for "${f.label}".` };
			return { value: v };
		case "choice":
			if (!f.options.includes(v))
				return { problem: `Pick from the list for "${f.label}".` };
			return { value: v };
		case "yes_no":
			if (v !== "yes" && v !== "no")
				return { problem: `Pick Yes or No for "${f.label}".` };
			return { value: v };
	}
	return { problem: "Unknown question." };
}

/** Check every answer; the first problem stops it. */
export function checkAnswers(
	fields: ReadonlyArray<FieldDef>,
	raw: Readonly<Record<string, string | string[] | undefined>>,
): CheckResult {
	const answers: StoredAnswer[] = [];
	for (const f of fields) {
		if (f.type === "heading") continue;
		const r = checkAnswer(f, raw[f.id]);
		if ("problem" in r) return { ok: false, fieldId: f.id, message: r.problem };
		answers.push({
			fieldId: f.id,
			label: f.label,
			type: f.type,
			value: r.value,
		});
	}
	return { ok: true, answers };
}

export type PersonDetails = Partial<Record<PersonField, string>>;

/** The profile details someone typed, from questions that fill them. */
export function personDetails(
	fields: ReadonlyArray<FieldDef>,
	answers: ReadonlyArray<StoredAnswer>,
): PersonDetails {
	const out: PersonDetails = {};
	for (const f of fields) {
		if (!f.mapsTo) continue;
		const a = answers.find((x) => x.fieldId === f.id);
		if (typeof a?.value === "string" && a.value && !out[f.mapsTo])
			out[f.mapsTo] = a.value;
	}
	return out;
}

/** Show an answer in a sentence. */
export function displayAnswer(a: Pick<StoredAnswer, "type" | "value">): string {
	if (a.value === null || a.value === "") return "—";
	if (Array.isArray(a.value)) return a.value.join(", ");
	if (a.type === "yes_no") return a.value === "yes" ? "Yes" : "No";
	if (a.type === "date") {
		const d = new Date(`${a.value}T12:00:00Z`);
		return d.toLocaleDateString("en-US", {
			timeZone: "UTC",
			month: "long",
			day: "numeric",
			year: "numeric",
		});
	}
	return a.value;
}

/** Read stored answers safely (the column is JSON). */
export function readAnswers(json: unknown): StoredAnswer[] {
	if (!Array.isArray(json)) return [];
	return json.filter(
		(a): a is StoredAnswer =>
			!!a &&
			typeof a === "object" &&
			typeof (a as StoredAnswer).fieldId === "string" &&
			typeof (a as StoredAnswer).label === "string",
	);
}

/** Options typed one per line → a clean list. */
export function parseOptions(text: string): string[] {
	return [
		...new Set(
			text
				.split(/\r?\n/)
				.map((s) => s.trim().slice(0, OPTION_MAX))
				.filter(Boolean),
		),
	].slice(0, MAX_OPTIONS);
}

// ─── Starter templates ─────────────────────────────────────────────────────

export type TemplateField = Omit<FieldDef, "id"> & { help?: string };
export type FormTemplate = {
	key: "connect" | "serve" | "baptism" | "blank";
	title: string;
	description: string;
	confirmationMessage: string;
	fields: TemplateField[];
};

const f = (
	label: string,
	type: FieldType,
	extra: Partial<TemplateField> = {},
): TemplateField => ({
	label,
	type,
	options: [],
	required: false,
	mapsTo: null,
	...extra,
});

const nameFields = (): TemplateField[] => [
	f("First name", "short_text", { required: true, mapsTo: "first_name" }),
	f("Last name", "short_text", { required: true, mapsTo: "last_name" }),
	f("Email", "email", { required: true, mapsTo: "email" }),
	f("Phone", "phone", { mapsTo: "phone" }),
];

export const TEMPLATES: ReadonlyArray<FormTemplate> = [
	{
		key: "connect",
		title: "Connect card",
		description: "We're so glad you're here! Tell us a little about you.",
		confirmationMessage:
			"Thank you! Someone from our team will reach out soon.",
		fields: [
			...nameFields(),
			f("Is this your first time with us?", "yes_no"),
			f("How did you hear about Heart City?", "choice", {
				options: [
					"A friend or family member",
					"Social media",
					"Drove by",
					"Online search",
					"Other",
				],
			}),
			f("I'd like to…", "checkboxes", {
				options: [
					"Learn more about following Jesus",
					"Get baptized",
					"Join a group",
					"Serve on a team",
					"Meet with a pastor",
				],
			}),
			f("How can we pray for you?", "long_text"),
		],
	},
	{
		key: "serve",
		title: "Serve interest",
		description:
			"Thanks for wanting to serve! Tell us where you'd like to help.",
		confirmationMessage:
			"Thank you! A team leader will contact you about next steps.",
		fields: [
			...nameFields(),
			f("Where would you like to serve?", "checkboxes", {
				required: true,
				options: [
					"Worship",
					"Kids",
					"Youth",
					"Greeting & hospitality",
					"Production (sound, lights, camera)",
					"Anywhere I'm needed",
				],
			}),
			f("Anything we should know?", "long_text"),
		],
	},
	{
		key: "baptism",
		title: "Baptism",
		description: "We'd love to celebrate this step with you.",
		confirmationMessage:
			"Thank you! A pastor will contact you about the next baptism Sunday.",
		fields: [
			...nameFields(),
			f("Birthday", "date", { mapsTo: "birthdate" }),
			f("Have you put your trust in Jesus?", "yes_no", { required: true }),
			f("Tell us your story", "long_text", {
				help: "A few sentences is great.",
			}),
		],
	},
	{
		key: "blank",
		title: "New form",
		description: "",
		confirmationMessage: "Thank you! We got your answers.",
		fields: [],
	},
];

// ─── Messages ──────────────────────────────────────────────────────────────

export type NewSubmissionText = {
	formTitle: string;
	/** Adult's name, or null (child or no name given). */
	personName: string | null;
	origin: string;
	path: string;
};

/** Staff alert: the form and the name only — never the answers. */
export function staffAlertEmail(t: NewSubmissionText) {
	const who = t.personName ?? "Someone";
	return {
		subject: `New ${t.formTitle}: ${who}`,
		text: `${who} sent the "${t.formTitle}" form.\n\nSee it: ${t.origin}${t.path}\n\n— Heart City Church`,
	};
}

export function staffAlertPayload(t: NewSubmissionText): PushPayload {
	return {
		title: clip(`New ${t.formTitle}`, 60),
		body: clip(`${t.personName ?? "Someone"} sent the form.`, 160),
		url: t.path,
		tag: `form-${t.formTitle}`,
	};
}
