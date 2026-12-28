// Kids check-in rules (docs/07 § 69). Pure — no DB, no Next.

/** People this age or younger are children (docs/07: 18 and under). */
export const CHILD_MAX_AGE = 18;

/** Day keys are "YYYY-MM-DD" in church time. */
function parts(day: string): [number, number, number] {
	const [y, m, d] = day.split("-").map(Number);
	return [y ?? 0, m ?? 1, d ?? 1];
}

/** Whole months between a birthdate and a day (both "YYYY-MM-DD"). */
export function ageInMonths(birth: string, day: string): number {
	const [by, bm, bd] = parts(birth);
	const [y, m, d] = parts(day);
	let months = (y - by) * 12 + (m - bm);
	if (d < bd) months -= 1;
	return months;
}

export function ageInYears(birth: string, day: string): number {
	return Math.floor(ageInMonths(birth, day) / 12);
}

/**
 * School grade from a birthday, Texas rules: a child starts kindergarten in
 * the school year they are 5 on September 1; school years start August 1.
 * -1 = pre-K, 0 = kindergarten, 1-12 = grades. Under 4 gives -2 or lower.
 */
export function gradeFor(birth: string, day: string): number {
	const [y, m] = parts(day);
	const schoolYear = m >= 8 ? y : y - 1;
	const ageOnSept1 = ageInYears(birth, `${schoolYear}-09-01`);
	return ageOnSept1 - 5;
}

export function gradeLabel(g: number): string {
	if (g === -1) return "Pre-K";
	if (g === 0) return "Kindergarten";
	if (g < -1) return "Not in school";
	const n = g % 10;
	const teen = g >= 11 && g <= 13;
	const suffix = teen
		? "th"
		: n === 1
			? "st"
			: n === 2
				? "nd"
				: n === 3
					? "rd"
					: "th";
	return `${g}${suffix} grade`;
}

export type RoomRule = {
	id: string;
	name: string;
	minMonths: number | null;
	maxMonths: number | null;
	minGrade: number | null;
	maxGrade: number | null;
	isActive: boolean;
};

/** Does a child (by birthday) fit a room's ages/grades on this day? */
export function fitsRoom(room: RoomRule, birth: string, day: string): boolean {
	if (
		room.minMonths === null &&
		room.maxMonths === null &&
		room.minGrade === null &&
		room.maxGrade === null
	) {
		return false; // a room with no rules is only picked by hand
	}
	const months = ageInMonths(birth, day);
	if (months < 0) return false;
	if (room.minMonths !== null && months < room.minMonths) return false;
	if (room.maxMonths !== null && months > room.maxMonths) return false;
	const grade = gradeFor(birth, day);
	if (room.minGrade !== null && grade < room.minGrade) return false;
	if (room.maxGrade !== null && grade > room.maxGrade) return false;
	return true;
}

/** First active room (in order) the child fits, or null. */
export function suggestRoom<R extends RoomRule>(
	rooms: readonly R[],
	birth: string | null,
	day: string,
): R | null {
	if (!birth) return null;
	return rooms.find((r) => r.isActive && fitsRoom(r, birth, day)) ?? null;
}

/** "0–2 yrs", "Pre-K – K", "1st–5th grade" for settings and the station. */
export function roomRuleText(r: RoomRule): string {
	const bits: string[] = [];
	if (r.minMonths !== null || r.maxMonths !== null) {
		const fmt = (m: number) => (m % 12 === 0 ? `${m / 12} yrs` : `${m} mo`);
		const lo = r.minMonths ? fmt(r.minMonths) : "Birth";
		bits.push(
			r.maxMonths === null
				? `${lo} and up`
				: // maxMonths is inclusive: 35 months = "under 3 yrs"
					`${lo} – under ${fmt(r.maxMonths + 1)}`,
		);
	}
	if (r.minGrade !== null || r.maxGrade !== null) {
		const lo = r.minGrade === null ? null : gradeLabel(r.minGrade);
		const hi = r.maxGrade === null ? null : gradeLabel(r.maxGrade);
		if (lo && hi) bits.push(lo === hi ? lo : `${lo} – ${hi}`);
		else if (lo) bits.push(`${lo} and up`);
		else if (hi) bits.push(`up to ${hi}`);
	}
	return bits.join(", ") || "Picked by hand";
}

// ─── security codes ─────────────────────────────────────────────────────────

/** No 0/O, 1/I/L, 2/Z, 5/S, 8/B — easy to read off a sticker. */
export const CODE_ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";
export const CODE_LENGTH = 4;

export function makeCode(random: () => number = Math.random): string {
	let s = "";
	for (let i = 0; i < CODE_LENGTH; i++) {
		s += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
	}
	return s;
}

/** A code not used by anyone still checked in to this session. */
export function freshCode(
	inUse: ReadonlySet<string>,
	random: () => number = Math.random,
): string {
	for (let i = 0; i < 200; i++) {
		const c = makeCode(random);
		// All-digit codes are left for pre-printed stickers (docs/07 § 138).
		if (!inUse.has(c) && !/^\d+$/.test(c)) return c;
	}
	throw new Error("Could not make a free security code.");
}

/** What a volunteer types at pick-up, cleaned: upper case, no spaces. */
export function cleanCode(raw: unknown): string | null {
	if (typeof raw !== "string") return null;
	const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
	if (c.length !== CODE_LENGTH) return null;
	return c;
}

// ─── family search ──────────────────────────────────────────────────────────

export type FamilySearch =
	| { kind: "phone"; digits: string }
	| { kind: "name"; text: string };

/**
 * Station search: 4+ digits = phone (last digits); otherwise a last name of at
 * least 2 letters. Anything shorter finds nothing — we don't list families.
 */
export function parseFamilySearch(raw: unknown): FamilySearch | null {
	if (typeof raw !== "string") return null;
	const t = raw.trim();
	const digits = t.replace(/\D/g, "");
	if (digits.length >= 4 && /^[\d\s()+.-]+$/.test(t)) {
		return { kind: "phone", digits: digits.slice(-10) };
	}
	const text = t.replace(/[^\p{L}' -]/gu, "").trim();
	if (text.length < 2) return null;
	return { kind: "name", text: text.slice(0, 40) };
}

/** First name + last initial, for tags and room lists. */
export function shortName(first: string, last: string): string {
	const l = last.trim();
	return l ? `${first.trim()} ${l[0]?.toUpperCase()}.` : first.trim();
}

// ─── parent pre-check (docs/07 § 70) ────────────────────────────────────────

/** Pre-check opens this long before a service starts… */
export const PRECHECK_OPENS_HOURS = 36;
/** …and closes this long after it starts (late families use the desk). */
export const PRECHECK_CLOSES_MINUTES = 60;

export function precheckOpen(startsAt: Date, now: Date = new Date()): boolean {
	const t = startsAt.getTime();
	const n = now.getTime();
	return (
		n >= t - PRECHECK_OPENS_HOURS * 3_600_000 &&
		n <= t + PRECHECK_CLOSES_MINUTES * 60_000
	);
}

/** Household roles that count as a child's grown-ups. */
export const GUARDIAN_ROLES = ["head", "spouse", "adult"] as const;
