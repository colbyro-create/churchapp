// Saved-list rules → a People query (docs/07 § 23). Pure; unit-tested.
//
// Rules are ANDed together. Every rule is optional; an empty rule set means
// "everyone you can see". The caller always adds its own visibility rules
// (not deleted; children hidden unless people.read_minors) on top.

import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { minorBirthdateCutoff } from "@/lib/date/minors";

const ids = z.array(z.string().min(1)).max(50).default([]);

export const AGE_GROUPS = ["any", "adults", "children"] as const;
export const YES_NO = ["any", "yes", "no"] as const;
export const JOINED_WITHIN = [30, 90, 180, 365] as const;

export const listRulesSchema = z.object({
	/** Has every one of these tags. */
	tagsAll: ids,
	/** Has none of these tags. */
	tagsNone: ids,
	/** Membership status is one of these (empty = any). */
	statusIds: ids,
	ageGroup: z.enum(AGE_GROUPS).default("any"),
	/** Birthday falls in this month (1–12). */
	birthdayMonth: z.number().int().min(1).max(12).nullable().default(null),
	/** "First connected" date within the last N days. */
	joinedWithinDays: z.number().int().min(1).max(3650).nullable().default(null),
	hasEmail: z.enum(YES_NO).default("any"),
	inHousehold: z.enum(YES_NO).default("any"),
});
export type ListRules = z.infer<typeof listRulesSchema>;

export const EMPTY_RULES: ListRules = listRulesSchema.parse({});

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Prisma conditions for every rule except birthdayMonth (Postgres needs
 * EXTRACT for that; queries.ts handles it with a raw id lookup).
 */
export function rulesToWhere(
	rules: ListRules,
	today: Date,
): Prisma.PersonWhereInput[] {
	const and: Prisma.PersonWhereInput[] = [];
	for (const tagId of rules.tagsAll) and.push({ tags: { some: { tagId } } });
	if (rules.tagsNone.length > 0) {
		and.push({ tags: { none: { tagId: { in: rules.tagsNone } } } });
	}
	if (rules.statusIds.length > 0) {
		and.push({ membershipStatusId: { in: rules.statusIds } });
	}
	const cutoff = minorBirthdateCutoff(today);
	if (rules.ageGroup === "adults") {
		and.push({ OR: [{ birthdate: null }, { birthdate: { lte: cutoff } }] });
	} else if (rules.ageGroup === "children") {
		and.push({ birthdate: { gt: cutoff } });
	}
	if (rules.joinedWithinDays !== null) {
		const since = new Date(
			Date.UTC(
				today.getUTCFullYear(),
				today.getUTCMonth(),
				today.getUTCDate(),
			) -
				rules.joinedWithinDays * DAY_MS,
		);
		and.push({ joinDate: { gte: since } });
	}
	if (rules.hasEmail === "yes") and.push({ email: { not: null } });
	if (rules.hasEmail === "no") and.push({ email: null });
	if (rules.inHousehold === "yes") and.push({ householdId: { not: null } });
	if (rules.inHousehold === "no") and.push({ householdId: null });
	return and;
}

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];
export function monthName(m: number): string {
	return MONTHS[m - 1] ?? "";
}

/** Plain-English summary, e.g. "Status: Visitor · Tagged New this month". */
export function describeRules(
	rules: ListRules,
	names: { tags: Map<string, string>; statuses: Map<string, string> },
): string[] {
	const tag = (id: string) => names.tags.get(id) ?? "(removed tag)";
	const out: string[] = [];
	if (rules.statusIds.length > 0) {
		out.push(
			`Status: ${rules.statusIds.map((id) => names.statuses.get(id) ?? "?").join(" or ")}`,
		);
	}
	if (rules.tagsAll.length > 0) {
		out.push(`Tagged ${rules.tagsAll.map(tag).join(" and ")}`);
	}
	if (rules.tagsNone.length > 0) {
		out.push(`Not tagged ${rules.tagsNone.map(tag).join(" or ")}`);
	}
	if (rules.ageGroup === "adults") out.push("Adults (19+)");
	if (rules.ageGroup === "children") out.push("Children (18 and under)");
	if (rules.birthdayMonth !== null) {
		out.push(`Birthday in ${monthName(rules.birthdayMonth)}`);
	}
	if (rules.joinedWithinDays !== null) {
		out.push(`First connected in the last ${rules.joinedWithinDays} days`);
	}
	if (rules.hasEmail === "yes") out.push("Has an email");
	if (rules.hasEmail === "no") out.push("No email");
	if (rules.inHousehold === "yes") out.push("In a household");
	if (rules.inHousehold === "no") out.push("Not in a household");
	return out.length > 0 ? out : ["Everyone"];
}
