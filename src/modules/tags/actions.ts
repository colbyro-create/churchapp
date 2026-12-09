// Tag writes (docs/07 § 22).
// - tags.manage (admin, staff): create, rename, archive/restore tags.
// - tags.apply (admin, staff, planner, leaders with People: edit): put tags
//   on people / take them off, one at a time or in bulk.
// Children (18 and under) can only be tagged by people who can see them;
// anyone else's bulk selection silently skips them.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit/log";
import { ConflictError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { notMinorWhere } from "@/lib/date/minors";
import { db } from "@/lib/db";
import {
	createTagSchema,
	renameTagSchema,
	setTagActiveSchema,
	tagPeopleSchema,
} from "./schema";

async function assertNameFree(name: string, exceptId?: string) {
	const clash = await db.tag.findFirst({
		where: {
			name: { equals: name, mode: "insensitive" },
			...(exceptId ? { NOT: { id: exceptId } } : {}),
		},
		select: { id: true },
	});
	if (clash) throw new ConflictError(`There's already a tag called "${name}".`);
}

export async function _createTag(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const { name } = createTagSchema.parse(input);
	requirePermission(user, "tags.manage");
	await assertNameFree(name);
	return db.$transaction(async (tx) => {
		const tag = await tx.tag.create({ data: { name }, select: { id: true } });
		await audit(
			{
				actorUserId: user.id,
				action: "tag.created",
				entityType: "Tag",
				entityId: tag.id,
				metadata: { name },
			},
			tx,
		);
		return tag;
	});
}

export async function _renameTag(user: AppUser, input: unknown): Promise<void> {
	const { tagId, name } = renameTagSchema.parse(input);
	requirePermission(user, "tags.manage");
	const tag = await db.tag.findUnique({ where: { id: tagId } });
	if (!tag) throw new NotFoundError("Tag", tagId);
	await assertNameFree(name, tagId);
	await db.$transaction(async (tx) => {
		await tx.tag.update({ where: { id: tagId }, data: { name } });
		await audit(
			{
				actorUserId: user.id,
				action: "tag.renamed",
				entityType: "Tag",
				entityId: tagId,
				metadata: { from: tag.name, to: name },
			},
			tx,
		);
	});
}

export async function _setTagActive(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { tagId, isActive } = setTagActiveSchema.parse(input);
	requirePermission(user, "tags.manage");
	const tag = await db.tag.findUnique({ where: { id: tagId } });
	if (!tag) throw new NotFoundError("Tag", tagId);
	await db.$transaction(async (tx) => {
		await tx.tag.update({ where: { id: tagId }, data: { isActive } });
		await audit(
			{
				actorUserId: user.id,
				action: isActive ? "tag.restored" : "tag.archived",
				entityType: "Tag",
				entityId: tagId,
			},
			tx,
		);
	});
}

/** The subset of `personIds` this user may tag (exists, not deleted, visible). */
async function visiblePersonIds(
	user: AppUser,
	personIds: string[],
	today: Date,
): Promise<string[]> {
	const hideMinors = !can(user, "people.read_minors");
	const rows = await db.person.findMany({
		where: {
			id: { in: personIds },
			deletedAt: null,
			...(hideMinors ? notMinorWhere(today) : {}),
		},
		select: { id: true },
	});
	return rows.map((r) => r.id);
}

export async function _tagPeople(
	user: AppUser,
	input: unknown,
	{ today = new Date() }: { today?: Date } = {},
): Promise<{ changed: number }> {
	const parsed = tagPeopleSchema.parse(input);
	requirePermission(user, "tags.apply");
	const tag = await db.tag.findFirst({
		where: { id: parsed.tagId, isActive: true },
		select: { id: true },
	});
	if (!tag) throw new NotFoundError("Tag", parsed.tagId);
	const ids = await visiblePersonIds(
		user,
		[...new Set(parsed.personIds)],
		today,
	);
	if (ids.length === 0) return { changed: 0 };
	return db.$transaction(async (tx) => {
		const { count } = await tx.personTag.createMany({
			data: ids.map((personId) => ({
				personId,
				tagId: tag.id,
				createdByUserId: user.id,
			})),
			skipDuplicates: true,
		});
		await audit(
			{
				actorUserId: user.id,
				action: "tag.applied",
				entityType: "Tag",
				entityId: tag.id,
				metadata: { people: ids.length, added: count },
			},
			tx,
		);
		return { changed: count };
	});
}

export async function _untagPeople(
	user: AppUser,
	input: unknown,
	{ today = new Date() }: { today?: Date } = {},
): Promise<{ changed: number }> {
	const parsed = tagPeopleSchema.parse(input);
	requirePermission(user, "tags.apply");
	const ids = await visiblePersonIds(
		user,
		[...new Set(parsed.personIds)],
		today,
	);
	if (ids.length === 0) return { changed: 0 };
	return db.$transaction(async (tx) => {
		const { count } = await tx.personTag.deleteMany({
			where: { tagId: parsed.tagId, personId: { in: ids } },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "tag.removed",
				entityType: "Tag",
				entityId: parsed.tagId,
				metadata: { people: ids.length, removed: count },
			},
			tx,
		);
		return { changed: count };
	});
}

// ── Form wrappers ────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

/** Only same-app relative paths, to keep redirects safe. */
function backTo(formData: FormData, fallback: string): string {
	const v = str(formData, "returnTo");
	return v.startsWith("/") && !v.startsWith("//") ? v : fallback;
}

export async function createTagFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	await _createTag(user, { name: str(formData, "name") });
	revalidatePath("/people/tags");
	redirect("/people/tags");
}

export async function renameTagFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	await _renameTag(user, {
		tagId: str(formData, "tagId"),
		name: str(formData, "name"),
	});
	revalidatePath("/people/tags");
	redirect("/people/tags");
}

export async function setTagActiveFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _setTagActive(user, {
		tagId: str(formData, "tagId"),
		isActive: str(formData, "isActive") === "true",
	});
	revalidatePath("/people/tags");
	redirect("/people/tags");
}

/** Bulk + single: `personIds` (repeated), `tagId`, `mode` = add | remove. */
export async function tagPeopleFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	const input = {
		tagId: str(formData, "tagId"),
		personIds: formData
			.getAll("personIds")
			.filter((v): v is string => typeof v === "string"),
	};
	// Nothing ticked or no tag picked: nothing to do.
	if (!input.tagId || input.personIds.length === 0) {
		redirect(backTo(formData, "/people"));
	}
	if (str(formData, "mode") === "remove") await _untagPeople(user, input);
	else await _tagPeople(user, input);
	revalidatePath("/people");
	redirect(backTo(formData, "/people"));
}
