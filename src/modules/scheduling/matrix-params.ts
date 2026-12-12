// The matrix's address bar (docs/07 § 60, § 62):
//   ?type=&prev=1&next=4        previous / next plans from today (default)
//   ?type=&month=YYYY-MM        a whole month
//   ?type=&plan=…&plan=…        exact plans
// Pure helpers shared by the matrix and "Fill open spots" pages.

export type RawMatrixParams = {
	type?: string;
	month?: string;
	plan?: string | string[];
	prev?: string;
	next?: string;
};

/** "Previous plans 1, next plans 4", like the plans home default. */
export type MatrixCount = { prev: number; next: number };

export type MatrixParamsParsed = {
	typeId: string | null;
	month: string;
	planIds: string[];
	/** Set when showing plans around today instead of a month. */
	count: MatrixCount | null;
};

export const DEFAULT_COUNT: MatrixCount = { prev: 1, next: 4 };
export const MAX_PREV = 8;
export const MAX_NEXT = 16;

function clampInt(raw: string | undefined, min: number, max: number) {
	if (raw === undefined || !/^\d{1,2}$/.test(raw)) return null;
	return Math.min(max, Math.max(min, Number(raw)));
}

const ID = /^[\w-]{1,64}$/;

export function parseMatrixParams(
	sp: RawMatrixParams,
	todayKey: string,
): MatrixParamsParsed {
	const month =
		sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month)
			? sp.month
			: todayKey.slice(0, 7);
	const plans = (Array.isArray(sp.plan) ? sp.plan : sp.plan ? [sp.plan] : [])
		.filter((p) => ID.test(p))
		.slice(0, 16);
	const planIds = [...new Set(plans)];
	const byCount = !sp.month && planIds.length === 0;
	return {
		typeId: sp.type && ID.test(sp.type) ? sp.type : null,
		month,
		planIds,
		count: byCount
			? {
					prev: clampInt(sp.prev, 0, MAX_PREV) ?? DEFAULT_COUNT.prev,
					next: clampInt(sp.next, 1, MAX_NEXT) ?? DEFAULT_COUNT.next,
				}
			: null,
	};
}

/** "type=…&month=…&plan=…" (no leading "?"). */
export function matrixQuery(p: Partial<MatrixParamsParsed>): string {
	const q = new URLSearchParams();
	if (p.typeId) q.set("type", p.typeId);
	if (p.count) {
		q.set("prev", String(p.count.prev));
		q.set("next", String(p.count.next));
	} else if (p.month) q.set("month", p.month);
	for (const id of p.planIds ?? []) q.append("plan", id);
	return q.toString();
}

/** "2026-12" → "2027-01" (or back with -1). */
export function shiftMonth(month: string, by: number): string {
	const [y, m] = month.split("-").map(Number) as [number, number];
	const d = new Date(Date.UTC(y, m - 1 + by, 1));
	return d.toISOString().slice(0, 7);
}

/** "December 2026" */
export function monthTitle(month: string): string {
	return new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-US", {
		timeZone: "UTC",
		month: "long",
		year: "numeric",
	});
}
