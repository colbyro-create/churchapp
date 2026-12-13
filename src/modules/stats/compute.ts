// People stats from plain rows. Pure; unit-tested. The query layer decides
// which people the viewer may count (children only with people.read_minors).

import { ageOn } from "@/modules/dashboard/dates";

export type StatsPerson = {
	birthdate: Date | null;
	joinDate: Date | null;
	createdAt: Date;
	statusName: string | null;
	email: string | null;
	phone: string | null;
	addressLine1: string | null;
	householdId: string | null;
	canSignIn: boolean;
	/** For the People overview's age chart; missing = "not set". */
	gender?: "male" | "female" | "unspecified" | null;
};

export type GenderCounts = { female: number; male: number; unset: number };

export const AGE_BUCKETS = [
	{ key: "0-5", label: "0–5", min: 0, max: 5, child: true },
	{ key: "6-12", label: "6–12", min: 6, max: 12, child: true },
	{ key: "13-18", label: "13–18", min: 13, max: 18, child: true },
	{ key: "19-29", label: "19–29", min: 19, max: 29, child: false },
	{ key: "30-49", label: "30–49", min: 30, max: 49, child: false },
	{ key: "50-64", label: "50–64", min: 50, max: 64, child: false },
	{ key: "65+", label: "65+", min: 65, max: 200, child: false },
] as const;

export const MISSING_FIELDS = [
	"email",
	"phone",
	"address",
	"birthdate",
	"status",
	"household",
] as const;
export type MissingField = (typeof MISSING_FIELDS)[number];

export const MISSING_LABEL: Record<MissingField, string> = {
	email: "Email",
	phone: "Phone",
	address: "Address",
	birthdate: "Birthday",
	status: "Status",
	household: "Household",
};

export type Bar = { key: string; label: string; count: number };

export type PeopleStats = {
	total: number;
	households: number;
	canSignIn: number;
	newThisMonth: number;
	byStatus: Bar[];
	byAge: Bar[];
	/** Last 6 months, oldest first, by "first connected" (or created). */
	newByMonth: Bar[];
	missing: Record<MissingField, number>;
	/** Age groups (people with a birthday) split by gender. */
	ageByGender: ({ key: string; label: string } & GenderCounts)[];
	/** Everyone counted, by gender. */
	genderTotals: GenderCounts;
};

function genderKey(g: StatsPerson["gender"]): keyof GenderCounts {
	return g === "female" ? "female" : g === "male" ? "male" : "unset";
}

function isMissing(p: StatsPerson, f: MissingField): boolean {
	switch (f) {
		case "email":
			return !p.email;
		case "phone":
			return !p.phone;
		case "address":
			return !p.addressLine1;
		case "birthdate":
			return !p.birthdate;
		case "status":
			return !p.statusName;
		case "household":
			return !p.householdId;
	}
}

const MONTH = (d: Date) =>
	d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });

export function computePeopleStats(
	people: StatsPerson[],
	{
		today,
		statusOrder,
		includeChildren,
	}: { today: Date; statusOrder: string[]; includeChildren: boolean },
): PeopleStats {
	const byStatus = new Map<string, number>(statusOrder.map((s) => [s, 0]));
	let noStatus = 0;
	const ages = new Map<string, number>(AGE_BUCKETS.map((b) => [b.key, 0]));
	const agesByGender = new Map<string, GenderCounts>(
		AGE_BUCKETS.map((b) => [b.key, { female: 0, male: 0, unset: 0 }]),
	);
	const genderTotals: GenderCounts = { female: 0, male: 0, unset: 0 };
	let unknownAge = 0;
	const missing = Object.fromEntries(
		MISSING_FIELDS.map((f) => [f, 0]),
	) as Record<MissingField, number>;
	const households = new Set<string>();

	// Month buckets: this month and the 5 before, keyed "YYYY-MM".
	const months: { key: string; label: string; count: number }[] = [];
	for (let i = 5; i >= 0; i--) {
		const d = new Date(
			Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1),
		);
		months.push({
			key: d.toISOString().slice(0, 7),
			label: MONTH(d),
			count: 0,
		});
	}
	const monthIndex = new Map(months.map((m, i) => [m.key, i]));
	let canSignIn = 0;

	for (const p of people) {
		if (p.statusName)
			byStatus.set(p.statusName, (byStatus.get(p.statusName) ?? 0) + 1);
		else noStatus++;
		if (p.birthdate) {
			const age = ageOn(p.birthdate, today);
			const b = AGE_BUCKETS.find((x) => age >= x.min && age <= x.max);
			if (b) {
				ages.set(b.key, (ages.get(b.key) ?? 0) + 1);
				const g = agesByGender.get(b.key);
				if (g) g[genderKey(p.gender)]++;
			} else unknownAge++;
		} else unknownAge++;
		genderTotals[genderKey(p.gender)]++;
		for (const f of MISSING_FIELDS) if (isMissing(p, f)) missing[f]++;
		if (p.householdId) households.add(p.householdId);
		if (p.canSignIn) canSignIn++;
		const connected = (p.joinDate ?? p.createdAt).toISOString().slice(0, 7);
		const i = monthIndex.get(connected);
		if (i !== undefined) months[i].count++;
	}

	return {
		total: people.length,
		households: households.size,
		canSignIn,
		newThisMonth: months[months.length - 1].count,
		byStatus: [
			...[...byStatus].map(([name, count]) => ({
				key: name,
				label: name,
				count,
			})),
			...(noStatus > 0
				? [{ key: "none", label: "No status", count: noStatus }]
				: []),
		],
		byAge: [
			...AGE_BUCKETS.filter((b) => includeChildren || !b.child).map((b) => ({
				key: b.key,
				label: b.label,
				count: ages.get(b.key) ?? 0,
			})),
			{ key: "unknown", label: "No birthday", count: unknownAge },
		],
		newByMonth: months,
		missing,
		ageByGender: AGE_BUCKETS.filter((b) => includeChildren || !b.child).map(
			(b) => ({
				key: b.key,
				label: b.label,
				...(agesByGender.get(b.key) ?? { female: 0, male: 0, unset: 0 }),
			}),
		),
		genderTotals,
	};
}

/** Prisma-free description of the "missing" filter, for the People list. */
export function isMissingField(v: string | undefined): v is MissingField {
	return (MISSING_FIELDS as readonly string[]).includes(v ?? "");
}
