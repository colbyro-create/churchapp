import { z } from "zod";

export const shareQuerySchema = z.object({
	format: z.enum(["post", "story", "slide"]),
	month: z.string().regex(/^\d{4}-\d{2}$/),
	cal: z.array(z.string().min(1).max(40)).max(30),
	headline: z.string().trim().max(60),
	verse: z.string().trim().max(60),
});
