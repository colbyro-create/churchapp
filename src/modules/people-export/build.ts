// Person records → spreadsheet rows. Pure; unit-tested.
// Headers line up with our Planning Center import where they can, so an
// exported file can be brought back in. Medical notes are never exported.

import {
	displayFieldValue,
	type FieldType,
} from "@/modules/custom-fields/values";
import { HOUSEHOLD_ROLE_LABEL } from "@/modules/households/schema";
import { GENDER_LABEL, MARITAL_LABEL } from "@/modules/people/display";

export type ExportPerson = {
	id: string;
	pcoId: string | null;
	firstName: string;
	nickname: string | null;
	middleName: string | null;
	lastName: string;
	email: string | null;
	phone: string | null;
	birthdate: Date | null;
	anniversary: Date | null;
	gender: string | null;
	maritalStatus: string | null;
	joinDate: Date | null;
	membershipStatus: { name: string } | null;
	addressLine1: string | null;
	addressLine2: string | null;
	city: string | null;
	state: string | null;
	postalCode: string | null;
	household: { name: string } | null;
	householdMemberships: { role: string }[];
	tags: { tag: { name: string } }[];
	customValues: { fieldId: string; value: string }[];
};

export type ExportField = {
	id: string;
	name: string;
	fieldType: FieldType;
	options: string[];
};

const BASE_HEADERS = [
	"Planning Center ID",
	"First Name",
	"Nickname",
	"Middle Name",
	"Last Name",
	"Email",
	"Mobile Phone",
	"Birthdate",
	"Anniversary",
	"Gender",
	"Marital Status",
	"Membership",
	"First Connected",
	"Address Line 1",
	"Address Line 2",
	"City",
	"State",
	"ZIP",
	"Household Name",
	"Household Role",
	"Tags",
];

/** Calendar date → YYYY-MM-DD (dates are stored at midnight UTC). */
function ymd(d: Date | null): string {
	return d ? d.toISOString().slice(0, 10) : "";
}

export function exportHeaders(fields: ExportField[]): string[] {
	return [...BASE_HEADERS, ...fields.map((f) => f.name), "Heart City ID"];
}

export function personToRow(p: ExportPerson, fields: ExportField[]): string[] {
	const role = p.householdMemberships[0]?.role;
	const answers = new Map(p.customValues.map((v) => [v.fieldId, v.value]));
	return [
		p.pcoId ?? "",
		p.firstName,
		p.nickname ?? "",
		p.middleName ?? "",
		p.lastName,
		p.email ?? "",
		p.phone ?? "",
		ymd(p.birthdate),
		ymd(p.anniversary),
		p.gender ? (GENDER_LABEL[p.gender] ?? "") : "",
		p.maritalStatus ? (MARITAL_LABEL[p.maritalStatus] ?? "") : "",
		p.membershipStatus?.name ?? "",
		ymd(p.joinDate),
		p.addressLine1 ?? "",
		p.addressLine2 ?? "",
		p.city ?? "",
		p.state ?? "",
		p.postalCode ?? "",
		p.household?.name ?? "",
		role
			? (HOUSEHOLD_ROLE_LABEL[role as keyof typeof HOUSEHOLD_ROLE_LABEL] ?? "")
			: "",
		p.tags.map((t) => t.tag.name).join(", "),
		...fields.map((f) => {
			const v = answers.get(f.id);
			return v === undefined
				? ""
				: f.fieldType === "date"
					? v
					: displayFieldValue(
							{ fieldType: f.fieldType, options: f.options },
							v,
						);
		}),
		p.id,
	];
}
