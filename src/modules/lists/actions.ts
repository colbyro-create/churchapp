// Saved-list writes (docs/07 § 23). Anyone with lists.manage can make a
// list; only its owner (or admin/staff via lists.manage_any) can change or
// remove it. Lists are shared with everyone who can open lists.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit/log";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { rulesFromForm } from "./form";
import { createListSchema, deleteListSchema, updateListSchema } from "./schema";

async function loadEditable(user: AppUser, listId: string) {
	const list = await db.savedList.findFirst({
		where: { id: listId, deletedAt: null },
		select: { id: true, ownerUserId: true },
	});
	if (!list) throw new NotFoundError("SavedList", listId);
	const allowed =
		can(user, "lists.manage_any") ||
		(list.ownerUserId === user.id && can(user, "lists.manage"));
	if (!allowed)
		throw new ForbiddenError("Only the list's owner can change it.");
	return list;
}

export async function _createList(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const parsed = createListSchema.parse(input);
	requirePermission(user, "lists.manage");
	return db.$transaction(async (tx) => {
		const list = await tx.savedList.create({
			data: { name: parsed.name, rules: parsed.rules, ownerUserId: user.id },
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "saved_list.created",
				entityType: "SavedList",
				entityId: list.id,
				metadata: { name: parsed.name },
			},
			tx,
		);
		return list;
	});
}

export async function _updateList(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const parsed = updateListSchema.parse(input);
	await loadEditable(user, parsed.listId);
	await db.$transaction(async (tx) => {
		await tx.savedList.update({
			where: { id: parsed.listId },
			data: { name: parsed.name, rules: parsed.rules },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "saved_list.updated",
				entityType: "SavedList",
				entityId: parsed.listId,
			},
			tx,
		);
	});
}

export async function _deleteList(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { listId } = deleteListSchema.parse(input);
	await loadEditable(user, listId);
	await db.$transaction(async (tx) => {
		await tx.savedList.update({
			where: { id: listId },
			data: { deletedAt: new Date() },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "saved_list.deleted",
				entityType: "SavedList",
				entityId: listId,
			},
			tx,
		);
	});
}

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

/** A blank name shouldn't throw away the rules someone just built. */
function listName(formData: FormData): string {
	return str(formData, "name").trim() || "Untitled list";
}

export async function createListFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	const { id } = await _createList(user, {
		name: listName(formData),
		rules: rulesFromForm(formData),
	});
	revalidatePath("/people/lists");
	redirect(`/people/lists/${id}`);
}

export async function updateListFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	const listId = str(formData, "listId");
	await _updateList(user, {
		listId,
		name: listName(formData),
		rules: rulesFromForm(formData),
	});
	revalidatePath("/people/lists");
	redirect(`/people/lists/${listId}`);
}

export async function deleteListFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	await _deleteList(user, { listId: str(formData, "listId") });
	revalidatePath("/people/lists");
	redirect("/people/lists");
}
