import { z } from "zod";

export const shareQuerySchema = z.object({
	format: z.enum(["post"]),
	month: z.string().regex(/^\d{4}-\d{2}$/),
	cal: z.array(z.string().min(1).max(40)).max(30),
});
