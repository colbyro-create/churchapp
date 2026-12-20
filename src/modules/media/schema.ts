// Sermons page inputs (docs/07 § 116).
import { z } from "zod";
import { SERIES_SHOWN_CHOICES } from "./sermon-rules";

const id = z.string().min(1).max(64);
const optText = (max: number, msg: string) =>
	z
		.string()
		.trim()
		.max(max, msg)
		.optional()
		.nullable()
		.transform((v) => (v ? v : null));

/** Six hours: no sermon is longer. */
const MAX_SECONDS = 6 * 3600;

export const progressSchema = z.object({
	sermonId: id,
	seconds: z.number().int().min(0).max(MAX_SECONDS),
	duration: z.number().int().min(0).max(MAX_SECONDS),
});

export const updateSermonSchema = z.object({
	id,
	title: optText(160, "Keep the title under 160 characters."),
	/** "" = no series (a single message), "new" = make newSeries. */
	seriesId: z.string().max(64),
	newSeries: optText(120, "Keep the series name under 120 characters."),
	part: z
		.union([z.literal(""), z.coerce.number().int().min(1).max(99)])
		.optional()
		.transform((v) => (v === "" || v == null ? null : v)),
	speaker: optText(80, "Keep the speaker under 80 characters."),
	passage: optText(80, "Keep the Bible passage under 80 characters."),
	topics: z.string().max(400).optional().default(""),
	show: z.boolean(),
});

export const seriesShownSchema = z.object({
	count: z.coerce
		.number()
		.int()
		.refine((n) => (SERIES_SHOWN_CHOICES as readonly number[]).includes(n), {
			message: "Pick how many series to show.",
		}),
});
