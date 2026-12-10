// Pure group rules (docs/07 § 37): no I/O, unit-tested.

import type { JoinMode } from "./schema";

/** What tapping Join does for a group with this join mode. */
export function joinOutcome(mode: JoinMode): "active" | "pending" | "refused" {
	if (mode === "open") return "active";
	if (mode === "request") return "pending";
	return "refused";
}

export type RosterPerson = {
	personId: string;
	isChild: boolean;
	householdId: string | null;
};

/**
 * Children (18 and under) in a roster are shown only to people who may see
 * children (admins, staff) and to their own family. Everyone else sees how
 * many are hidden, never who.
 */
export function visibleRoster<T extends RosterPerson>(
	rows: T[],
	viewer: { seesMinors: boolean; familyPersonIds: ReadonlySet<string> },
): { shown: T[]; hiddenChildren: number } {
	const shown: T[] = [];
	let hiddenChildren = 0;
	for (const r of rows) {
		if (
			!r.isChild ||
			viewer.seesMinors ||
			viewer.familyPersonIds.has(r.personId)
		) {
			shown.push(r);
		} else {
			hiddenChildren += 1;
		}
	}
	return { shown, hiddenChildren };
}
