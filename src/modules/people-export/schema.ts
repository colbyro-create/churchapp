import { z } from "zod";

export const exportPeopleSchema = z.object({
	/** A saved list, or omitted for everyone. */
	listId: z.string().min(1).optional(),
	includeChildren: z.boolean().default(false),
	includeTags: z.boolean().default(true),
	includeCustomFields: z.boolean().default(true),
});
