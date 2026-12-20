// Registration rules (docs/07 § 31). Pure; unit-tested.
// Capacity counts people. A group (a family signed up together, or one
// person) is confirmed or waitlisted as a whole — families aren't split.

export type SignupWindow = {
	isClosed: boolean;
	opensAt: Date | null;
	closesAt: Date | null;
	/**
	 * When it starts: sign-ups close then unless closesAt says otherwise.
	 * Null (a registration with no date, docs/07 § 79): open until closed.
	 */
	eventStartsAt: Date | null;
	/** Only approved, live events take sign-ups. */
	eventApproved: boolean;
	/** A draft (docs/07 § 97) takes no sign-ups until it's published. */
	draft?: boolean;
};

export type WindowState =
	| { open: true }
	| {
			open: false;
			reason: "draft" | "closed" | "not_yet" | "ended" | "pending";
	  };

export function signupWindow(w: SignupWindow, now: Date): WindowState {
	if (w.draft) return { open: false, reason: "draft" };
	if (!w.eventApproved) return { open: false, reason: "pending" };
	if (w.isClosed) return { open: false, reason: "closed" };
	if (w.opensAt && now < w.opensAt) return { open: false, reason: "not_yet" };
	const closes = w.closesAt ?? w.eventStartsAt;
	if (closes && now >= closes) return { open: false, reason: "ended" };
	return { open: true };
}

export const WINDOW_MESSAGES: Record<
	Exclude<WindowState, { open: true }>["reason"],
	string
> = {
	draft: "Sign-ups haven't opened yet.",
	pending: "Sign-ups open once this event is approved.",
	closed: "Sign-ups are closed.",
	not_yet: "Sign-ups haven't opened yet.",
	ended: "Sign-ups have ended.",
};

/**
 * Key for people with no selection type (a registration without selection
 * types has one implicit "Standard" spot kind; docs/07 § 56).
 */
export const STANDARD = "";

/** Per selection type: its own limit and how many are confirmed in it. */
export type SelectionLoad = Record<
	string,
	{ capacity: number | null; confirmed: number }
>;

export type Capacity = {
	capacity: number | null;
	confirmed: number;
	waitlistEnabled: boolean;
	/**
	 * Anyone already waiting for a spot this group wants? Newcomers don't
	 * jump the line.
	 */
	waiting: boolean;
	selections?: SelectionLoad;
};

export type Placement = "confirmed" | "waitlisted" | "full";

/** How many people a group needs of each selection type. */
export type Need = Record<string, number>;

function fitsSelections(
	selections: SelectionLoad | undefined,
	need: Need | undefined,
	left?: Map<string, number>,
): boolean {
	if (!need) return true;
	return Object.entries(need).every(([k, n]) => {
		if (left) return (left.get(k) ?? Number.POSITIVE_INFINITY) >= n;
		const s = selections?.[k];
		return !s || s.capacity === null || s.confirmed + n <= s.capacity;
	});
}

function limitedFor(c: Capacity, need?: Need): boolean {
	if (c.capacity !== null) return true;
	if (!need || !c.selections) return false;
	return Object.keys(need).some(
		(k) => (c.selections?.[k]?.capacity ?? null) !== null,
	);
}

/**
 * Where a new group of `size` people lands. Both the registration's limit
 * and each picked selection type's limit must have room.
 */
export function placeGroup(c: Capacity, size: number, need?: Need): Placement {
	if (!limitedFor(c, need)) return "confirmed";
	const fits =
		(c.capacity === null || c.confirmed + size <= c.capacity) &&
		fitsSelections(c.selections, need);
	if (fits && !c.waiting) return "confirmed";
	return c.waitlistEnabled ? "waitlisted" : "full";
}

export function spotsLeft(capacity: number | null, confirmed: number) {
	return capacity === null ? null : Math.max(0, capacity - confirmed);
}

/** Spots left for one selection type, counting the registration's limit too. */
export function selectionSpotsLeft(
	overall: { capacity: number | null; confirmed: number },
	sel: { capacity: number | null; confirmed: number },
): number | null {
	const a = spotsLeft(overall.capacity, overall.confirmed);
	const b = spotsLeft(sel.capacity, sel.confirmed);
	if (a === null) return b;
	if (b === null) return a;
	return Math.min(a, b);
}

export type WaitingGroup = {
	groupId: string;
	size: number;
	queuedAt: Date;
	need?: Need;
};

