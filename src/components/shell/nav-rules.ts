// Pure rules for the leader app's side menu, phone bar and Home launchpad
// (docs/07 § 117). No React, no database — easy to test.

/** Cookie names (per device). */
export const NAV_FOLD_COOKIE = "hc-nav";
export const PHONE_BAR_COOKIE = "hc-bar";

/** Sections between Home and More on the phone bar. */
export const PHONE_BAR_SIZE = 3;

/**
 * The sections on the phone bar: the ones the person chose (in their order)
 * that they may still open, topped up from the allowed list in menu order.
 * `allowed` is already in menu order.
 */
export function phoneBarKeys(
	allowed: string[],
	chosen: string[] | null,
): string[] {
	const out: string[] = [];
	for (const k of chosen ?? []) {
		if (allowed.includes(k) && !out.includes(k)) out.push(k);
		if (out.length === PHONE_BAR_SIZE) return out;
	}
	for (const k of allowed) {
		if (out.length === PHONE_BAR_SIZE) break;
		if (!out.includes(k)) out.push(k);
	}
	return out;
}

/** Reads the phone bar cookie ("calendar,people,services"); null if unset. */
export function parsePhoneBar(raw: string | undefined | null): string[] | null {
	if (!raw) return null;
	const keys = raw
		.split(",")
		.map((k) => k.trim())
		.filter((k) => /^[a-z-]{1,20}$/.test(k));
	return keys.length ? keys.slice(0, PHONE_BAR_SIZE) : null;
}

/** Ticking a section in "Choose your bar": add (up to the limit) or remove. */
export function toggleBarKey(current: string[], key: string): string[] {
	if (current.includes(key)) return current.filter((k) => k !== key);
	if (current.length >= PHONE_BAR_SIZE) return current;
	return [...current, key];
}

export type SectionBadge = {
	/** Coral number: things waiting for this person. 0 = no badge. */
	count: number;
	/** Line under the name on the Home tile, when something is waiting. */
	note?: string;
};

function plural(n: number, one: string, many: string): string {
	return `${n} ${n === 1 ? one : many}`;
}

/** What a waiting count means, per section, in a few words. */
export function badgeNote(key: string, count: number): string | undefined {
	if (count <= 0) return undefined;
	switch (key) {
		case "calendar":
			return `${plural(count, "request", "requests")} to review`;
		case "people":
			return `${plural(count, "new response or family request", "new responses and family requests")}`;
		case "services":
			return `${plural(count, "person", "people")} asking to serve`;
		case "groups":
			return `${plural(count, "join request", "join requests")}`;
		case "registrations":
			return `${plural(count, "sign-up", "sign-ups")} to approve`;
		default:
			return `${count} waiting`;
	}
}

/** "9+" for big numbers so badges stay small. */
export function badgeLabel(count: number): string {
	return count > 9 ? "9+" : String(count);
}
