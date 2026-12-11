import { z } from "zod";
import { PRAYER_MAX_LENGTH } from "./rules";

export const submitPrayerSchema = z.object({
	body: z
		.string()
		.trim()
		.min(3, "Please write a few words.")
		.max(
			PRAYER_MAX_LENGTH,
			`Please keep it under ${PRAYER_MAX_LENGTH} characters.`,
		),
	wantsContact: z.boolean(),
});

export const prayerIdSchema = z.object({ id: z.string().min(1).max(64) });
