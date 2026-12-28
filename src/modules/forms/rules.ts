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
	| "heading"
	| "single_checkbox"
	| "dropdown"
	| "address";

export type PersonField =
	| "first_name"
	| "last_name"
	| "email"
	| "phone"
	| "birthdate"
	| "gender"
	| "marital_status"
	| "anniversary"
	| "address";

export const FIELD_TYPES: ReadonlyArray<{ value: FieldType; label: string }> = [
	{ value: "short_text", label: "Short answer" },
	{ value: "long_text", label: "Paragraph" },
	{ value: "email", label: "Email" },
	{ value: "phone", label: "Phone" },
	{ value: "date", label: "Date" },
	{ value: "number", label: "Number" },
	{ value: "choice", label: "Pick one" },
	{ value: "dropdown", label: "Drop-down" },
	{ value: "checkboxes", label: "Checkboxes" },
	{ value: "single_checkbox", label: "Single checkbox" },
	{ value: "yes_no", label: "Yes / No" },
	{ value: "address", label: "Address" },
	{ value: "heading", label: "Section heading" },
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
	{ value: "gender", label: "Gender", types: ["dropdown", "choice"] },
	{
		value: "marital_status",
		label: "Marital status",
		types: ["dropdown", "choice"],
	},
	{ value: "anniversary", label: "Anniversary", types: ["date"] },
	{ value: "address", label: "Address", types: ["address"] },
];

/** Fixed choices for profile questions (match the profile's own lists). */
export const GENDER_OPTIONS = ["Male", "Female"];
export const MARITAL_OPTIONS = ["Single", "Married", "Divorced", "Widowed"];

export const fieldTypeLabel = (t: FieldType) =>
	FIELD_TYPES.find((f) => f.value === t)?.label ?? t;

export const hasChoices = (t: FieldType) =>
	t === "choice" || t === "checkboxes" || t === "dropdown";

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
	/** Workflow question: answer → workflow id (docs/07 § 135). */
	workflowMap?: unknown;
	/** Show only when an earlier answer matches (docs/07 § 135). */
	showIf?: unknown;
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
	if (f.type === "address") {
		// Street, city, state, ZIP — kept in order, one per line.
		const parts = [0, 1, 2, 3].map((i) =>
			(list[i] ?? "").trim().slice(0, SHORT_MAX),
		);
		if (!parts.some(Boolean))
			return f.required
				? { problem: `Please fill in "${f.label}".` }
				: { value: null };
		if (f.required && (!parts[0] || !parts[1]))
			return { problem: `Add the street and city for "${f.label}".` };
		return { value: parts.join("\n") };
	}
	if (f.type === "single_checkbox") {
		const on = list.some((v) => v === "yes" || v === "on");
		if (f.required && !on) return { problem: `Please tick "${f.label}".` };
		return { value: on ? "yes" : null };
	}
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
		case "dropdown":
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
		// Hidden by its condition: not asked, so nothing is kept.
		if (!isShown(f, answers)) {
			answers.push({
				fieldId: f.id,
				label: f.label,
				type: f.type,
				value: null,
			});
			continue;
		}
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
	if (a.type === "single_checkbox") return a.value === "yes" ? "Yes" : "—";
	if (a.type === "address")
		return a.value
			.split("\n")
			.map((x) => x.trim())
			.filter(Boolean)
			.join(", ");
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

// ─── Building (docs/07 § 135) ─────────────────────────────────────────────

/** Name and email are always asked first — every form can find or make
 * the person's record from them. These questions can't be removed. */
export const CONTACT_FIELDS: ReadonlyArray<{
	label: string;
	type: FieldType;
	mapsTo: PersonField;
}> = [
	{ label: "First name", type: "short_text", mapsTo: "first_name" },
	{ label: "Last name", type: "short_text", mapsTo: "last_name" },
	{ label: "Email", type: "email", mapsTo: "email" },
];

export const isLocked = (f: { mapsTo: PersonField | null }) =>
	f.mapsTo === "first_name" || f.mapsTo === "last_name" || f.mapsTo === "email";

