// Registration rules (docs/07 § 31). Pure; unit-tested.
// Capacity counts people. A group (a family signed up together, or one
// person) is confirmed or waitlisted as a whole — families aren't split.

export type SignupWindow = {
	isClosed: boolean;
	opensAt: Date | null;
	closesAt: Date | null;
	/** The event: sign-ups close when it starts unless closesAt says otherwise. */
	eventStartsAt: Date;
	/** Only approved, live events take sign-ups. */
	eventApproved: boolean;
};

export type WindowState =
	| { open: true }
	| { open: false; reason: "closed" | "not_yet" | "ended" | "pending" };

export function signupWindow(w: SignupWindow, now: Date): WindowState {
	if (!w.eventApproved) return { open: false, reason: "pending" };
	if (w.isClosed) return { open: false, reason: "closed" };
	if (w.opensAt && now < w.opensAt) return { open: false, reason: "not_yet" };
	const closes = w.closesAt ?? w.eventStartsAt;
	if (now >= closes) return { open: false, reason: "ended" };
	return { open: true };
}

export const WINDOW_MESSAGES: Record<
	Exclude<WindowState, { open: true }>["reason"],
	string
> = {
	pending: "Sign-ups open once this event is approved.",
	closed: "Sign-ups are closed.",
	not_yet: "Sign-ups haven't opened yet.",
	ended: "Sign-ups have ended.",
};

export type Capacity = {
	capacity: number | null;
	confirmed: number;
	waitlistEnabled: boolean;
	/** Anyone already waiting? Newcomers don't jump the line. */
	waiting: boolean;
};

export type Placement = "confirmed" | "waitlisted" | "full";

/** Where a new group of `size` people lands. */
export function placeGroup(c: Capacity, size: number): Placement {
	if (c.capacity === null) return "confirmed";
	const fits = c.confirmed + size <= c.capacity;
	if (fits && !c.waiting) return "confirmed";
	return c.waitlistEnabled ? "waitlisted" : "full";
}

export function spotsLeft(capacity: number | null, confirmed: number) {
	return capacity === null ? null : Math.max(0, capacity - confirmed);
}

export type WaitingGroup = { groupId: string; size: number; queuedAt: Date };

function inLine(waiting: WaitingGroup[]): WaitingGroup[] {
	return [...waiting].sort(
		(a, b) =>
			a.queuedAt.getTime() - b.queuedAt.getTime() ||
			a.groupId.localeCompare(b.groupId),
	);
}

/**
 * Groups to move off the waitlist, in line order: each next group that fits
 * the open spots (a big family waits while smaller ones behind fit).
 */
export function promotable(
	capacity: number | null,
	confirmed: number,
	waiting: WaitingGroup[],
): string[] {
	const line = inLine(waiting);
	if (capacity === null) return line.map((g) => g.groupId);
	let free = capacity - confirmed;
	const out: string[] = [];
	for (const g of line) {
		if (free <= 0) break;
		if (g.size <= free) {
			out.push(g.groupId);
			free -= g.size;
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

export type Question = {
	id: string;
	label: string;
	kind: "text" | "choice" | "yesno";
	options: string[];
	required: boolean;
};

export type AnswerError = {
	personId: string;
	questionId: string;
	message: string;
};

/**
 * Clean the answers for each person; returns errors for missing required
 * answers or choices that aren't on the list. Blank optional answers drop.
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
			const v = (raw[personId]?.[q.id] ?? "").trim().slice(0, 1000);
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
			if (q.kind === "yesno" && v !== "yes" && v !== "no") {
				errors.push({ personId, questionId: q.id, message: "Pick yes or no." });
				continue;
			}
			if (q.kind === "choice" && !q.options.includes(v)) {
				errors.push({
					personId,
					questionId: q.id,
					message: "Pick one of the choices.",
				});
				continue;
			}
			values[personId][q.id] = v;
		}
	}
	return { values, errors };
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
