// The name fields for making your own record (docs/07 § 45). No imports
// from modules, so anything can use it without import loops.
import { z } from "zod";

export const myRecordSchema = z.object({
	firstName: z.string().trim().min(1, "Enter your first name.").max(80),
	lastName: z.string().trim().min(1, "Enter your last name.").max(80),
	phone: z.preprocess(
		(v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
		z
			.string()
			.trim()
			.max(30)
			.regex(/^[\d\s()+.-]{7,}$/, "That phone number doesn't look right.")
			.optional(),
	),
});
