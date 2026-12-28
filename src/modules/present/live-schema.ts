// Zod schemas for Heart City Present step 3 (docs/07 § 127).
import { z } from "zod";
import { commandSchema } from "./live-rules";

const id = z.string().min(1).max(64);

export const planIdSchema = z.object({ planId: id });
export const idOnlySchema = z.object({ id });

export const syncOperatorSchema = z.object({
	planId: id,
	/** Only sent when the screen changed. */
	state: z.unknown().optional(),
	after: z.number().int().min(-1),
});

export const syncRemoteSchema = z.object({
	planId: id,
	version: z.number().int().min(0),
});

export const sendCommandSchema = z.object({
	planId: id,
	command: commandSchema,
});

export const messageStatusSchema = z.object({
	id,
	status: z.enum(["shown", "done"]),
});

export const saveSermonSchema = z.object({
	planItemId: id,
	sermon: z.unknown(),
});

export const saveAnnotationsSchema = z.object({
	planItemId: id,
	data: z.unknown(),
});

export const themesSchema = z.object({ themes: z.unknown() });

/** docs/07 § 132: whole lists, cleaned by normalizeScreens / normalizeMacros. */
export const screensSchema = z.object({ data: z.unknown() });
export const midiSchema = z.object({ data: z.unknown() });
export const macrosSchema = z.object({ macros: z.array(z.unknown()).max(16) });

export const ccliSchema = z.object({
	license: z
		.string()
		.trim()
		.max(20)
		.regex(/^\d*$/, "The CCLI licence number is digits only.")
		.transform((s) => s || null),
});

export const quickTitleSchema = z.object({
	title: z
		.string()
		.trim()
		.max(60, "Keep the name under 60 characters.")
		.transform((s) => s || null),
});

export const importSongSchema = z.object({
	text: z
		.string()
		.trim()
		.min(10, "Paste the song first.")
		.max(30_000, "That's too long for one song."),
});

export const esvSchema = z.object({
	ref: z
		.string()
		.trim()
		.min(3, "Type a reference, e.g. John 3:16-17.")
		.max(80)
		.regex(/^[\w\s:.,;–-]+$/, "Type a reference, e.g. John 3:16-17."),
});

export const ccliReportSchema = z.object({
	from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
