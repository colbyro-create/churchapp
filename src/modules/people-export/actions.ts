// CSV export of People (docs/07 § 25). Admin only (people.export).
// Children (18 and under) are left out unless the admin ticks the box;
// every export is written to the audit log with what was included.
// Private notes, photos and medical information are never exported.

"use server";

import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { notMinorWhere } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { readOptions } from "@/modules/custom-fields/values";
import { getSavedList, listRuleConditions } from "@/modules/lists/queries";
import { exportHeaders, personToRow } from "./build";
import { toCsv } from "./csv";
import { exportPeopleSchema } from "./schema";

const MAX_EXPORT = 10_000;

export type PeopleExport = { csv: string; filename: string; count: number };

export async function _exportPeople(
	user: AppUser,
	input: unknown,
	{ today = new Date() }: { today?: Date } = {},
): Promise<PeopleExport> {
	const parsed = exportPeopleSchema.parse(input);
	requirePermission(user, "people.export");
	if (parsed.includeChildren) requirePermission(user, "people.read_minors");

	const extra = [];
	let listName: string | null = null;
	if (parsed.listId) {
		const list = await getSavedList(user, parsed.listId);
		if (!list) throw new NotFoundError("SavedList", parsed.listId);
		listName = list.name;
		extra.push(...(await listRuleConditions(user, list.rules, today)));
	}
	if (!parsed.includeChildren) extra.push(notMinorWhere(today));

	const fields = parsed.includeCustomFields
		? (
				await db.customField.findMany({
					where: { isActive: true },
					orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
					select: { id: true, name: true, fieldType: true, options: true },
				})
			).map((f) => ({ ...f, options: readOptions(f.options) }))
		: [];

	const people = await db.person.findMany({
		where: { deletedAt: null, AND: extra },
		orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
		take: MAX_EXPORT,
		select: {
			id: true,
			pcoId: true,
			firstName: true,
			nickname: true,
			middleName: true,
			lastName: true,
			email: true,
			phone: true,
			birthdate: true,
			anniversary: true,
			gender: true,
			maritalStatus: true,
			joinDate: true,
			membershipStatus: { select: { name: true } },
			addressLine1: true,
			addressLine2: true,
			city: true,
			state: true,
			postalCode: true,
			household: { select: { name: true } },
			householdMemberships: { select: { role: true }, take: 1 },
			tags: parsed.includeTags
				? {
						where: { tag: { isActive: true } },
						orderBy: { tag: { name: "asc" } },
						select: { tag: { select: { name: true } } },
					}
				: { where: { tagId: "" }, select: { tag: { select: { name: true } } } },
			customValues: {
				where: { fieldId: { in: fields.map((f) => f.id) } },
				select: { fieldId: true, value: true },
			},
		},
	});

	const headers = exportHeaders(fields);
	const rows = people.map((p) => personToRow(p, fields));
	const keep = parsed.includeTags
		? headers.map(() => true)
		: headers.map((h) => h !== "Tags");
	const pick = (r: string[]) => r.filter((_, i) => keep[i]);
	const csv = toCsv([pick(headers), ...rows.map(pick)]);

	await audit({
		actorUserId: user.id,
		action: "people.exported",
		entityType: parsed.listId ? "SavedList" : "Person",
		entityId: parsed.listId ?? "all",
		metadata: {
			count: people.length,
			includeChildren: parsed.includeChildren,
			includeTags: parsed.includeTags,
			customFields: fields.length,
			list: listName,
		},
	});

	const date = today.toISOString().slice(0, 10);
	const slug = (listName ?? "people")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 40);
	return {
		csv,
		filename: `heart-city-${slug || "people"}-${date}.csv`,
		count: people.length,
	};
}

export async function exportPeopleAction(
	input: unknown,
): Promise<ActionResult<PeopleExport>> {
	try {
		return {
			ok: true,
			data: await _exportPeople(await getCurrentUser(), input),
		};
	} catch (err) {
		return toActionError(err);
	}
}
