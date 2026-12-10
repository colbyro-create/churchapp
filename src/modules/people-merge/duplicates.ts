// Finding likely duplicate records (docs/07 § 46). Pure — no I/O.
//
// A pair is suggested when the names match and something else matches too,
// or when the name matches on its own (shown as weaker). Shared emails and
// phones alone are not enough: couples and families often share them.

export type DupPerson = {
	id: string;
	firstName: string;
	nickname: string | null;
	lastName: string;
	email: string | null;
	phone: string | null;
	/** "YYYY-MM-DD" or null. */
	birthdate: string | null;
};

export type DupReason = "name" | "email" | "phone" | "birthdate" | "first-name";

export type DupPair = {
	aId: string;
	bId: string;
	reasons: DupReason[];
	/** Higher = more likely the same person. */
	score: number;
};

export function normName(s: string | null | undefined): string {
	return (s ?? "")
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z]/g, "");
}

export function normEmail(s: string | null | undefined): string {
	return (s ?? "").trim().toLowerCase();
}

/** Last 10 digits, so "+1 (979) 555-0100" and "979.555.0100" match. */
export function normPhone(s: string | null | undefined): string {
	const d = (s ?? "").replace(/\D/g, "");
	return d.length >= 7 ? d.slice(-10) : "";
}

function firstNames(p: DupPerson): string[] {
	return [normName(p.firstName), normName(p.nickname)].filter(Boolean);
}

/** Same key either way round, so a pair is only listed once. */
export function pairKey(a: string, b: string): string {
	return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function compare(a: DupPerson, b: DupPerson): DupPair | null {
	const lastSame =
		!!normName(a.lastName) && normName(a.lastName) === normName(b.lastName);
	const fa = firstNames(a);
	const fb = firstNames(b);
	const firstSame = fa.some((n) => fb.includes(n));
	const emailSame =
		!!normEmail(a.email) && normEmail(a.email) === normEmail(b.email);
	const phoneSame =
		!!normPhone(a.phone) && normPhone(a.phone) === normPhone(b.phone);
	const bdaySame = !!a.birthdate && a.birthdate === b.birthdate;
	const bdayDiffers =
		!!a.birthdate && !!b.birthdate && a.birthdate !== b.birthdate;
	// Different birthdays: two people (a parent and child named alike).
	if (bdayDiffers) return null;

	const reasons: DupReason[] = [];
	let score = 0;
	if (firstSame && lastSame) {
		reasons.push("name");
		score += 50;
	} else if (firstSame && (emailSame || phoneSame)) {
		// Same first name and contact; last name changed (marriage) or typo.
		reasons.push("first-name");
		score += 30;
	} else {
		return null;
	}
	if (emailSame) {
		reasons.push("email");
		score += 25;
	}
	if (phoneSame) {
		reasons.push("phone");
		score += 20;
	}
	if (bdaySame) {
		reasons.push("birthdate");
		score += 30;
	}
	const [aId, bId] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
	return { aId, bId, reasons, score };
}

/**
 * All suggested pairs, most likely first. Only people sharing a first or
 * last name are compared, so this stays quick for a few thousand records.
 */
export function findDuplicatePairs(
	people: ReadonlyArray<DupPerson>,
	dismissed: ReadonlySet<string> = new Set(),
): DupPair[] {
	const buckets = new Map<string, DupPerson[]>();
	const put = (k: string, p: DupPerson) => {
		if (!k) return;
		const list = buckets.get(k);
		if (list) list.push(p);
		else buckets.set(k, [p]);
	};
	for (const p of people) {
		put(`l:${normName(p.lastName)}`, p);
		for (const f of firstNames(p)) put(`f:${f}`, p);
	}
	const seen = new Map<string, DupPair>();
	for (const list of buckets.values()) {
		if (list.length < 2 || list.length > 400) continue;
		for (let i = 0; i < list.length; i++) {
			for (let j = i + 1; j < list.length; j++) {
				const key = pairKey(list[i].id, list[j].id);
				if (seen.has(key) || dismissed.has(key)) continue;
				const pair = compare(list[i], list[j]);
				if (pair) seen.set(key, pair);
			}
		}
	}
	return [...seen.values()].sort(
		(x, y) => y.score - x.score || x.aId.localeCompare(y.aId),
	);
}

export const REASON_LABEL: Record<DupReason, string> = {
	name: "Same name",
	"first-name": "Same first name",
	email: "Same email",
	phone: "Same phone",
	birthdate: "Same birthday",
};
