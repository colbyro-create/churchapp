// Small display helpers for the serve team pages (docs/07 § 66). Pure.

const TZ = "America/Chicago";

/** "Apr 18, 2026 6:00 PM" in church time, or "—" when never. */
export function lastScheduledLabel(d: Date | null): string {
	if (!d) return "—";
	return new Intl.DateTimeFormat("en-US", {
		timeZone: TZ,
		month: "short",
		day: "numeric",
		year: "numeric",
		hour: "numeric",
		minute: "2-digit",
	})
		.format(d)
		.replace(/(\d{4}),/, "$1");
}

/** "Apr 18, 2026" in church time. */
export function createdLabel(d: Date): string {
	return new Intl.DateTimeFormat("en-US", {
		timeZone: TZ,
		month: "short",
		day: "numeric",
		year: "numeric",
	}).format(d);
}

/** Two letters for the round picture when there's no photo. */
export function personInitials(first: string, last: string): string {
	return `${first.trim()[0] ?? ""}${last.trim()[0] ?? ""}`.toUpperCase() || "?";
}

export type TeamSort = "first" | "last";

/** Sort people by first or last name (ties by the other). */
export function sortPeople<T extends { firstName: string; lastName: string }>(
	rows: T[],
	by: TeamSort,
): T[] {
	const key = (r: T) =>
		by === "last" ? [r.lastName, r.firstName] : [r.firstName, r.lastName];
	return [...rows].sort((a, b) => {
		const [a1, a2] = key(a);
		const [b1, b2] = key(b);
		return a1.localeCompare(b1) || a2.localeCompare(b2);
	});
}

/** Which part of the team page is open: everyone, leaders, or one position. */
export type TeamView =
	| { kind: "all" }
	| { kind: "leaders" }
	| { kind: "position"; id: string };

export function parseTeamView(
	raw: string | undefined,
	positionIds: string[],
): TeamView {
	if (raw === "leaders") return { kind: "leaders" };
	if (raw && positionIds.includes(raw)) return { kind: "position", id: raw };
	return { kind: "all" };
}
