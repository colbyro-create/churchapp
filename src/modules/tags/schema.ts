import { z } from "zod";

const tagName = z
	.string()
	.trim()
	.min(1, "Give the tag a name.")
	.max(40, "Keep tag names under 40 characters.");

export const createTagSchema = z.object({ name: tagName });
export const renameTagSchema = z.object({
	tagId: z.string().min(1),
	name: tagName,
});
export const setTagActiveSchema = z.object({
	tagId: z.string().min(1),
	isActive: z.boolean(),
});

/** Add or remove one tag on one or more people (bulk from the People list). */
export const tagPeopleSchema = z.object({
	tagId: z.string().min(1, "Pick a tag."),
	personIds: z
		.array(z.string().min(1))
		.min(1, "Tick at least one person.")
		.max(500, "Up to 500 people at a time."),
});
