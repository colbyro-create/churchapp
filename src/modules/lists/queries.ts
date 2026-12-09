// Saved-list reads (docs/07 § 23). Lists are re-run every time they're
// opened, through the same visibility rules as the People list.

import "server-only";
import type { Prisma } from "@prisma/client";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { type PersonListRow, queryPeopleRows } from "@/modules/people/queries";
import {
	EMPTY_RULES,
	type ListRules,
	listRulesSchema,
	rulesToWhere,
} from "./rules";

export const LIST_RESULT_LIMIT = 500;

export type SavedListSummary = {
	id: string;
	name: string;
	ownerName: string;
	updatedAt: Date;
	count: number;
	canEdit: boolean;
};

export type SavedListDetail = {
	id: string;
	name: string;
	rules: ListRules;
	ownerName: string;
	canEdit: boolean;
};

/** Stored JSON → rules. Anything unreadable falls back to "everyone". */
export function parseStoredRules(json: unknown): ListRules {
	const r = listRulesSchema.safeParse(json);
	return r.success ? r.data : EMPTY_RULES;
}

function canEditList(user: AppUser, ownerUserId: string): boolean {
	return (
		can(user, "lists.manage_any") ||
		(ownerUserId === user.id && can(user, "lists.manage"))
	);
}

/** Viewers without tags.read can't filter by tags (their rules are ignored). */
function effectiveRules(user: AppUser, rules: ListRules): ListRules {
	return can(user, "tags.read")
		? rules
		: { ...rules, tagsAll: [], tagsNone: [] };
}

async function rulesWhere(
	rules: ListRules,
	today: Date,
): Promise<Prisma.PersonWhereInput[]> {
	const and = rulesToWhere(rules, today);
	if (rules.birthdayMonth !== null) {
		const rows = await db.$queryRaw<{ id: string }[]>`
			SELECT id FROM people
			WHERE deleted_at IS NULL
			  AND birthdate IS NOT NULL
			  AND EXTRACT(MONTH FROM birthdate) = ${rules.birthdayMonth}`;
		and.push({ id: { in: rows.map((r) => r.id) } });
	}
	return and;
}

/**
 * People `where` conditions for a rule set as this viewer may use it
 * (no visibility rules — callers add those). Used by CSV export.
 */
export async function listRuleConditions(
	user: AppUser,
	rules: ListRules,
	today: Date = new Date(),
): Promise<Prisma.PersonWhereInput[]> {
	requirePermission(user, "lists.read");
	return rulesWhere(effectiveRules(user, rules), today);
}

/** Run a rule set (also used for the live preview while editing). */
export async function runListRules(
	user: AppUser,
	rules: ListRules,
	{ today = new Date(), take = LIST_RESULT_LIMIT } = {},
): Promise<{ rows: PersonListRow[]; total: number }> {
	requirePermission(user, "lists.read");
	const where = await rulesWhere(effectiveRules(user, rules), today);
	return queryPeopleRows(user, where, { take, today });
}

export async function listSavedLists(
	user: AppUser,
	{ today = new Date() } = {},
): Promise<SavedListSummary[]> {
	requirePermission(user, "lists.read");
	const lists = await db.savedList.findMany({
		where: { deletedAt: null },
		orderBy: { name: "asc" },
		select: {
			id: true,
			name: true,
			rules: true,
			ownerUserId: true,
			updatedAt: true,
			owner: { select: { firstName: true, lastName: true } },
		},
	});
	return Promise.all(
		lists.map(async (l) => {
			const { total } = await runListRules(user, parseStoredRules(l.rules), {
				today,
				take: 0,
			});
			return {
				id: l.id,
				name: l.name,
				ownerName: `${l.owner.firstName} ${l.owner.lastName}`.trim(),
				updatedAt: l.updatedAt,
				count: total,
				canEdit: canEditList(user, l.ownerUserId),
			};
		}),
	);
}

export async function getSavedList(
	user: AppUser,
	listId: string,
): Promise<SavedListDetail | null> {
	requirePermission(user, "lists.read");
	const l = await db.savedList.findFirst({
		where: { id: listId, deletedAt: null },
		select: {
			id: true,
			name: true,
			rules: true,
			ownerUserId: true,
			owner: { select: { firstName: true, lastName: true } },
		},
	});
	if (!l) return null;
	return {
		id: l.id,
		name: l.name,
		rules: parseStoredRules(l.rules),
		ownerName: `${l.owner.firstName} ${l.owner.lastName}`.trim(),
		canEdit: canEditList(user, l.ownerUserId),
	};
}
