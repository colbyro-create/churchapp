"use server";
// Form actions for sticker check-in (docs/07 § 138). Permissions are checked
// inside the core functions.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { _setCheckinStyle, _stickerCheckIn } from "./sticker";
import { cleanSticker } from "./sticker-rules";

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

const ID = /^[\w-]{1,40}$/;
const safeId = (v: string) => (ID.test(v) ? v : "x");

function friendly(err: unknown): string {
	const e = toActionError(err);
	if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
	return e.error.issues?.[0]?.message ?? e.error.message;
}

const withMsg = (path: string, key: "msg" | "done", text: string) =>
	`${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(text)}`;

export async function stickerCheckInFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const code = cleanSticker(str(formData, "code")) ?? "0000";
	const back = `/k/${code}`;
	let to: string;
	try {
		const r = await _stickerCheckIn(user, {
			code,
			eventId: str(formData, "eventId"),
			key: str(formData, "key"),
			personId: str(formData, "personId"),
		});
		to = withMsg(
			"/my/check-in",
			"done",
			`${r.firstName} is checked in to ${r.roomName}. Pick-up code: ${r.code} (the number on the sticker).`,
		);
	} catch (err) {
		to = withMsg(back, "msg", friendly(err));
	}
	revalidatePath("/my/check-in");
	revalidatePath("/station", "layout");
	revalidatePath("/checkins", "layout");
	redirect(to);
}

export async function setCheckinStyleFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = safeId(str(formData, "eventId"));
	const back = `/checkins/${eventId}/settings`;
	let to: string;
	try {
		const r = await _setCheckinStyle(user, {
			eventId,
			style: str(formData, "style"),
		});
		to = withMsg(
			back,
			"done",
			r.style === "stickers"
				? "Kids check in with stickers now."
				: "Kids check in with printed tags now.",
		);
	} catch (err) {
		to = withMsg(back, "msg", friendly(err));
	}
	revalidatePath("/checkins", "layout");
	revalidatePath("/station", "layout");
	redirect(`${to}#style`);
}
