// Sunday run sheet (docs/07 § 101): pure helpers, unit-tested.

export type RunStatus = "confirmed" | "unconfirmed" | "declined";

/**
 * Which order-of-service item is on now: its index, -1 before the service
 * starts, or `items.length` once the last item has ended. Headers take no
 * time and are never "on".
 */
export function currentItemIndex(
	items: ReadonlyArray<{ itemType: string; durationSeconds: number | null }>,
	starts: ReadonlyArray<Date>,
	now: Date,
): number {
	const t = now.getTime();
	const first = starts.find((_, i) => items[i]?.itemType !== "header");
	if (!first || t < first.getTime()) return -1;
	let last = -1;
	for (let i = 0; i < items.length; i++) {
		const it = items[i];
		const at = starts[i];
		if (!it || !at || it.itemType === "header") continue;
		const end = at.getTime() + (it.durationSeconds ?? 0) * 1000;
		if (t >= at.getTime() && t < end) return i;
		if (t >= at.getTime()) last = i;
	}
	// Between items with no length, the last one started is on.
	const lastItem = items[last];
	const lastStart = starts[last];
	if (lastItem && lastStart) {
		const end = lastStart.getTime() + (lastItem.durationSeconds ?? 0) * 1000;
		if (t >= end && last === lastIndexWithTime(items)) return items.length;
	}
	return last;
}

function lastIndexWithTime(items: ReadonlyArray<{ itemType: string }>): number {
	for (let i = items.length - 1; i >= 0; i--) {
		if (items[i]?.itemType !== "header") return i;
	}
	return -1;
}

export type RunTeam<P> = {
	name: string;
	people: P[];
	confirmed: number;
	waiting: number;
	declined: number;
};

/**
 * Group people by team (alphabetical), each team listing who said no first,
 * then who hasn't answered, then who's confirmed: the ones to chase on top.
 */
export function groupByTeam<
	P extends { team: string; status: RunStatus; name: string },
>(people: ReadonlyArray<P>): RunTeam<P>[] {
	const order: Record<RunStatus, number> = {
		declined: 0,
		unconfirmed: 1,
		confirmed: 2,
	};
	const teams = new Map<string, P[]>();
	for (const p of people) {
		const list = teams.get(p.team) ?? [];
		list.push(p);
		teams.set(p.team, list);
	}
	return [...teams.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([name, list]) => ({
			name,
			people: [...list].sort(
				(a, b) =>
					order[a.status] - order[b.status] || a.name.localeCompare(b.name),
			),
			confirmed: list.filter((p) => p.status === "confirmed").length,
			waiting: list.filter((p) => p.status === "unconfirmed").length,
			declined: list.filter((p) => p.status === "declined").length,
		}));
}

/** "in 2 hr 5 min", "in 12 min", "now", "started 20 min ago". */
export function untilText(startsAt: Date, now: Date): string {
	const min = Math.round((startsAt.getTime() - now.getTime()) / 60000);
	if (min === 0) return "starting now";
	const abs = Math.abs(min);
	const h = Math.floor(abs / 60);
	const m = abs % 60;
	const span =
		h >= 24
			? `${Math.round(h / 24)} ${Math.round(h / 24) === 1 ? "day" : "days"}`
			: h
				? `${h} hr${m ? ` ${m} min` : ""}`
				: `${m} min`;
	return min > 0 ? `in ${span}` : `started ${span} ago`;
}
