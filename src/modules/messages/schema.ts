// Zod for church messages (docs/07 § 115).
import { z } from "zod";
import { ATTACH_KINDS, AUDIENCES, BODY_MAX, TITLE_MAX } from "./rules";

const optionalId = z.preprocess(
	(v) => (v === "" || v == null ? undefined : v),
	z.string().max(100).optional(),
);

export const sendMessageSchema = z
	.object({
		title: z
			.string()
			.trim()
			.min(1, "Give it a title.")
			.max(TITLE_MAX, `Titles can be up to ${TITLE_MAX} characters.`),
		body: z
			.string()
			.trim()
			.min(1, "Write the message.")
			.max(BODY_MAX, `Messages can be up to ${BODY_MAX} characters.`),
		audience: z.enum(AUDIENCES),
		audienceId: optionalId,
		attachKind: z.enum(ATTACH_KINDS).default("none"),
		attachId: optionalId,
		byPush: z.boolean(),
		byEmail: z.boolean(),
		when: z.enum(["now", "later"]).default("now"),
		/** "2026-12-24T09:00" in church time, for "later". */
		sendAtLocal: z.preprocess(
			(v) => (v === "" || v == null ? undefined : v),
			z.string().max(30).optional(),
		),
	})
	.refine((f) => f.byPush || f.byEmail, {
		message: "Pick app notification, email, or both.",
		path: ["byPush"],
	})
	.refine((f) => f.audience === "everyone" || !!f.audienceId, {
		message: "Pick who it's for.",
		path: ["audienceId"],
	})
	.refine((f) => f.attachKind === "none" || !!f.attachId, {
		message: "Pick what to attach.",
		path: ["attachId"],
	})
	.refine((f) => f.when === "now" || !!f.sendAtLocal, {
		message: "Pick when to send it.",
		path: ["sendAtLocal"],
	});

export const messageIdSchema = z.object({ messageId: z.string().min(1) });

export const previewSchema = z.object({
	audience: z.enum(AUDIENCES),
	audienceId: optionalId,
	byEmail: z.boolean().default(false),
});
