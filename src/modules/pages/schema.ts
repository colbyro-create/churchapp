// Announcements & pages (docs/07 § 110): what a save may contain.
import { z } from "zod";
import { isSafeLink, SLUG_RE } from "./rules";

const ymd = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.")
	.optional()
	.or(z.literal("").transform(() => undefined));

const optText = (max: number, msg: string) =>
	z
		.string()
		.trim()
		.max(max, msg)
		.optional()
		.transform((v) => (v ? v : null));

export const savePageSchema = z
	.object({
		id: z.string().min(1).optional(),
		title: z
			.string()
			.trim()
			.min(1, "Give it a title.")
			.max(120, "Keep the title under 120 letters."),
		slug: z
			.string()
			.trim()
			.toLowerCase()
			.max(60, "Keep the web address under 60 letters.")
			.optional()
			.transform((v) => (v ? v : undefined))
			.refine((v) => v === undefined || SLUG_RE.test(v), {
				message: "Use only letters, numbers and dashes.",
			}),
		summary: optText(200, "Keep the short line under 200 letters."),
		body: z.string().max(20000, "That's too long for one page.").default(""),
		buttonLabel: optText(40, "Keep the button words short."),
		buttonUrl: optText(500, "That link is too long.").refine(
			(v) => v === null || isSafeLink(v),
			{ message: "Use a full web address (https://…) or an app page (/my/…)." },
		),
		visibility: z.enum(["private", "link", "public"]),
		onHome: z.boolean().default(false),
		homeFrom: ymd,
		homeUntil: ymd,
		sortOrder: z.coerce.number().int().min(-999).max(999).default(0),
	})
	.refine((v) => !v.buttonUrl || !!v.buttonLabel, {
		message: "Add the words for the button.",
		path: ["buttonLabel"],
	})
	.refine((v) => !v.homeFrom || !v.homeUntil || v.homeFrom <= v.homeUntil, {
		message: "The last day comes before the first day.",
		path: ["homeUntil"],
	});
export type SavePageInput = z.input<typeof savePageSchema>;

export const pageIdSchema = z.object({ id: z.string().min(1) });
