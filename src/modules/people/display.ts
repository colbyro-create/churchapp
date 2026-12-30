// Pure display helpers for people (no I/O).

type NameParts = {
	firstName: string;
	nickname?: string | null;
	lastName: string;
};

/** "Goes by" name when set: Robert "Bob" Smith → "Bob Smith". */
export function displayName(p: NameParts): string {
	return `${p.nickname?.trim() || p.firstName} ${p.lastName}`;
}

export function initials(p: NameParts): string {
	return ((p.nickname?.trim() || p.firstName)[0] ?? "") + (p.lastName[0] ?? "");
}

type AddressParts = {
	addressLine1: string | null;
	addressLine2: string | null;
	city: string | null;
	state: string | null;
	postalCode: string | null;
};

/** Address as display lines; empty array when nothing is on file. */
export function addressLines(a: AddressParts): string[] {
	const cityLine = [[a.city, a.state].filter(Boolean).join(", "), a.postalCode]
		.filter(Boolean)
		.join(" ");
	return [a.addressLine1, a.addressLine2, cityLine].filter((l): l is string =>
		Boolean(l?.trim()),
	);
}

/** Calendar date stored as UTC midnight → "March 4, 1980". */
export function formatLongDate(d: Date | null): string | null {
	if (!d) return null;
	return d.toLocaleDateString("en-US", {
		timeZone: "UTC",
		month: "long",
		day: "numeric",
		year: "numeric",
	});
}

/** Whole years between a stored calendar date and today (UTC). */
export function yearsSince(d: Date, today: Date = new Date()): number {
	let years = today.getUTCFullYear() - d.getUTCFullYear();
	const beforeAnniversary =
		today.getUTCMonth() < d.getUTCMonth() ||
		(today.getUTCMonth() === d.getUTCMonth() &&
			today.getUTCDate() < d.getUTCDate());
	if (beforeAnniversary) years -= 1;
	return years;
}

export function dateInputValue(d: Date | null): string {
	return d ? d.toISOString().slice(0, 10) : "";
}

export const GENDER_LABEL: Record<string, string> = {
	male: "Male",
	female: "Female",
	// Older records only; no longer offered as a choice.
	unspecified: "Not given",
};

export const MARITAL_LABEL: Record<string, string> = {
	single: "Single",
	married: "Married",
	divorced: "Divorced",
	widowed: "Widowed",
	unspecified: "Prefer not to say",
};
