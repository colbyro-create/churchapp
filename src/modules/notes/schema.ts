import { z } from "zod";

export const NOTE_VISIBILITIES = ["staff", "leaders"] as const;
export type NoteVisibilityValue = (typeof NOTE_VISIBILITIES)[number];

export const NOTE_VISIBILITY_LABEL: Record<NoteVisibilityValue, string> = {
	staff: "Staff only",
	leaders: "Staff + leaders",
};

export const addPersonNoteSchema = z.object({
	personId: z.string().min(1),
	visibility: z.enum(NOTE_VISIBILITIES),
	body: z.string().trim().min(1, "Write something first.").max(5000),
});

export const deletePersonNoteSchema = z.object({ noteId: z.string().min(1) });
