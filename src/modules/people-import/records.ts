// Spreadsheet row → clean import record. Pure; shared by the browser
// (preview) and the server (which re-validates with importRecordSchema).
import { z } from "zod";
import type { ColumnMapping, ImportField } from "./columns";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().trim().max(max).nullable();

export const importRecordSchema = z.object({
	row: z.number().int().positive(),
	pcoId: text(64),
	firstName: z.string().trim().min(1).max(100),
	nickname: text(100),
	middleName: text(100),
	lastName: z.string().trim().min(1).max(100),
	email: z.string().trim().toLowerCase().email().max(200).nullable(),
	phone: text(50),
	birthdate: isoDate.nullable(),
	anniversary: isoDate.nullable(),
	gender: z.enum(["male", "female"]).nullable(),
	maritalStatus: z
		.enum(["single", "married", "divorced", "widowed"])
		.nullable(),
	membership: text(100),
	inactive: z.boolean(),
	child: z.boolean(),
	addressLine1: text(200),
	addressLine2: text(200),
	city: text(100),
	state: text(50),
	postalCode: text(20),
	householdKey: text(64),
	householdName: text(120),
	householdPrimary: z.boolean(),
});
export type ImportRecord = z.infer<typeof importRecordSchema>;

export type RowProblem = { row: number; message: string };

/** "1980-03-04", "3/4/1980", "03/04/1980" → "1980-03-04"; anything else → null. */
export function parseDate(raw: string): string | null {
	const v = raw.trim();
	if (!v) return null;
	let y: number;
	let m: number;
	let d: number;
	let match = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
	if (match) {
		y = Number(match[1]);
		m = Number(match[2]);
		d = Number(match[3]);
	} else {
		match = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
		if (!match) return null;
		m = Number(match[1]);
		d = Number(match[2]);
		y = Number(match[3]);
	}
	const date = new Date(Date.UTC(y, m - 1, d));
	if (
		y < 1900 ||
		date.getUTCFullYear() !== y ||
		date.getUTCMonth() !== m - 1 ||
		date.getUTCDate() !== d
	) {
		return null;
	}
	return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseYes(raw: string): boolean {
	return ["yes", "y", "true", "1", "x"].includes(raw.trim().toLowerCase());
}

function parseGender(raw: string): ImportRecord["gender"] {
	const v = raw.trim().toLowerCase();
	if (v === "m" || v === "male") return "male";
	if (v === "f" || v === "female") return "female";
	return null;
}

function parseMarital(raw: string): ImportRecord["maritalStatus"] {
	const v = raw.trim().toLowerCase();
	return v === "single" ||
		v === "married" ||
		v === "divorced" ||
		v === "widowed"
		? v
		: null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Turn data rows (header already removed) into records. Rows without a first
 * and last name are skipped as problems; unreadable dates or emails are
 * dropped with a note, and the rest of the row is kept.
 */
export function rowsToRecords(
	rows: string[][],
	mapping: ColumnMapping,
	firstDataRow = 2,
): { records: ImportRecord[]; problems: RowProblem[] } {
	const records: ImportRecord[] = [];
	const problems: RowProblem[] = [];
	rows.forEach((cells, i) => {
		const row = firstDataRow + i;
		const get = (f: ImportField): string => {
			const idx = mapping[f];
			return idx === undefined ? "" : (cells[idx] ?? "").trim();
		};
		const opt = (f: ImportField, max: number) => get(f).slice(0, max) || null;

		const firstName = get("firstName") || get("givenName");
		const lastName = get("lastName");
		if (!firstName || !lastName) {
			problems.push({ row, message: "Skipped: needs a first and last name." });
			return;
		}

		const date = (f: "birthdate" | "anniversary", label: string) => {
			const raw = get(f);
			const parsed = parseDate(raw);
			if (raw && !parsed)
				problems.push({
					row,
					message: `${label} "${raw}" not understood; left blank.`,
				});
			return parsed;
		};
		const rawEmail = get("email").toLowerCase();
		const email =
			rawEmail && EMAIL_RE.test(rawEmail) ? rawEmail.slice(0, 200) : null;
		if (rawEmail && !email)
			problems.push({
				row,
				message: `Email "${rawEmail}" not valid; left blank.`,
			});

		const nickname = get("nickname");
		records.push({
			row,
			pcoId: opt("pcoId", 64),
			firstName: firstName.slice(0, 100),
			nickname:
				nickname && nickname !== firstName ? nickname.slice(0, 100) : null,
			middleName: opt("middleName", 100),
			lastName: lastName.slice(0, 100),
			email,
			phone: opt("mobilePhone", 50) ?? opt("homePhone", 50),
			birthdate: date("birthdate", "Birthday"),
			anniversary: date("anniversary", "Anniversary"),
			gender: parseGender(get("gender")),
			maritalStatus: parseMarital(get("maritalStatus")),
			membership: opt("membership", 100),
			inactive: get("status").toLowerCase() === "inactive",
			child: parseYes(get("child")),
			addressLine1: opt("addressLine1", 200),
			addressLine2: opt("addressLine2", 200),
			city: opt("city", 100),
			state: opt("state", 50),
			postalCode: opt("postalCode", 20),
			householdKey: opt("householdId", 64),
			householdName: opt("householdName", 120),
			householdPrimary: parseYes(get("householdPrimary")),
		});
	});
	return { records, problems };
}
