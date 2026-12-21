// Our import fields and the Planning Center (and common) column names that
// map to them. Matching ignores case, spaces, underscores and punctuation.

export const IMPORT_FIELDS = [
	"pcoId",
	"firstName",
	"givenName",
	"nickname",
	"middleName",
	"lastName",
	"email",
	"mobilePhone",
	"homePhone",
	"birthdate",
	"anniversary",
	"gender",
	"maritalStatus",
	"membership",
	"status",
	"child",
	"addressLine1",
	"addressLine2",
	"city",
	"state",
	"postalCode",
	"householdId",
	"householdName",
	"householdPrimary",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const FIELD_LABEL: Record<ImportField, string> = {
	pcoId: "Planning Center person ID",
	firstName: "First name",
	givenName: "Given (legal) name",
	nickname: "Goes by",
	middleName: "Middle name",
	lastName: "Last name",
	email: "Email",
	mobilePhone: "Mobile phone",
	homePhone: "Home phone",
	birthdate: "Birthday",
	anniversary: "Anniversary",
	gender: "Gender",
	maritalStatus: "Marital status",
	membership: "Membership (Visitor / Member / Serve Team / Staff)",
	status: "Active / inactive",
	child: "Child (yes/no)",
	addressLine1: "Street address",
	addressLine2: "Apartment, suite",
	city: "City",
	state: "State",
	postalCode: "ZIP",
	householdId: "Household ID",
	householdName: "Household name",
	householdPrimary: "Household primary contact (yes/no)",
};

const ALIASES: Record<ImportField, string[]> = {
	pcoId: ["person id", "personid", "pco id", "planning center id", "id"],
	firstName: ["first name", "firstname", "first"],
	givenName: ["given name"],
	nickname: ["nickname", "goes by", "preferred name"],
	middleName: ["middle name", "middle"],
	lastName: ["last name", "lastname", "surname", "last"],
	email: [
		"home email",
		"email",
		"email address",
		"primary email",
		"personal email",
	],
	mobilePhone: [
		"mobile phone number",
		"mobile phone",
		"mobile",
		"cell phone",
		"cell",
		"phone",
	],
	homePhone: ["home phone number", "home phone"],
	birthdate: ["birthdate", "birthday", "date of birth", "dob"],
	anniversary: ["anniversary", "wedding anniversary"],
	gender: ["gender", "sex"],
	maritalStatus: ["marital status"],
	membership: ["membership", "membership status", "member status"],
	status: ["status"],
	child: ["child", "is child"],
	addressLine1: [
		"home address street line 1",
		"address street line 1",
		"street line 1",
		"address line 1",
		"street address",
		"address",
		"street",
	],
	addressLine2: [
		"home address street line 2",
		"address street line 2",
		"street line 2",
		"address line 2",
	],
	city: ["home address city", "address city", "city"],
	state: ["home address state", "address state", "state"],
	postalCode: [
		"home address zip code",
		"address zip code",
		"zip code",
		"zip",
		"postal code",
	],
	householdId: ["household id", "householdid"],
	householdName: ["household name", "household"],
	householdPrimary: [
		"household primary contact",
		"primary contact",
		"household primary",
	],
};

export function normalizeHeader(h: string): string {
	return h
		.toLowerCase()
		.replace(/[_\-./()]+/g, " ")
		.replace(/[^a-z0-9 ]/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

export type ColumnMapping = Partial<Record<ImportField, number>>;

/**
 * Best guess at which column feeds each field. Earlier aliases win (so
 * "Home Email" beats "Work Email"), and a column is used at most once.
 */
export function autoMapColumns(headers: string[]): ColumnMapping {
	const normalized = headers.map(normalizeHeader);
	const used = new Set<number>();
	const mapping: ColumnMapping = {};
	for (const field of IMPORT_FIELDS) {
		for (const alias of ALIASES[field]) {
			const idx = normalized.findIndex((h, i) => h === alias && !used.has(i));
			if (idx !== -1) {
				mapping[field] = idx;
				used.add(idx);
				break;
			}
		}
	}
	return mapping;
}
