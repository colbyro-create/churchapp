// "Week 4" of a sermon series (docs/07 § 94): a plan's place among the
// series' plans, by date. Used by the matrix week cards and the plan page.
// Callers check their own read permission first (this only counts dates).
import { db } from "@/lib/db";

/** Pure: plan id → week number, given each series' plan dates. */
export function weekNumbers(
	rows: ReadonlyArray<{ id: string; seriesId: string; startsAt: Date }>,
): Map<string, number> {
	const bySeries = new Map<string, { id: string; at: number }[]>();
	for (const r of rows) {
		const list = bySeries.get(r.seriesId) ?? [];
		list.push({ id: r.id, at: r.startsAt.getTime() });
		bySeries.set(r.seriesId, list);
	}
	const out = new Map<string, number>();
	for (const list of bySeries.values()) {
		list.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
		list.forEach((p, i) => {
			out.set(p.id, i + 1);
		});
	}
	return out;
}

/** Week numbers (and how many weeks each series has) for these series. */
export async function seriesWeeks(seriesIds: ReadonlyArray<string | null>) {
	const ids = [...new Set(seriesIds.filter((x): x is string => !!x))];
	if (ids.length === 0)
		return {
			week: new Map<string, number>(),
			total: new Map<string, number>(),
		};
	const rows = await db.servicePlan.findMany({
		where: {
			deletedAt: null,
			seriesId: { in: ids },
			event: { deletedAt: null },
		},
		select: { id: true, seriesId: true, event: { select: { startsAt: true } } },
	});
	const list = rows.map((r) => ({
		id: r.id,
		seriesId: r.seriesId as string,
		startsAt: r.event.startsAt,
	}));
	const total = new Map<string, number>();
	for (const r of list) total.set(r.seriesId, (total.get(r.seriesId) ?? 0) + 1);
	return { week: weekNumbers(list), total };
}
