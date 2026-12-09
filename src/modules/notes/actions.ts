// Private notes writes (docs/07 § 4). Writing a note needs the permission
// for its visibility (notes.staff / notes.leaders). Authors can remove their
// own notes while they still have access; admins (notes.delete_any) can
// remove any. Notes are never edited — remove and rewrite instead — so the
// record stays honest. Note text is never copied into the audit log.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit/log";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { minorBirthdateCutoff } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { NOTE_PERMISSION } from "./access";
import { addPersonNoteSchema, deletePersonNoteSchema } from "./schema";

export async function _addPersonNote(
	user: AppUser,
	input: unknown,
	{ today = new Date() }: { today?: Date } = {},
): Promise<{ id: string }> {
	const parsed = addPersonNoteSchema.parse(input);
	requirePermission(user, NOTE_PERMISSION[parsed.visibility]);

	const person = await db.person.findFirst({
		where: { id: parsed.personId, deletedAt: null },
		select: { id: true, userId: true, birthdate: true },
	});
	if (!person) throw new NotFoundError("Person", parsed.personId);
	const isMinor =
		person.birthdate !== null && person.birthdate > minorBirthdateCutoff(today);
	if (isMinor && !can(user, "people.read_minors")) {
		throw new NotFoundError("Person", parsed.personId);
	}
	if (person.userId !== null && person.userId === user.id) {
		throw new ForbiddenError("You can't write notes about yourself.");
	}

	return db.$transaction(async (tx) => {
		const note = await tx.personNote.create({
			data: {
				personId: person.id,
				authorUserId: user.id,
				visibility: parsed.visibility,
				body: parsed.body,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "person_note.created",
				entityType: "Person",
				entityId: person.id,
				metadata: { noteId: note.id, visibility: parsed.visibility },
			},
			tx,
		);
		return note;
	});
}

export async function _deletePersonNote(
	user: AppUser,
	input: unknown,
): Promise<{ personId: string }> {
	const parsed = deletePersonNoteSchema.parse(input);
	const note = await db.personNote.findFirst({
		where: { id: parsed.noteId, deletedAt: null },
		select: { id: true, personId: true, authorUserId: true, visibility: true },
	});
	if (!note) throw new NotFoundError("PersonNote", parsed.noteId);

	const ownAndStillAllowed =
		note.authorUserId === user.id &&
		can(user, NOTE_PERMISSION[note.visibility]);
	if (!ownAndStillAllowed) requirePermission(user, "notes.delete_any");

	await db.$transaction(async (tx) => {
		await tx.personNote.update({
			where: { id: note.id },
			data: { deletedAt: new Date(), deletedByUserId: user.id },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "person_note.deleted",
				entityType: "Person",
				entityId: note.personId,
				metadata: { noteId: note.id },
			},
			tx,
		);
	});
	return { personId: note.personId };
}

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

export async function addPersonNoteFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const personId = str(formData, "personId");
	await _addPersonNote(user, {
		personId,
		visibility: str(formData, "visibility"),
		body: str(formData, "body"),
	});
	revalidatePath(`/people/${personId}`);
	redirect(`/people/${personId}#notes`);
}

export async function deletePersonNoteFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const { personId } = await _deletePersonNote(user, {
		noteId: str(formData, "noteId"),
	});
	revalidatePath(`/people/${personId}`);
	redirect(`/people/${personId}#notes`);
}
