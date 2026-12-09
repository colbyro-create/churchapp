// Who may see / write which notes. Pure — no I/O.
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import type { NoteVisibilityValue } from "./schema";

export const NOTE_PERMISSION = {
	staff: "notes.staff",
	leaders: "notes.leaders",
} as const satisfies Record<NoteVisibilityValue, string>;

/** Visibility levels this user can read and write; empty = no notes at all. */
export function noteLevels(user: AppUser): NoteVisibilityValue[] {
	return (Object.keys(NOTE_PERMISSION) as NoteVisibilityValue[]).filter((v) =>
		can(user, NOTE_PERMISSION[v]),
	);
}
