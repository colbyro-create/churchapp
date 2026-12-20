// Registration extras (docs/07 § 114): age / grade limits per ticket type,
// leader approval, and QR tickets. Pure — no DB, no Next; unit-tested.

import {
	ageInYears,
	gradeFor,
	gradeLabel,
} from "@/modules/attendance/checkin-rules";

// ─── Age / grade limits ────────────────────────────────────────────────────

export type AgeLimits = {
	minAge: number | null;
	maxAge: number | null;
	/** 0 = kindergarten, 1–12 = grades (Texas cut-off from the birthday). */
	minGrade: number | null;
	maxGrade: number | null;
};

export function hasLimits(t: AgeLimits): boolean {
	return (
		t.minAge !== null ||
		t.maxAge !== null ||
		t.minGrade !== null ||
		t.maxGrade !== null
	);
}

const gradeShort = (g: number) => (g === 0 ? "K" : gradeLabel(g));

/** "Ages 12–18", "Grades 6th grade–8th grade" → short text for the ticket. */
export function limitsText(t: AgeLimits): string | null {
	const parts: string[] = [];
	if (t.minAge !== null && t.maxAge !== null) {
		parts.push(`Ages ${t.minAge}–${t.maxAge}`);
	} else if (t.minAge !== null) {
		parts.push(`Ages ${t.minAge}+`);
	} else if (t.maxAge !== null) {
		parts.push(`Ages ${t.maxAge} and under`);
	}
	if (t.minGrade !== null && t.maxGrade !== null) {
		parts.push(
			t.minGrade === t.maxGrade
				? gradeShort(t.minGrade)
				: `${gradeShort(t.minGrade)} – ${gradeShort(t.maxGrade)}`,
		);
	} else if (t.minGrade !== null) {
		parts.push(`${gradeShort(t.minGrade)} and up`);
	} else if (t.maxGrade !== null) {
		parts.push(`${gradeShort(t.maxGrade)} and under`);
	}
	return parts.length ? parts.join(" · ") : null;
}

/**
 * Why this person can't have this ticket type, or null when they can.
 * `birth` and `day` are "YYYY-MM-DD"; `day` is the event's first day (or
 * today). No birthday on file → only a leader can pick a limited type.
 */
export function limitProblem(
	t: AgeLimits & { name: string },
	who: string,
	birth: string | null,
	day: string,
): string | null {
	if (!hasLimits(t)) return null;
	if (!birth) {
		return `${t.name} has an age limit — add ${who}'s birthday first, or ask a leader.`;
	}
	const age = ageInYears(birth, day);
	const grade = gradeFor(birth, day);
	const out =
		(t.minAge !== null && age < t.minAge) ||
		(t.maxAge !== null && age > t.maxAge) ||
		(t.minGrade !== null && grade < t.minGrade) ||
		(t.maxGrade !== null && grade > t.maxGrade);
	return out
		? `${t.name} is for ${limitsText(t)} — ${who} can't pick it.`
		: null;
}

/** Read a 0–120 age or K–12 grade box ("" = no limit, "K" = 0). */
export function parseLimit(
	text: string,
	kind: "age" | "grade",
): number | null | "invalid" {
	const v = text.trim().toUpperCase();
	if (!v) return null;
	if (kind === "grade" && (v === "K" || v === "KINDERGARTEN")) return 0;
	if (!/^\d{1,3}$/.test(v)) return "invalid";
	const n = Number(v);
	if (kind === "age" && n > 120) return "invalid";
	if (kind === "grade" && n > 12) return "invalid";
	return n;
}

/** Back into the box: 0 grade → "K". */
export function limitValue(n: number | null, kind: "age" | "grade"): string {
	if (n === null) return "";
	return kind === "grade" && n === 0 ? "K" : String(n);
}

// ─── Approval ──────────────────────────────────────────────────────────────

export type ApprovalState = "none" | "waiting" | "approved" | "declined";

export function approvalState(s: {
	awaitingApprovalSince: Date | null;
	approvedAt: Date | null;
	declinedAt: Date | null;
}): ApprovalState {
	if (s.declinedAt) return "declined";
	if (s.awaitingApprovalSince) return "waiting";
	if (s.approvedAt) return "approved";
	return "none";
}

export const APPROVAL_LABEL: Record<ApprovalState, string> = {
	none: "",
	waiting: "Waiting for approval",
	approved: "Approved",
	declined: "Declined",
};

// ─── Tickets ───────────────────────────────────────────────────────────────

/** No 0/O, 1/I/L — easy to read out and type. */
export const TICKET_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const TICKET_LENGTH = 8;

export function makeTicketCode(rand: (n: number) => number): string {
	let s = "";
	for (let i = 0; i < TICKET_LENGTH; i++) {
		s += TICKET_ALPHABET[rand(TICKET_ALPHABET.length)];
	}
	return s;
}

/** "abcd-2345 " → "ABCD2345", or null when it can't be a ticket code. */
export function normalizeTicket(text: string): string | null {
	const v = text.toUpperCase().replace(/[\s-]/g, "");
	if (v.length !== TICKET_LENGTH) return null;
	for (const c of v) if (!TICKET_ALPHABET.includes(c)) return null;
	return v;
}

/** "ABCD2345" → "ABCD-2345" for people to read. */
export function showTicket(code: string): string {
	return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** The church time day key ("YYYY-MM-DD") of an instant. */
export function dayKeyIn(d: Date, timezone: string): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(d);
}
