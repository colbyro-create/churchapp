// The matrix's address bar (docs/07 § 60): ?type=&month=YYYY-MM&plan=…
// Pure helpers shared by the matrix and "Fill open spots" pages.

export type RawMatrixParams = {
	type?: string;
	month?: string;
	plan?: string | string[];
};

export type MatrixParamsParsed = {
	typeId: string | null;
	month: string;
	planIds: string[];
};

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
	return {
		typeId: sp.type && ID.test(sp.type) ? sp.type : null,
		month,
		planIds: [...new Set(plans)],
	};
}

/** "type=…&month=…&plan=…" (no leading "?"). */
export function matrixQuery(p: Partial<MatrixParamsParsed>): string {
	const q = new URLSearchParams();
	if (p.typeId) q.set("type", p.typeId);
	if (p.month) q.set("month", p.month);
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
