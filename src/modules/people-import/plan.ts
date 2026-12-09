// Decide what the import does with each record, given a snapshot of what's
// already in the database. Pure — the preview and the real import use the
// same plan, so the preview is exactly what will happen.
//
// Matching (docs/07 step 5): Planning Center ID first; otherwise same email
// AND same name (first name or goes-by name, plus last name). Matches are
// updated: values from the file fill in or replace ours, blanks never erase.

import type { ImportRecord } from "./records";

export type ExistingPerson = {
	id: string;
	pcoId: string | null;
	email: string | null;
	firstName: string;
	nickname: string | null;
	lastName: string;
	householdId: string | null;
};
export type Snapshot = {
	people: ExistingPerson[];
	households: Array<{ id: string; pcoId: string | null }>;
	statuses: Array<{ id: string; name: string }>;
};

export type HouseholdRoleValue = "head" | "adult" | "child";

export type HouseholdPlan =
	| { kind: "none" }
	/** Person already in a household → leave them there. */
	| { kind: "keep" }
	| { kind: "existing"; householdId: string; role: HouseholdRoleValue }
	| { kind: "new"; key: string; name: string; role: HouseholdRoleValue };

export type RecordPlan =
	| { kind: "skip"; record: ImportRecord; reason: string }
	| {
			kind: "create" | "update";
			record: ImportRecord;
			personId: string | null;
			statusId: string | null;
			household: HouseholdPlan;
	  };

export type ImportSummary = {
	create: number;
	update: number;
	skip: number;
	newHouseholds: number;
	unknownMemberships: Record<string, number>;
};

const SYNONYMS: Record<string, string> = {
	guest: "visitor",
	"first time guest": "visitor",
	"first-time guest": "visitor",
	attender: "visitor",
	members: "member",
	volunteer: "serve team",
	"serve-team": "serve team",
};

export function matchStatus(
	raw: string | null,
	statuses: Snapshot["statuses"],
): string | null {
	if (!raw) return null;
	const v = raw.trim().toLowerCase();
	const wanted = SYNONYMS[v] ?? v;
	return statuses.find((s) => s.name.toLowerCase() === wanted)?.id ?? null;
}

/** 18 and under on `today` (born less than 19 years ago). */
function isMinor(birthdate: string | null, today: Date): boolean {
	if (!birthdate) return false;
	const cutoff = new Date(today);
	cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 19);
	return new Date(`${birthdate}T00:00:00Z`) > cutoff;
}

const lc = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

export function planImport(
	records: ImportRecord[],
	snapshot: Snapshot,
	{
		skipInactive = true,
		today = new Date(),
	}: { skipInactive?: boolean; today?: Date } = {},
): { plans: RecordPlan[]; summary: ImportSummary } {
	const byPco = new Map(
		snapshot.people.filter((p) => p.pcoId).map((p) => [p.pcoId, p]),
	);
	const householdByPco = new Map(
		snapshot.households.filter((h) => h.pcoId).map((h) => [h.pcoId, h.id]),
	);
	const seenPco = new Set<string>();
	const seenNameEmail = new Set<string>();
	const claimed = new Set<string>();
	const newHouseholdKeys = new Set<string>();
	const summary: ImportSummary = {
		create: 0,
		update: 0,
		skip: 0,
		newHouseholds: 0,
		unknownMemberships: {},
	};

	const plans = records.map((record): RecordPlan => {
		const skip = (reason: string): RecordPlan => {
			summary.skip++;
			return { kind: "skip", record, reason };
		};
		if (skipInactive && record.inactive)
			return skip("Inactive in Planning Center.");

		const nameEmail = record.email
			? `${lc(record.firstName)}|${lc(record.lastName)}|${record.email}`
			: null;
		if (record.pcoId) {
			if (seenPco.has(record.pcoId))
				return skip("Same Planning Center ID appears twice in the file.");
			seenPco.add(record.pcoId);
		} else if (nameEmail) {
			if (seenNameEmail.has(nameEmail))
				return skip("Same name and email appear twice in the file.");
			seenNameEmail.add(nameEmail);
		}

		let match = record.pcoId ? byPco.get(record.pcoId) : undefined;
		if (!match && record.email) {
			match = snapshot.people.find(
				(p) =>
					!claimed.has(p.id) &&
					(p.pcoId === null || p.pcoId === record.pcoId) &&
					lc(p.email) === record.email &&
					lc(p.lastName) === lc(record.lastName) &&
					(lc(p.firstName) === lc(record.firstName) ||
						lc(p.nickname) === lc(record.firstName) ||
						lc(p.firstName) === lc(record.nickname)),
			);
		}
		if (match) claimed.add(match.id);

		const statusId = matchStatus(record.membership, snapshot.statuses);
		if (record.membership && !statusId) {
			summary.unknownMemberships[record.membership] =
				(summary.unknownMemberships[record.membership] ?? 0) + 1;
		}

		const role: HouseholdRoleValue = record.householdPrimary
			? "head"
			: record.child || isMinor(record.birthdate, today)
				? "child"
				: "adult";
		let household: HouseholdPlan = { kind: "none" };
		if (match?.householdId) {
			household = { kind: "keep" };
		} else if (record.householdKey) {
			const existingId = householdByPco.get(record.householdKey);
			if (existingId) {
				household = { kind: "existing", householdId: existingId, role };
			} else {
				if (!newHouseholdKeys.has(record.householdKey)) {
					newHouseholdKeys.add(record.householdKey);
					summary.newHouseholds++;
				}
				household = {
					kind: "new",
					key: record.householdKey,
					name: record.householdName || `${record.lastName} Household`,
					role,
				};
			}
		}

		if (match) summary.update++;
		else summary.create++;
		return {
			kind: match ? "update" : "create",
			record,
			personId: match?.id ?? null,
			statusId,
			household,
		};
	});

	return { plans, summary };
}
