// Services Overview (docs/07 § 93): pure sums over the schedule matrix —
// how full each upcoming plan is and which spots are still open.

type Status = "unconfirmed" | "confirmed" | "declined";

export type CoverageCell = {
	needed: number;
	open: number;
	people: { status: Status; name: string; visible: boolean }[];
};

export type CoverageTeam = {
	name: string;
	positions: { id: string; name: string; cells: CoverageCell[] }[];
};

export type OpenSpot = {
	positionId: string;
	positionName: string;
	teamName: string;
	open: number;
	/** Grown-ups who said no to this spot (children are never named). */
	declined: string[];
};

export type PlanCoverage = {
	/** Spots the plan needs. */
	needed: number;
	/** Spots with someone on them who hasn't said no (waiting counts). */
	filled: number;
	confirmed: number;
	waiting: number;
	open: number;
	spots: OpenSpot[];
};

/** How full plan number `i` of the matrix is. */
export function planCoverage(
	teams: ReadonlyArray<CoverageTeam>,
	i: number,
): PlanCoverage {
	let needed = 0;
	let open = 0;
	let confirmed = 0;
	let waiting = 0;
	const spots: OpenSpot[] = [];
	for (const team of teams) {
		for (const pos of team.positions) {
			const cell = pos.cells[i];
			if (!cell) continue;
			needed += cell.needed;
			open += cell.open;
			confirmed += cell.people.filter((p) => p.status === "confirmed").length;
			waiting += cell.people.filter((p) => p.status === "unconfirmed").length;
			if (cell.open > 0)
				spots.push({
					positionId: pos.id,
					positionName: pos.name,
					teamName: team.name,
					open: cell.open,
					declined: cell.people
						.filter((p) => p.status === "declined" && p.visible)
						.map((p) => p.name),
				});
		}
	}
	return {
		needed,
		filled: Math.max(0, needed - open),
		confirmed,
		waiting,
		open,
		spots,
	};
}

/** "Mike declined", "Mike and Sam declined", "Open". */
export function spotNote(spot: OpenSpot): string {
	const d = spot.declined;
	if (d.length === 0) return spot.open > 1 ? `${spot.open} open` : "Open";
	const who =
		d.length === 1
			? d[0]
			: d.length === 2
				? `${d[0]} and ${d[1]}`
				: `${d[0]} and ${d.length - 1} others`;
	return `${who} declined`;
}

/** Whole percent filled, 100 when nothing is needed. */
export function percentFilled(c: { needed: number; filled: number }): number {
	if (c.needed <= 0) return 100;
	return Math.round((Math.min(c.filled, c.needed) / c.needed) * 100);
}

/** How full each team is at plan number `i` (team cards, docs/07 § 94). */
export function teamCoverage(
	teams: ReadonlyArray<CoverageTeam>,
	i: number,
): Map<string, { needed: number; filled: number }> {
	const out = new Map<string, { needed: number; filled: number }>();
	for (const team of teams) {
		let needed = 0;
		let open = 0;
		for (const pos of team.positions) {
			const cell = pos.cells[i];
			if (!cell) continue;
			needed += cell.needed;
			open += cell.open;
		}
		if (needed > 0) out.set(team.name, { needed, filled: needed - open });
	}
	return out;
}