export type PaletteKey =
	| "p_phone"
	| "p_address"
	| "p_birthdate"
	| "p_gender"
	| "p_marital"
	| "p_anniversary"
	| "w_single"
	| "w_checkboxes"
	| "w_dropdown"
	| "b_text"
	| "b_paragraph"
	| "b_single"
	| "b_checkboxes"
	| "b_choice"
	| "b_dropdown"
	| "b_yes_no"
	| "b_date"
	| "b_number"
	| "b_heading";

type NewField = {
	label: string;
	type: FieldType;
	options: string[];
	mapsTo: PersonField | null;
	workflowMap: Record<string, string> | null;
};

export const PALETTE: ReadonlyArray<{
	group: "profile" | "workflow" | "basic";
	key: PaletteKey;
	label: string;
	make: NewField;
}> = (
	[
		[
			"profile",
			"p_phone",
			"Phone number",
			"Phone number",
			"phone",
			[],
			"phone",
		],
		["profile", "p_address", "Address", "Address", "address", [], "address"],
		[
			"profile",
			"p_birthdate",
			"Birthdate",
			"Birthdate",
			"date",
			[],
			"birthdate",
		],
		[
			"profile",
			"p_gender",
			"Gender",
			"Gender",
			"dropdown",
			GENDER_OPTIONS,
			"gender",
		],
		[
			"profile",
			"p_marital",
			"Marital status",
			"Marital status",
			"dropdown",
			MARITAL_OPTIONS,
			"marital_status",
		],
		[
			"profile",
			"p_anniversary",
			"Anniversary",
			"Anniversary",
			"date",
			[],
			"anniversary",
		],
		[
			"workflow",
			"w_single",
			"Single checkbox",
			"Yes, I'd like someone to reach out",
			"single_checkbox",
			[],
			null,
		],
		[
			"workflow",
			"w_checkboxes",
			"Checkboxes",
			"I'd like to…",
			"checkboxes",
			["Option 1", "Option 2"],
			null,
		],
		[
			"workflow",
			"w_dropdown",
			"Drop-down",
			"Pick one",
			"dropdown",
			["Option 1", "Option 2"],
			null,
		],
		["basic", "b_text", "Text", "Question", "short_text", [], null],
		["basic", "b_paragraph", "Paragraph", "Question", "long_text", [], null],
		[
			"basic",
			"b_single",
			"Single checkbox",
			"Question",
			"single_checkbox",
			[],
			null,
		],
		[
			"basic",
			"b_checkboxes",
			"Checkboxes",
			"Question",
			"checkboxes",
			["Option 1", "Option 2"],
			null,
		],
		[
			"basic",
			"b_choice",
			"Multiple choice",
			"Question",
			"choice",
			["Option 1", "Option 2"],
			null,
		],
		[
			"basic",
			"b_dropdown",
			"Drop-down",
			"Question",
			"dropdown",
			["Option 1", "Option 2"],
			null,
		],
		["basic", "b_yes_no", "Yes / No", "Question", "yes_no", [], null],
		["basic", "b_date", "Date", "Date", "date", [], null],
		["basic", "b_number", "Number", "Number", "number", [], null],
		[
			"basic",
			"b_heading",
			"Section heading",
			"Section heading",
			"heading",
			[],
			null,
		],
	] as const
).map(([group, key, label, q, type, options, mapsTo]) => ({
	group,
	key,
	label,
	make: {
		label: q,
		type,
		options: [...options],
		mapsTo,
		workflowMap: group === "workflow" ? {} : null,
	},
}));

export const PALETTE_GROUPS = [
	{
		group: "profile",
		label: "Profile fields",
		hint: "Saved on the person's profile (only fills blanks).",
	},
	{
		group: "workflow",
		label: "Workflow questions",
		hint: "An answer can add the person to a workflow.",
	},
	{ group: "basic", label: "Basic fields", hint: "Saved with the submission." },
] as const;

/** Read a field's workflow map: answer → workflow id. */
export function readWorkflowMap(raw: unknown): Record<string, string> | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const out: Record<string, string> = {};
	for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
		if (typeof v === "string" && v) out[k.slice(0, OPTION_MAX)] = v;
	}
	return out;
}

