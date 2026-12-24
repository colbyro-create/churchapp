// Zod schemas for Heart City Present (docs/07 § 125).
import { z } from "zod";
import { MAX_BODY, MAX_LYRICS } from "./slides";

const id = z.string().min(1).max(64);
const opt = (max: number, msg: string) =>
	z
		.string()
		.trim()
		.max(max, msg)
		.transform((v) => (v === "" ? null : v))
		.nullable()
		.optional()
		.transform((v) => v ?? null);

export const songSchema = z.object({
	title: z
		.string()
		.trim()
		.min(1, "Type the song's title.")
		.max(120, "Keep the title under 120 characters."),
	author: opt(160, "Keep the author shorter."),
	ccliNumber: opt(20, "Keep the CCLI number shorter."),
	defaultKey: opt(8, "Keep the key short, like G or Bb."),
	lyrics: opt(MAX_LYRICS, "Those lyrics are too long."),
	sequence: opt(400, "Keep the song order shorter."),
});
export const updateSongSchema = songSchema.extend({ id });

export const linkSongSchema = z.object({
	planItemId: id,
	songId: id.nullable(),
});

export const TRANSLATIONS = ["ESV", "NIV"] as const;

export const itemSlidesSchema = z.object({
	planItemId: id,
	sequence: opt(400, "Keep the song order shorter."),
	body: opt(MAX_BODY, "That's too many words for one item."),
	translation: z
		.enum(TRANSLATIONS)
		.nullable()
		.optional()
		.transform((v) => v ?? null),
	backdropId: id
		.nullable()
		.optional()
		.transform((v) => v ?? null),
	stageNote: opt(300, "Keep the band note under 300 characters."),
	hidden: z.boolean().optional().default(false),
	/** Show a picture/video from the library instead of words. */
	mediaId: id
		.nullable()
		.optional()
		.transform((v) => v ?? null),
	/** Play the announcements loop for this item. */
	announcements: z.boolean().optional().default(false),
	/** Auto-advance every N seconds (3–600); null = off (docs/07 § 128). */
	advanceSeconds: z
		.number()
		.int()
		.min(3, "Auto-advance needs at least 3 seconds.")
		.max(600, "Auto-advance can wait at most 10 minutes.")
		.nullable()
		.optional(),
});

/** Just the words of a library song, from the operator (docs/07 § 128). */
export const songWordsSchema = z.object({
	id,
	lyrics: opt(MAX_LYRICS, "Those lyrics are too long."),
});

export const planBackdropSchema = z.object({
	planId: id,
	backdropId: id.nullable(),
});
export const defaultBackdropSchema = z.object({ backdropId: id.nullable() });

export const startBackdropSchema = z.object({
	fileName: z.string().trim().min(1).max(200),
	size: z.number().int().positive(),
});
export const saveBackdropSchema = z.object({
	key: z.string().min(1).max(200),
	name: z.string().trim().max(80).optional(),
	folderId: id.nullable().optional(),
});
const folderName = z
	.string()
	.trim()
	.min(1, "Give the folder a name.")
	.max(40, "Keep the folder name under 40 characters.");
export const createFolderSchema = z.object({ name: folderName });
export const renameFolderSchema = z.object({ id, name: folderName });
export const moveMediaSchema = z.object({ id, folderId: id });
export const announcementSchema = z.object({ mediaId: id });
export const moveAnnouncementSchema = z.object({
	id,
	by: z.union([z.literal(1), z.literal(-1)]),
});
export const announcementUntilSchema = z.object({
	id,
	showUntil: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.")
		.nullable(),
});
export const announceSecondsSchema = z.object({
	seconds: z.coerce
		.number()
		.int()
		.min(3, "At least 3 seconds.")
		.max(60, "At most 60 seconds."),
});
export const renameBackdropSchema = z.object({
	id,
	name: z.string().trim().min(1, "Give it a name.").max(80),
});
export const idSchema = z.object({ id });
