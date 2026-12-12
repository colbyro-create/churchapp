// Church emails (docs/07 § 67): birthday / anniversary greetings and emails
// to a saved list. Pure rules — no database — so they're easy to test.

import { isProtectedMinor } from "@/modules/dashboard/dates";

export const GREETING_KINDS = ["birthday", "anniversary"] as const;
export type GreetingKind = (typeof GREETING_KINDS)[number];

export const SUBJECT_MAX = 150;
export const BODY_MAX = 10_000;
/** Emails to lists one person may send in an hour. */
export const LIST_EMAILS_PER_HOUR = 3;
/** Largest list we'll email in one go. */
export const MAX_RECIPIENTS = 2000;
/** Resend's batch API takes up to 100 at a time. */
export const BATCH_SIZE = 100;

export const GREETING_DEFAULTS: Record<
	GreetingKind,
	{ label: string; subject: string; body: string; help: string }
> = {
	birthday: {
		label: "Birthday email",
		subject: "Happy birthday, {first_name}!",
		body: "Hi {first_name},\n\nHappy birthday from all of us at Heart City Church! We're so thankful for you, and we're praying God's blessing over the year ahead.\n\n\"The LORD bless you and keep you; the LORD make his face shine on you and be gracious to you.\" — Numbers 6:24–25\n\nWith love,\nYour Heart City Church family",
		help: "Goes out on the morning of each adult's birthday.",
	},
	anniversary: {
		label: "Anniversary email",
		subject: "Happy anniversary, {first_name}!",
		body: 'Hi {first_name},\n\nHappy {years} anniversary! We celebrate you today and pray God keeps blessing your marriage.\n\n"Above all, love each other deeply." — 1 Peter 4:8\n\nWith love,\nYour Heart City Church family',
		help: "Goes out on the morning of a wedding anniversary. A couple sharing one email address gets one email.",
	},
};

export const PLACEHOLDER_HELP: Record<GreetingKind | "list", string> = {
	birthday: "{first_name} = their first name.",
	anniversary:
		"{first_name} = their first name (both names for a couple), {years} = “10th”.",
	list: "{first_name} = their first name (both names when two people share an email).",
};

/** 1 → "1st", 12 → "12th". */
function ordinal(n: number): string {
	const teen = n % 100 >= 11 && n % 100 <= 13;
	const suffix = teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
	return `${n}${suffix}`;
}

/** Fill {first_name}, {years} and {church}. Unknown {years} drops out. */
export function fillEmail(
	text: string,
	v: { firstName: string; years?: number | null },
): string {
	return text
		.replaceAll("{first_name}", v.firstName)
		.replaceAll("{church}", "Heart City Church")
		.replaceAll("{years} ", v.years ? `${ordinal(v.years)} ` : "")
		.replaceAll("{years}", v.years ? ordinal(v.years) : "");
}

/** The words under every church email, with the "stop" link. */
export function emailFooter(stopLink: string): string {
	return `\n\n—\nHeart City Church · Angleton, TX\nDon't want emails like this? ${stopLink}`;
}

/** "YYYY-MM-DD" → its parts. */
export function parseDayKey(key: string): {
	year: number;
	month: number;
	day: number;
} {
	const [y, m, d] = key.split("-").map(Number);
	return { year: y, month: m, day: d };
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/**
 * The month/days a date-of-year matches today. Feb 29 dates are greeted on
 * Feb 28 in years without a Feb 29.
 */
export function matchingDays(
	todayKey: string,
): { month: number; day: number }[] {
	const { year, month, day } = parseDayKey(todayKey);
	const out = [{ month, day }];
	if (month === 2 && day === 28 && !isLeap(year))
		out.push({ month: 2, day: 29 });
	return out;
}

/** Is `date` (a calendar date, UTC midnight) on today's month/day? */
export function isOnDay(date: Date, todayKey: string): boolean {
	return matchingDays(todayKey).some(
		(d) => date.getUTCMonth() + 1 === d.month && date.getUTCDate() === d.day,
	);
}

/** Whole years married on today (null if the date is today or later). */
export function anniversaryYears(
	anniversary: Date,
	todayKey: string,
): number | null {
	const years = parseDayKey(todayKey).year - anniversary.getUTCFullYear();
	return years > 0 ? years : null;
}

export type Emailable = {
	id: string;
	firstName: string;
	nickname: string | null;
	email: string | null;
	birthdate: Date | null;
	emailOptOutAt: Date | null;
};

export type Recipient = {
	email: string;
	/** People at this address, in list order. */
	personIds: string[];
	/** "Ann" or "Ann & Bob" or "Ann, Bob & Cy". */
	names: string;
};

/** "Ann", "Ann & Bob", "Ann, Bob & Cy". */
export function joinNames(names: string[]): string {
	const unique = [...new Set(names)];
	if (unique.length <= 1) return unique[0] ?? "";
	return `${unique.slice(0, -1).join(", ")} & ${unique.at(-1)}`;
}

export const cleanEmail = (e: string | null) => e?.trim().toLowerCase() || null;

/**
 * Who on a list gets the email. Children (18 and under) never do; people
 * without an email or who turned church emails off are skipped and counted.
 * People sharing one address get one email.
 */
export function planRecipients(
	people: Emailable[],
	today: Date,
): {
	recipients: Recipient[];
	skippedChildren: number;
	skippedNoEmail: number;
	skippedOptOut: number;
} {
	let skippedChildren = 0;
	let skippedNoEmail = 0;
	let skippedOptOut = 0;
	const byEmail = new Map<string, { ids: string[]; names: string[] }>();
	for (const p of people) {
		if (isProtectedMinor(p.birthdate, today)) {
			skippedChildren++;
			continue;
		}
		const email = cleanEmail(p.email);
		if (!email?.includes("@")) {
			skippedNoEmail++;
			continue;
		}
		if (p.emailOptOutAt) {
			skippedOptOut++;
			continue;
		}
		const row = byEmail.get(email) ?? { ids: [], names: [] };
		row.ids.push(p.id);
		row.names.push(p.nickname || p.firstName);
		byEmail.set(email, row);
	}
	return {
		recipients: [...byEmail].map(([email, r]) => ({
			email,
			personIds: r.ids,
			names: joinNames(r.names),
		})),
		skippedChildren,
		skippedNoEmail,
		skippedOptOut,
	};
}

/** Adults only — the greeting rule (birthdate unknown counts as adult). */
export function greetable(p: { birthdate: Date | null }, today: Date): boolean {
	return !isProtectedMinor(p.birthdate, today);
}

/** Short, plain summary of who was skipped ("3 children, 2 with no email"). */
export function skippedText(s: {
	skippedChildren: number;
	skippedNoEmail: number;
	skippedOptOut: number;
}): string {
	const parts = [
		s.skippedChildren
			? `${s.skippedChildren} ${s.skippedChildren === 1 ? "child" : "children"}`
			: null,
		s.skippedNoEmail ? `${s.skippedNoEmail} with no email` : null,
		s.skippedOptOut ? `${s.skippedOptOut} who turned church emails off` : null,
	].filter(Boolean);
	return parts.length ? `Skipped: ${parts.join(", ")}.` : "";
}
