"use server";
// Heart City Prayer board buttons (docs/07 § 160): 🙏 Praying, alerts on/off,
// and the leader-app settings form.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { _toggleReaction } from "./chat-extras-actions";
import {
	_setPrayerAlerts,
	_updatePrayerBoard,
	notifyPraying,
	PRAYING,
} from "./prayer-board";

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

function refresh() {
	revalidatePath("/my", "layout");
	revalidatePath("/groups", "layout");
}

/** Tap 🙏 on a request (or take it back). The person who shared hears. */
export async function prayFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const messageId = str(formData, "messageId");
	const { on } = await _toggleReaction(user, { messageId, emoji: PRAYING });
	if (on) after(() => notifyPraying(messageId, user.id).then(() => undefined));
	refresh();
}

export async function setPrayerAlertsFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _setPrayerAlerts(user, str(formData, "on") === "true");
	refresh();
}

export async function updatePrayerBoardFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let msg = "Saved.";
	try {
		await _updatePrayerBoard(user, {
			name: str(formData, "name"),
			description: str(formData, "description"),
		});
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	refresh();
	redirect(`/groups/prayer?msg=${encodeURIComponent(msg)}`);
}