export const isWorkflowQuestion = (f: Pick<FieldDef, "workflowMap">) =>
	readWorkflowMap(f.workflowMap) !== null;

/** Which workflows a submission's answers ask for (each once). */
export function workflowsFor(
	fields: ReadonlyArray<Pick<FieldDef, "id" | "type" | "workflowMap">>,
	answers: ReadonlyArray<StoredAnswer>,
): string[] {
	const out = new Set<string>();
	for (const f of fields) {
		const map = readWorkflowMap(f.workflowMap);
		if (!map) continue;
		const a = answers.find((x) => x.fieldId === f.id)?.value;
		const picked =
			a === null || a === undefined ? [] : Array.isArray(a) ? a : [a];
		for (const v of picked) {
			const wf = map[v];
			if (wf) out.add(wf);
		}
	}
	return [...out];
}

/** How many automations a form has: its tag, its whole-form workflow, and
 * each workflow an answer can start. */
export function countAutomations(f: {
	tagId: string | null;
	workflowId: string | null;
	fields: ReadonlyArray<{ workflowMap?: unknown }>;
}): number {
	let n = (f.tagId ? 1 : 0) + (f.workflowId ? 1 : 0);
	for (const x of f.fields)
		n += Object.keys(readWorkflowMap(x.workflowMap) ?? {}).length;
	return n;
}

export type ShowIf = { fieldId: string; values: string[] };

export function readShowIf(raw: unknown): ShowIf | null {
	if (!raw || typeof raw !== "object") return null;
	const r = raw as Record<string, unknown>;
	if (typeof r.fieldId !== "string" || !Array.isArray(r.values)) return null;
	const values = r.values.filter((v): v is string => typeof v === "string");
	return values.length ? { fieldId: r.fieldId, values } : null;
}

/** Answers a question can be "shown if" on (empty = can't be a condition). */
export function conditionChoices(f: Pick<FieldDef, "type" | "options">) {
	if (f.type === "yes_no") return ["yes", "no"];
	if (f.type === "single_checkbox") return ["yes"];
	if (hasChoices(f.type)) return f.options;
	return [];
}

/** Is this question shown, given the answers to the questions before it? */
export function isShown(
	f: Pick<FieldDef, "showIf">,
	before: ReadonlyArray<Pick<StoredAnswer, "fieldId" | "value">>,
): boolean {
	const cond = readShowIf(f.showIf);
	if (!cond) return true;
	const a = before.find((x) => x.fieldId === cond.fieldId)?.value;
	const got = a === null || a === undefined ? [] : Array.isArray(a) ? a : [a];
	return got.some((v) => cond.values.includes(v));
}

/** Profile details from a submission, in the profile's own shape. Only
 * blanks are ever filled with these. */
export type ProfileFill = {
	phone?: string;
	birthdate?: string;
	gender?: "male" | "female";
	maritalStatus?: "single" | "married" | "divorced" | "widowed";
	anniversary?: string;
	address?: { line1: string; city: string; state: string; postalCode: string };
};

export function profileFill(
	fields: ReadonlyArray<FieldDef>,
	answers: ReadonlyArray<StoredAnswer>,
): ProfileFill {
	const out: ProfileFill = {};
	for (const f of fields) {
		if (!f.mapsTo) continue;
		const v = answers.find((x) => x.fieldId === f.id)?.value;
		if (typeof v !== "string" || !v) continue;
		if (f.mapsTo === "phone") out.phone = v;
		else if (f.mapsTo === "birthdate") out.birthdate = v;
		else if (f.mapsTo === "anniversary") out.anniversary = v;
		else if (f.mapsTo === "gender") {
			const g = v.toLowerCase();
			if (g === "male" || g === "female") out.gender = g;
		} else if (f.mapsTo === "marital_status") {
			const m = v.toLowerCase();
			if (
				m === "single" ||
				m === "married" ||
				m === "divorced" ||
				m === "widowed"
			)
				out.maritalStatus = m;
		} else if (f.mapsTo === "address") {
			const [line1 = "", city = "", state = "", postalCode = ""] =
				v.split("\n");
			if (line1 && city) out.address = { line1, city, state, postalCode };
		}
	}
	return out;
}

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
