// "Fill open spots" (docs/07 § 60): picks people for every open spot across
// several services at once. Pure — no I/O. Only adults on the position's
// roster; never someone blocked out, already serving that church day, who
// said no to that spot, or past their "up to N a month". Spreads the load:
// whoever has the fewest spots in the window goes first, then by name.

import { blockedOn, type DayRange } from "./rules";

export type FillPlan = {
	id: string;
	/** Church day "YYYY-MM-DD". */
	dayKey: string;
	positions: {
		id: string;
		open: number;
		/** Everyone with a row at this spot (any status). */
		personIds: ReadonlyArray<string>;
	}[];
};

export type FillPerson = {
	id: string;
	name: string;
	isMinor: boolean;
	maxPerMonth: number | null;
	blockouts: ReadonlyArray<DayRange>;
};

export type FillInput = {
	/** In date order. */
	plans: ReadonlyArray<FillPlan>;
	/** Position id → roster person ids. */
	roster: ReadonlyMap<string, ReadonlyArray<string>>;
	people: ReadonlyMap<string, FillPerson>;
	/** Church days each person already serves (not declined). */
	busyDays: ReadonlyMap<string, ReadonlySet<string>>;
	/** "personId|YYYY-MM" → spots that month already (not declined). */
	monthCounts: ReadonlyMap<string, number>;
	/** Spots already held in the window, for spreading the load. */
	load: ReadonlyMap<string, number>;
};

export type FillPick = { planId: string; positionId: string; personId: string };

export const monthOf = (dayKey: string) => dayKey.slice(0, 7);

type State = {
	busy: Map<string, Set<string>>;
	months: Map<string, number>;
	load: Map<string, number>;
	/** "planId|positionId" → people with a row there. */
	here: Map<string, Set<string>>;
	/** "planId|positionId" → spots still open. */
	open: Map<string, number>;
};

function startState(input: FillInput): State {
	const busy = new Map<string, Set<string>>();
	for (const [k, v] of input.busyDays) busy.set(k, new Set(v));
	const here = new Map<string, Set<string>>();
	const open = new Map<string, number>();
	for (const plan of input.plans) {
		for (const pos of plan.positions) {
			here.set(`${plan.id}|${pos.id}`, new Set(pos.personIds));
			open.set(`${plan.id}|${pos.id}`, pos.open);
		}
	}
	return {
		busy,
		months: new Map(input.monthCounts),
		load: new Map(input.load),
		here,
		open,
	};
}

function canTake(
	input: FillInput,
	st: State,
	plan: FillPlan,
	positionId: string,
	personId: string,
): boolean {
	const spot = `${plan.id}|${positionId}`;
	if ((st.open.get(spot) ?? 0) <= 0) return false;
	if (!(input.roster.get(positionId) ?? []).includes(personId)) return false;
	const p = input.people.get(personId);
	if (!p || p.isMinor || st.here.get(spot)?.has(personId)) return false;
	if (blockedOn(p.blockouts, plan.dayKey)) return false;
	if (st.busy.get(personId)?.has(plan.dayKey)) return false;
	const used = st.months.get(`${personId}|${monthOf(plan.dayKey)}`) ?? 0;
	return p.maxPerMonth == null || used < p.maxPerMonth;
}

function take(st: State, plan: FillPlan, positionId: string, personId: string) {
	const spot = `${plan.id}|${positionId}`;
	st.open.set(spot, (st.open.get(spot) ?? 0) - 1);
	st.here.get(spot)?.add(personId);
	const days = st.busy.get(personId) ?? new Set<string>();
	days.add(plan.dayKey);
	st.busy.set(personId, days);
	const mk = `${personId}|${monthOf(plan.dayKey)}`;
	st.months.set(mk, (st.months.get(mk) ?? 0) + 1);
	st.load.set(personId, (st.load.get(personId) ?? 0) + 1);
}

/** Suggested people for every open spot, in date order. */
export function planFill(input: FillInput): FillPick[] {
	const st = startState(input);
	const picks: FillPick[] = [];
	for (const plan of input.plans) {
		for (const pos of plan.positions) {
			for (let n = 0; n < pos.open; n++) {
				const best = (input.roster.get(pos.id) ?? [])
					.filter((id) => canTake(input, st, plan, pos.id, id))
					.map((id) => input.people.get(id) as FillPerson)
					.sort(
						(a, b) =>
							(st.load.get(a.id) ?? 0) - (st.load.get(b.id) ?? 0) ||
							a.name.localeCompare(b.name) ||
							a.id.localeCompare(b.id),
					)[0];
				if (!best) break;
				take(st, plan, pos.id, best.id);
				picks.push({ planId: plan.id, positionId: pos.id, personId: best.id });
			}
		}
	}
	return picks;
}

/**
 * Re-checks picks against fresh facts (the leader may untick some, and
 * things change between preview and save). Keeps the ones still allowed.
 */
export function checkPicks(
	input: FillInput,
	picks: ReadonlyArray<FillPick>,
): FillPick[] {
	const st = startState(input);
	const plans = new Map(input.plans.map((p) => [p.id, p]));
	const ok: FillPick[] = [];
	for (const pick of picks) {
		const plan = plans.get(pick.planId);
		if (!plan) continue;
		if (!canTake(input, st, plan, pick.positionId, pick.personId)) continue;
		take(st, plan, pick.positionId, pick.personId);
		ok.push(pick);
	}
	return ok;
}

/** "Up to 2 times a month" / "As often as needed". */
export function frequencyLabel(max: number | null): string {
	if (max == null) return "As often as needed";
	return max === 1 ? "Once a month" : `Up to ${max} times a month`;
}

export const FREQUENCY_CHOICES: ReadonlyArray<number | null> = [
	null,
	1,
	2,
	3,
	4,
];
