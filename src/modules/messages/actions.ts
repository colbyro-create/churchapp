// Church message server actions (docs/07 § 115). Wrappers around core.ts.
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { previewAudience } from "./audience";
import { _cancelChurchMessage, _sendChurchMessage } from "./core";
import { previewSchema } from "./schema";

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

export type SendFormState = { error?: string; attempt: number };

export async function sendChurchMessageFormAction(
	prev: SendFormState,
	formData: FormData,
): Promise<SendFormState> {
	const user = await getCurrentUser();
	let id: string;
	try {
		({ id } = await _sendChurchMessage(user, {
			title: str(formData, "title"),
			body: str(formData, "body"),
			audience: str(formData, "audience"),
			audienceId: str(formData, "audienceId"),
			attachKind: str(formData, "attachKind") || "none",
			attachId: str(formData, "attachId"),
			byPush: formData.get("byPush") === "on",
			byEmail: formData.get("byEmail") === "on",
			when: str(formData, "when") || "now",
			sendAtLocal: str(formData, "sendAtLocal"),
		}));
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "UNKNOWN" || e.error.code === "FORBIDDEN") throw err;
		return {
			error: e.error.issues?.[0]?.message ?? e.error.message,
			attempt: prev.attempt + 1,
		};
	}
	revalidatePath("/announcements", "layout");
	redirect(`/announcements/messages/${id}?sent=1`);
}

export async function cancelChurchMessageFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const messageId = str(formData, "messageId");
	await _cancelChurchMessage(user, { messageId });
	revalidatePath("/announcements", "layout");
}

export async function previewAudienceAction(input: {
	audience: string;
	audienceId?: string;
	byEmail: boolean;
}): Promise<
	ActionResult<{
		label: string;
		people: number;
		withApp: number;
		withEmail: number;
		children: number;
	}>
> {
	const user = await getCurrentUser();
	try {
		const f = previewSchema.parse(input);
		if (f.audience !== "everyone" && !f.audienceId) {
			return {
				ok: true,
				data: { label: "", people: 0, withApp: 0, withEmail: 0, children: 0 },
			};
		}
		return {
			ok: true,
			data: await previewAudience(
				user,
				f.audience,
				f.audienceId ?? null,
				f.byEmail,
			),
		};
	} catch (err) {
		return toActionError(err);
	}
}