function inLine(waiting: WaitingGroup[]): WaitingGroup[] {
	return [...waiting].sort(
		(a, b) =>
			a.queuedAt.getTime() - b.queuedAt.getTime() ||
			a.groupId.localeCompare(b.groupId),
	);
}

/**
 * Groups to move off the waitlist, in line order: each next group that fits
 * the open spots (a big family waits while smaller ones behind fit). With
 * selection types, the group's own types need room too.
 */
export function promotable(
	capacity: number | null,
	confirmed: number,
	waiting: WaitingGroup[],
	selections?: SelectionLoad,
): string[] {
	const line = inLine(waiting);
	let free =
		capacity === null ? Number.POSITIVE_INFINITY : capacity - confirmed;
	const left = new Map(
		Object.entries(selections ?? {}).map(([k, s]) => [
			k,
			s.capacity === null ? Number.POSITIVE_INFINITY : s.capacity - s.confirmed,
		]),
	);
	const out: string[] = [];
	for (const g of line) {
		if (g.size > free) continue;
		if (!fitsSelections(undefined, g.need, left)) continue;
		out.push(g.groupId);
		free -= g.size;
		for (const [k, n] of Object.entries(g.need ?? {})) {
			if (left.has(k)) left.set(k, (left.get(k) ?? 0) - n);
		}
	}
	return out;
}

/** 1-based place in line for each waiting group. */
export function waitlistPositions(
	waiting: WaitingGroup[],
): Map<string, number> {
	return new Map(inLine(waiting).map((g, i) => [g.groupId, i + 1]));
}

// ─── Questions ─────────────────────────────────────────────────────────────

export type QuestionKindName =
	| "text"
	| "long_text"
	| "choice"
	| "checkboxes"
	| "yesno"
	| "number"
	| "date"
	| "phone"
	| "email"
	| "address";

/** The kinds a leader can pick, in the builder's order (docs/07 § 114). */
export const QUESTION_KINDS: { kind: QuestionKindName; label: string }[] = [
	{ kind: "text", label: "Short answer" },
	{ kind: "long_text", label: "Long answer" },
	{ kind: "choice", label: "Pick one" },
	{ kind: "checkboxes", label: "Pick several" },
	{ kind: "yesno", label: "Yes / no" },
	{ kind: "number", label: "Number" },
	{ kind: "date", label: "Date" },
	{ kind: "phone", label: "Phone" },
	{ kind: "email", label: "Email" },
	{ kind: "address", label: "Mailing address" },
];

export function kindLabel(kind: string): string {
	return QUESTION_KINDS.find((k) => k.kind === kind)?.label ?? "Short answer";
}

/** Kinds that need a list of choices. */
export function hasOptions(kind: string): boolean {
	return kind === "choice" || kind === "checkboxes";
}

export type Question = {
	id: string;
	label: string;
	kind: QuestionKindName;
	options: string[];
	required: boolean;
};

export type AnswerError = {
	personId: string;
	questionId: string;
	message: string;
};

/** Several picks are stored one per line. */
export const MULTI_SEP = "\n";

/** Why one answer isn't right for its kind, or null when it's fine. */
export function answerProblem(q: Question, v: string): string | null {
	switch (q.kind) {
		case "yesno":
			return v === "yes" || v === "no" ? null : "Pick yes or no.";
		case "choice":
			return q.options.includes(v) ? null : "Pick one of the choices.";
		case "checkboxes":
			return v.split(MULTI_SEP).every((x) => q.options.includes(x))
				? null
				: "Pick from the choices.";
		case "number":
			return /^-?\d+(\.\d+)?$/.test(v) ? null : "Type a number.";
		case "date": {
			const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
			if (!m) return "Pick a date.";
			const d = new Date(`${v}T12:00:00Z`);
			return Number.isNaN(d.getTime()) || d.getUTCMonth() + 1 !== Number(m[2])
				? "Pick a date."
				: null;
		}
		case "phone": {
			const digits = v.replace(/\D/g, "").length;
			return digits >= 7 && digits <= 15 ? null : "Type a phone number.";
		}
		case "email":
			return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
				? null
				: "Type an email address.";
		default:
			return null;
	}
}

function maxLength(kind: QuestionKindName): number {
	return kind === "long_text" ? 4000 : kind === "address" ? 500 : 1000;
}

/** Tidy one raw answer: trim, drop blank picks, one line unless long. */
function tidy(kind: QuestionKindName, raw: string): string {
	if (kind === "checkboxes") {
		return [
			...new Set(
				raw
					.split(MULTI_SEP)
					.map((x) => x.trim())
					.filter(Boolean),
			),
		].join(MULTI_SEP);
	}
	const t = raw.trim();
	if (kind === "long_text" || kind === "address") {
		return t.replace(/\r\n?/g, "\n");
	}
	return t.replace(/\s+/g, " ");
}

