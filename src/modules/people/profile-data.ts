// Maps validated profile input to database columns. Shared by people and
// household (family) actions. Pure — no I/O.

import type { UpdateOwnProfileInput } from "./schema";

type OwnProfileFields = Omit<UpdateOwnProfileInput, "id">;

export function toDbDate(value: string | null | undefined): Date | null {
	// Empty string from forms should be treated as null.
	if (!value) return null;
	return new Date(`${value}T00:00:00Z`);
}

export function nullIfEmpty(value: string | null | undefined): string | null {
	return value && value.length > 0 ? value : null;
}

/** Columns a person may set on their own profile. */
export function ownProfileData(p: OwnProfileFields) {
	return {
		firstName: p.firstName,
		middleName: nullIfEmpty(p.middleName),
		nickname: nullIfEmpty(p.nickname),
		lastName: p.lastName,
		email: nullIfEmpty(p.email?.toLowerCase()),
		phone: nullIfEmpty(p.phone),
		birthdate: toDbDate(p.birthdate),
		gender: p.gender ?? null,
		maritalStatus: p.maritalStatus ?? null,
		anniversary: toDbDate(p.anniversary),
		addressLine1: nullIfEmpty(p.addressLine1),
		addressLine2: nullIfEmpty(p.addressLine2),
		city: nullIfEmpty(p.city),
		state: nullIfEmpty(p.state),
		postalCode: nullIfEmpty(p.postalCode),
	};
}
