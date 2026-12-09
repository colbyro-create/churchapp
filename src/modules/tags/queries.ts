// Tag reads (docs/07 § 22). Tags are staff labels: never shown to members.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { notMinorWhere } from "@/lib/date/minors";
import { db } from "@/lib/db";

export type TagRow = {
	id: string;
	name: string;
	isActive: boolean;
	/** People with this tag that the viewer can see. */
	count: number;
};

export type TagChip = { id: string; name: string };

/** All tags, active first, with how many (visible) people carry each. */
export async function listTags(
	user: AppUser,
	{ includeArchived = false, today = new Date() } = {},
): Promise<TagRow[]> {
	requirePermission(user, "tags.read");
	const hideMinors = !can(user, "people.read_minors");
	const rows = await db.tag.findMany({
		where: includeArchived ? {} : { isActive: true },
		orderBy: [{ isActive: "desc" }, { name: "asc" }],
		select: {
			id: true,
			name: true,
			isActive: true,
			_count: {
				select: {
					people: {
						where: {
							person: {
								deletedAt: null,
								...(hideMinors ? notMinorWhere(today) : {}),
							},
						},
					},
				},
			},
		},
	});
	return rows.map(({ _count, ...t }) => ({ ...t, count: _count.people }));
}

/**
 * Tags on one person. Callers must already have checked the person is
 * visible (getPerson); returns null when the viewer can't see tags at all.
 */
export async function listTagsForPerson(
	user: AppUser,
	personId: string,
): Promise<TagChip[] | null> {
	if (!can(user, "tags.read")) return null;
	const rows = await db.personTag.findMany({
		where: { personId, tag: { isActive: true } },
		orderBy: { tag: { name: "asc" } },
		select: { tag: { select: { id: true, name: true } } },
	});
	return rows.map((r) => r.tag);
}