/**
 * Clean the answers for each person; returns errors for missing required
 * answers or answers that don't fit the question (a choice not on the list,
 * a date that isn't one…). Blank optional answers drop.
 */
export function checkAnswers(
	questions: Question[],
	personIds: string[],
	raw: Record<string, Record<string, string | undefined>>,
): { values: Record<string, Record<string, string>>; errors: AnswerError[] } {
	const values: Record<string, Record<string, string>> = {};
	const errors: AnswerError[] = [];
	for (const personId of personIds) {
		values[personId] = {};
		for (const q of questions) {
			const v = tidy(q.kind, raw[personId]?.[q.id] ?? "").slice(
				0,
				maxLength(q.kind),
			);
			if (!v) {
				if (q.required) {
					errors.push({
						personId,
						questionId: q.id,
						message: `Please answer "${q.label}".`,
					});
				}
				continue;
			}
			const problem = answerProblem(q, v);
			if (problem) {
				errors.push({ personId, questionId: q.id, message: problem });
				continue;
			}
			values[personId][q.id] = v;
		}
	}
	return { values, errors };
}

/** An answer as people read it: "Yes", "Small, Large", "Mar 3, 2027". */
export function answerText(kind: string, value: string): string {
	if (kind === "yesno")
		return value === "yes" ? "Yes" : value === "no" ? "No" : value;
	if (kind === "checkboxes") return value.split(MULTI_SEP).join(", ");
	if (kind === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
		return new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", {
			timeZone: "UTC",
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	}
	if (kind === "address") return value.split("\n").join(", ");
	return value;
}

/** "$25" / "$12.50" / "Free". */
export function formatCost(cents: number | null): string {
	if (!cents) return "Free";
	return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

/** "12.50" / "$25" typed by a person → cents (null for blank / free). */
export function parseCost(text: string): number | null | "invalid" {
	const t = text.trim().replace(/^\$/, "").replace(/,/g, "");
	if (!t) return null;
	if (!/^\d+(\.\d{1,2})?$/.test(t)) return "invalid";
	const cents = Math.round(Number(t) * 100);
	return cents === 0 ? null : cents;
}

// ─── Selection types (docs/07 § 56) ────────────────────────────────────────

export type SelectionChoice = {
	id: string;
	name: string;
	priceCents: number | null;
	leadersOnly: boolean;
};

/**
 * Which selection type each person takes. Without selection types everyone
 * is "Standard" (null). Members must pick one that's open to them; a leader
 * who doesn't pick gets the first one.
 */
export function resolveSelections(
	types: SelectionChoice[],
	personIds: string[],
	picks: Record<string, string | undefined>,
	opts: { byLeader: boolean },
):
	| { ok: true; byPerson: Record<string, string | null> }
	| { ok: false; error: string } {
	const byPerson: Record<string, string | null> = {};
	if (!types.length) {
		for (const id of personIds) byPerson[id] = null;
		return { ok: true, byPerson };
	}
	const allowed = types.filter((t) => opts.byLeader || !t.leadersOnly);
	for (const id of personIds) {
		const pick = picks[id];
		if (!pick) {
			if (opts.byLeader && allowed.length) {
				byPerson[id] = allowed[0].id;
				continue;
			}
			return { ok: false, error: "Pick a selection for everyone." };
		}
		if (!allowed.some((t) => t.id === pick)) {
			return { ok: false, error: "That selection isn't available." };
		}
		byPerson[id] = pick;
	}
	return { ok: true, byPerson };
}

/** Each picked type's price, or the registration's own price without types. */
export function priceFor(
	types: SelectionChoice[],
	selectionId: string | null,
	fallbackCents: number | null,
): number | null {
	if (selectionId === null) return fallbackCents;
	return types.find((t) => t.id === selectionId)?.priceCents ?? null;
}

/** People needed per selection type ("" = Standard). */
export function needOf(selectionIds: (string | null)[]): Need {
	const need: Need = {};
	for (const id of selectionIds) {
		const k = id ?? STANDARD;
		need[k] = (need[k] ?? 0) + 1;
	}
	return need;
}

export function totalCents(prices: (number | null)[]): number {
	return prices.reduce<number>((a, b) => a + (b ?? 0), 0);
}

/** "#1042". */
export function submissionLabel(n: number | null | undefined): string {
	return n ? `#${n}` : "—";
}
