// The always-there quick show (docs/07 § 129): an on-the-fly presentation
// with no service plan behind it. Its "plan id" is this fixed word, which
// can never clash with a real plan id (those are cuid/seed ids).
export const QUICK_SHOW_ID = "quick";
export const QUICK_TITLE_DEFAULT = "Quick show";

export function isQuickShow(planId: string): boolean {
	return planId === QUICK_SHOW_ID;
}

/** The next few services, or all of them when "Show all" is on. */
export const COMING_UP_SHOWN = 4;
export function comingUp<T>(
	rows: T[],
	all: boolean,
): {
	shown: T[];
	hidden: number;
} {
	if (all) return { shown: rows, hidden: 0 };
	return {
		shown: rows.slice(0, COMING_UP_SHOWN),
		hidden: Math.max(0, rows.length - COMING_UP_SHOWN),
	};
}
