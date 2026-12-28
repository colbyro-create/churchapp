// Zod schemas for kids take-home lessons (docs/07 § 139).
import { z } from "zod";

const ymd = z
	.string()
	.trim()
	.regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");
const optional = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.optional()
		.transform((v) => (v ? v : null));

export const createWeekSchema = z.object({
	weekOf: ymd,
	title: z.string().trim().min(1, "Give the lesson a title.").max(120),
});

export const updateWeekSchema = z.object({
	id: z.string().min(1),
	weekOf: ymd,
	title: z.string().trim().min(1, "Give the lesson a title.").max(120),
	bigIdea: optional(300),
	memoryVerse: optional(600),
	verseRef: optional(80),
	body: z.string().trim().max(10_000).default(""),
	ready: z.boolean(),
});

export const weekIdSchema = z.object({ id: z.string().min(1) });

export const addLinkSchema = z.object({
	weekId: z.string().min(1),
	title: z.string().trim().min(1, "Give the link a name.").max(120),
	url: z.string().trim().min(1, "Paste the link.").max(2000),
	description: optional(300),
});

export const startUploadSchema = z.object({
	weekId: z.string().min(1),
	fileName: z.string().trim().min(1).max(200),
	size: z.number().int(),
});

export const saveFileSchema = z.object({
	weekId: z.string().min(1),
	key: z.string().min(1).max(300),
	fileName: z.string().trim().min(1).max(200),
	title: z.string().trim().max(120).optional(),
	description: optional(300),
});

export const itemIdSchema = z.object({ itemId: z.string().min(1) });

export const moveItemSchema = z.object({
	itemId: z.string().min(1),
	dir: z.enum(["up", "down"]),
});
