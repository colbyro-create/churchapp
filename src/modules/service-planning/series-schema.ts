// Sermon series library (docs/07 § 62).
import { z } from "zod";

const id = z.string().min(1).max(64);
const title = z
	.string()
	.trim()
	.min(1, "Give the series a name.")
	.max(120, "Keep the name under 120 characters.");
const description = z
	.string()
	.trim()
	.max(1000, "Keep the description under 1,000 characters.")
	.optional()
	.transform((v) => (v ? v : null));
export const TOPIC_MAX = 160;
const topic = z
	.string()
	.trim()
	.max(TOPIC_MAX, `Keep the topic under ${TOPIC_MAX} characters.`)
	.optional()
	.nullable()
	.transform((v) => (v ? v : null));

export const createSeriesSchema = z.object({ title, description });
export const updateSeriesSchema = z.object({ id, title, description });
export const seriesActiveSchema = z.object({ id, active: z.boolean() });
export const planSeriesSchema = z.object({
	planId: id,
	seriesId: id.nullable(),
	topic: topic,
});
/** Most weeks added in one go. */
export const MAX_WEEKS = 26;
export const addWeeksSchema = z.object({
	seriesId: id,
	planIds: z
		.array(id)
		.min(1, "Tick at least one week.")
		.max(MAX_WEEKS, `Up to ${MAX_WEEKS} weeks at a time.`),
});
export const topicsSchema = z.object({
	seriesId: id,
	topics: z.array(z.object({ planId: id, topic })).max(60),
});
