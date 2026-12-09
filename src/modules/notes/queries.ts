// Private notes reads. Every call that returns notes writes a
// `person_notes.viewed` audit entry (docs/07 § 3.3: views of sensitive data
// are logged, not just changes).
import "server-only";
import { audit } from "@/lib/audit/log";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { minorBirthdateCutoff } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { noteLevels } from "./access";
import type { NoteVisibilityValue } from "./schema";

export type PersonNoteRow = {
	id: string;
	body: string;
	visibility: NoteVisibilityValue;
	createdAt: Date;
	author: { id: string; firstName: string; lastName: string };
	canDelete: boolean;
};

export type PersonNotesView = {
	levels: NoteVisibilityValue[];
	notes: PersonNoteRow[];
};

/**
 * Notes about a person that this viewer may read. Null when the viewer has no
 * notes access, the person is the viewer themselves, or the person is a child
 * the viewer can't see.
 */
export async function listPersonNotes(
	user: AppUser,
	personId: string,
	{ today = new Date() }: { today?: Date } = {},
): Promise<PersonNotesView | null> {
	const levels = noteLevels(user);
	if (levels.length === 0) return null;

	const person = await db.person.findFirst({
		where: { id: personId, deletedAt: null },
		select: { id: true, userId: true, birthdate: true },
	});
	if (!person) return null;
	if (person.userId !== null && person.userId === user.id) return null;
	const isMinor =
		person.birthdate !== null && person.birthdate > minorBirthdateCutoff(today);
	if (isMinor && !can(user, "people.read_minors")) return null;

	const rows = await db.personNote.findMany({
		where: { personId, deletedAt: null, visibility: { in: levels } },
		orderBy: { createdAt: "desc" },
		select: {
			id: true,
			body: true,
			visibility: true,
			createdAt: true,
			author: { select: { id: true, firstName: true, lastName: true } },
		},
	});

	await audit({
		actorUserId: user.id,
		action: "person_notes.viewed",
		entityType: "Person",
		entityId: personId,
		metadata: { count: rows.length },
	});

	const deleteAny = can(user, "notes.delete_any");
	return {
		levels,
		notes: rows.map((n) => ({
			...n,
			canDelete: deleteAny || n.author.id === user.id,
		})),
	};
}
