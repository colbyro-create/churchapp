// Custom field answers: normalize what someone typed into the stored text,
// and turn stored text back into something readable. Pure; unit-tested.

export const FIELD_TYPES = [
	"text",
	"number",
	"date",
	"yes_no",
	"choice",
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
	text: "Text",
	number: "Number",
	date: "Date",
	yes_no: "Yes / No",
	choice: "Choose one",
};

export const MAX_TEXT = 500;

export type FieldDef = { fieldType: FieldType; options: string[] };

export type Normalized =
	| { ok: true; value: string | null }
	| { ok: false; message: string };

/** Raw input → stored value (null = blank, delete the answer). */
export function normalizeFieldValue(field: FieldDef, raw: string): Normalized {
	const v = raw.trim();
	if (v === "") return { ok: true, value: null };
	switch (field.fieldType) {
		case "text":
			return v.length <= MAX_TEXT
				? { ok: true, value: v }
				: { ok: false, message: `Keep it under ${MAX_TEXT} characters.` };
		case "number": {
			const cleaned = v.replace(/,/g, "");
			if (!/^-?\d+(\.\d+)?$/.test(cleaned) || cleaned.length > 18) {
				return { ok: false, message: "Enter a number." };
			}
			return { ok: true, value: String(Number(cleaned)) };
		}
		case "date": {
			const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
			if (!m) return { ok: false, message: "Enter a date." };
			const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
			const valid =
				d.getUTCFullYear() === +m[1] &&
				d.getUTCMonth() === +m[2] - 1 &&
				d.getUTCDate() === +m[3] &&
				+m[1] >= 1900 &&
				+m[1] <= 2100;
			return valid
				? { ok: true, value: v }
				: { ok: false, message: "Enter a real date." };
		}
		case "yes_no":
			return v === "yes" || v === "no"
				? { ok: true, value: v }
				: { ok: false, message: "Choose yes or no." };
		case "choice":
			return field.options.includes(v)
				? { ok: true, value: v }
				: { ok: false, message: "Pick one of the choices." };
	}
}

/** Stored value → what to show on a profile. */
export function displayFieldValue(field: FieldDef, value: string): string {
	switch (field.fieldType) {
		case "yes_no":
			return value === "yes" ? "Yes" : "No";
		case "date": {
			const [y, m, d] = value.split("-").map(Number);
			return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
				timeZone: "UTC",
				month: "long",
				day: "numeric",
				year: "numeric",
			});
		}
		default:
			return value;
	}
}

/** "Small, Medium, Large" (one per line or comma-separated) → clean list. */
export function parseOptions(raw: string): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const part of raw.split(/[\n,]/)) {
		const o = part.trim().slice(0, 60);
		if (o && !seen.has(o.toLowerCase())) {
			seen.add(o.toLowerCase());
			out.push(o);
		}
	}
	return out;
}

/** Options as stored (JSON) → string[] (anything odd → []). */
export function readOptions(json: unknown): string[] {
	return Array.isArray(json)
		? json.filter((o): o is string => typeof o === "string")
		: [];
}
