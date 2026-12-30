// Week cards for the members app Leaders tile (docs/07 § 88): one card per
// service with "5 of 7 filled", a fill bar and who's on each position.
// Pure — built from a LeadMatrix.

export type WeekMatrix = {
	plans: {
		id: string;
		title: string;
		when: string;
		short: string;
		day?: string;
	}[];
	positions: { id: string; name: string }[];
	cells: Record<
		string,
		{
			needed: number;
			open: number;
			people: {
				name: string;
				status: "unconfirmed" | "confirmed" | "declined";
			}[];
		}
	>;
};

export type WeekCard = {
	planId: string;
	title: string;
	when: string;
	short: string;
	day: string;
	/** Spots needed in all. */
	total: number;
	/** Spots with someone who hasn't said no. */
	filled: number;
	open: number;
	/** 0–100 for the bar. */
	percent: number;
	rows: {
		position: string;
		positionId: string;
		names: string[];
		open: number;
		needed: number;
	}[];
};

export function weekCards(m: WeekMatrix): WeekCard[] {
	return m.plans.map((p) => {
		let total = 0;
		let open = 0;
		const rows: WeekCard["rows"] = [];
		for (const pos of m.positions) {
			const c = m.cells[`${p.id}:${pos.id}`];
			if (!c) continue;
			total += c.needed;
			open += c.open;
			rows.push({
				position: pos.name,
				positionId: pos.id,
				needed: c.needed,
				names: c.people
					.filter((x) => x.status !== "declined")
					.map((x) => x.name),
				open: c.open,
			});
		}
		const filled = Math.max(0, total - open);
		return {
			planId: p.id,
			title: p.title,
			when: p.when,
			short: p.short,
			day: p.day ?? p.when,
			total,
			filled,
			open,
			percent: total ? Math.round((filled / total) * 100) : 100,
			rows,
		};
	});
}
