// Family self-service rules (docs/07 § 119). Pure — no I/O.

import type { HouseholdRoleValue } from "./schema";

export const INVITE_DAYS = 14;
/** Open (unused, unexpired) invites a household may have at once. */
export const MAX_OPEN_INVITES = 10;
export const FAMILY_CODE_RE = /^[23456789abcdefghjkmnpqrstuvwxyz]{10}$/;
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

/** A 10-character invite code; `rand` gives random bytes. */
export function newFamilyCode(rand: (n: number) => Uint8Array): string {
	const bytes = rand(10);
	let out = "";
	for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
	return out;
}

export function householdNameFor(lastName: string): string {
	const name = lastName.trim();
	return name ? `${name} Household` : "My Household";
}

export type InviteState = "open" | "used" | "expired" | "cancelled";

export function inviteState(
	invite: { acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date },
	now: Date,
): InviteState {
	if (invite.revokedAt) return "cancelled";
	if (invite.acceptedAt) return "used";
	if (invite.expiresAt <= now) return "expired";
	return "open";
}

/** "spouse" only while the household has no spouse yet; otherwise "adult". */
export function joinRole(
	wanted: "spouse" | "adult",
	roles: ReadonlyArray<HouseholdRoleValue>,
): HouseholdRoleValue {
	return wanted === "spouse" && !roles.includes("spouse") ? "spouse" : "adult";
}

const GROWN_UP: ReadonlyArray<HouseholdRoleValue> = ["head", "spouse", "adult"];

/**
 * Someone leaves their old household to join another. Their children come
 * with them only when nobody else grown-up is left to look after them.
 * Returns who moves along and whether the old household is left empty.
 */
export function leavingPlan(
	moverId: string,
	members: ReadonlyArray<{ personId: string; role: HouseholdRoleValue }>,
): { childrenMoving: string[]; emptied: boolean } {
	const others = members.filter((m) => m.personId !== moverId);
	const grownUpsLeft = others.some((m) => GROWN_UP.includes(m.role));
	const childrenMoving = grownUpsLeft
		? []
		: others.filter((m) => m.role === "child").map((m) => m.personId);
	const remaining = others.length - childrenMoving.length;
	return { childrenMoving, emptied: remaining === 0 };
}

export const INVITE_ROLE_LABEL = {
	spouse: "My spouse",
	adult: "Another grown-up",
} as const;

// ─── Add spouse by name (docs/07 § 120) ─────────────────────────────────────

/** Name searches one account may run per hour. */
export const FAMILY_SEARCHES_PER_HOUR = 30;
/** Most names one search shows. */
export const FAMILY_SEARCH_RESULTS = 6;

export type NameSearch =
	| { ok: false }
	| { ok: true; first: string; last: string | null };

/**
 * "Lauren" → first name starts with "lauren"; "Lauren Ol" → first name
 * starts with "lauren" AND last name starts with "ol". Needs 3+ letters of a
 * first name, so a last name alone never lists a whole family.
 */
export function parseNameSearch(raw: string | null | undefined): NameSearch {
	const words = (raw ?? "")
		.normalize("NFKC")
		.replace(/[^\p{L}\p{M}'\- ]/gu, " ")
		.trim()
		.split(/\s+/)
		.filter(Boolean);
	const first = words[0]?.toLowerCase() ?? "";
	if (first.length < 3 || first.length > 40) return { ok: false };
	const last = words.slice(1).join(" ").toLowerCase().slice(0, 40);
	return { ok: true, first, last: last || null };
}

/** What a search shows: first name (or nickname) and last initial only. */
export function privateNameLabel(p: {
	firstName: string;
	nickname?: string | null;
	lastName: string;
}): string {
	const first = (p.nickname?.trim() || p.firstName).trim();
	const initial = p.lastName.trim().charAt(0).toUpperCase();
	return initial ? `${first} ${initial}.` : first;
}
