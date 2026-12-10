// Merging two records (docs/07 § 46): which details the kept record ends up
// with. Pure — no I/O. "keep" is the record that stays; "other" is merged
// into it and then hidden.

export const MERGE_FIELDS = [
	"name",
	"nickname",
	"email",
	"phone",
	"birthdate",
	"gender",
	"maritalStatus",
	"anniversary",
	"joinDate",
	"membershipStatusId",
	"address",
	"photo",
] as const;
export type MergeField = (typeof MERGE_FIELDS)[number];
export type Side = "keep" | "other";
export type Choices = Record<MergeField, Side>;

export const FIELD_LABEL: Record<MergeField, string> = {
	name: "Name",
	nickname: "Goes by",
	email: "Email",
	phone: "Phone",
	birthdate: "Birthday",
	gender: "Gender",
	maritalStatus: "Marital status",
	anniversary: "Anniversary",
	joinDate: "Join date",
	membershipStatusId: "Status",
	address: "Address",
	photo: "Photo",
};

export type MergeRecord = {
	firstName: string;
	middleName: string | null;
	nickname: string | null;
	lastName: string;
	email: string | null;
	phone: string | null;
	birthdate: Date | null;
	gender: string | null;
	maritalStatus: string | null;
	anniversary: Date | null;
	joinDate: Date | null;
	membershipStatusId: string | null;
	addressLine1: string | null;
	addressLine2: string | null;
	city: string | null;
	state: string | null;
	postalCode: string | null;
	photoR2Key: string | null;
};

/** The database columns each choice covers. */
const COLUMNS: Record<MergeField, (keyof MergeRecord)[]> = {
	name: ["firstName", "middleName", "lastName"],
	nickname: ["nickname"],
	email: ["email"],
	phone: ["phone"],
	birthdate: ["birthdate"],
	gender: ["gender"],
	maritalStatus: ["maritalStatus"],
	anniversary: ["anniversary"],
	joinDate: ["joinDate"],
	membershipStatusId: ["membershipStatusId"],
	address: ["addressLine1", "addressLine2", "city", "state", "postalCode"],
	photo: ["photoR2Key"],
};

function isEmpty(r: MergeRecord, f: MergeField): boolean {
	return COLUMNS[f].every((c) => {
		const v = r[c];
		return (
			v === null || v === undefined || (typeof v === "string" && !v.trim())
		);
	});
}

/** Start from the kept record; fill in anything it's missing from the other. */
export function defaultChoices(keep: MergeRecord, other: MergeRecord): Choices {
	const out = {} as Choices;
	for (const f of MERGE_FIELDS) {
		out[f] = isEmpty(keep, f) && !isEmpty(other, f) ? "other" : "keep";
	}
	return out;
}

/** Fields where the two records actually differ (worth showing a choice). */
export function differingFields(
	keep: MergeRecord,
	other: MergeRecord,
): MergeField[] {
	return MERGE_FIELDS.filter((f) =>
		COLUMNS[f].some((c) => String(keep[c] ?? "") !== String(other[c] ?? "")),
	);
}

/** Values to write onto the kept record. */
export function mergedValues(
	_keep: MergeRecord,
	other: MergeRecord,
	choices: Partial<Choices>,
): Partial<MergeRecord> {
	const out: Partial<MergeRecord> = {};
	for (const f of MERGE_FIELDS) {
		if ((choices[f] ?? "keep") !== "other") continue;
		for (const c of COLUMNS[f]) {
			(out as Record<string, unknown>)[c] = other[c];
		}
	}
	return out;
}
