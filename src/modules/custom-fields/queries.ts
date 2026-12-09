// Custom field reads (docs/07 § 24).
//
// Who sees which answers on a profile they can already open:
// - People with the directory (people.read, no resource): every field.
// - The person themselves / their household: only member-editable fields.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { resolveProfileEditAccess } from "@/modules/people/edit-access";
import { displayFieldValue, type FieldType, readOptions } from "./values";

export type FieldRow = {
	id: string;
	name: string;
	fieldType: FieldType;
	options: string[];
	memberEditable: boolean;
	isActive: boolean;
	answered: number;
};

export async function listCustomFields(
	user: AppUser,
	{ includeArchived = false } = {},
): Promise<FieldRow[]> {
	requirePermission(user, "fields.manage");
	const rows = await db.customField.findMany({
		where: includeArchived ? {} : { isActive: true },
		orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
		select: {
			id: true,
			name: true,
			fieldType: true,
			options: true,
			memberEditable: true,
			isActive: true,
			_count: { select: { values: true } },
		},
	});
	return rows.map(({ _count, options, ...f }) => ({
		...f,
		options: readOptions(options),
		answered: _count.values,
	}));
}

export type ProfileField = {
	id: string;
	name: string;
	fieldType: FieldType;
	options: string[];
	memberEditable: boolean;
	/** Stored value, or null when unanswered. */
	value: string | null;
	display: string | null;
};

/**
 * Fields to show on a profile the viewer can already see (call after
 * getPerson).
 */
export async function getProfileFields(
	user: AppUser,
	personId: string,
): Promise<{
	fields: ProfileField[];
	/** Fields this viewer may change (subset of `fields`). */
	editableIds: string[];
}> {
	const seeAll = can(user, "people.read");
	const [defs, values, access] = await Promise.all([
		db.customField.findMany({
			where: { isActive: true, ...(seeAll ? {} : { memberEditable: true }) },
			orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
			select: {
				id: true,
				name: true,
				fieldType: true,
				options: true,
				memberEditable: true,
			},
		}),
		db.customFieldValue.findMany({
			where: { personId },
			select: { fieldId: true, value: true },
		}),
		resolveProfileEditAccess(user, personId),
	]);
	const byField = new Map(values.map((v) => [v.fieldId, v.value]));
	const fields = defs.map((d) => {
		const options = readOptions(d.options);
		const value = byField.get(d.id) ?? null;
		return {
			...d,
			options,
			value,
			display:
				value === null
					? null
					: displayFieldValue({ fieldType: d.fieldType, options }, value),
		};
	});
	const editableIds = fields
		.filter(
			(f) =>
				access === "full" ||
				((access === "own" || access === "family") && f.memberEditable),
		)
		.map((f) => f.id);
	return { fields, editableIds };
}
