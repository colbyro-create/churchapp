"use server";
// Mail buttons on the matrix (docs/07 § 146).

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { _nudgeAssignments, _sendScheduleNotices } from "./notices";

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

function backTo(f: FormData): string {
	const b = str(f, "back");
	// Leader app matrix, or the members-app Leaders grid (docs/07 § 153).
	return /^\/(services|my\/serving)(\/[\w-]+)*(\?[\w=&,%-]*)?$/.test(b)
		? b
		: "/services/schedule";
}

const withParam = (to: string, k: string, v: string) =>
	`${to}${to.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(v)}`;

async function send(f: FormData, input: Record<string, unknown>) {
	const user = await getCurrentUser();
	const to = backTo(f);
	let dest: string;
	try {
		const r = await _sendScheduleNotices(user, input);
		dest = withParam(
			to,
			"done",
			r.sent === 0
				? "Already sent just now."
				: `Sent to ${r.sent} ${r.sent === 1 ? "person" : "people"}. They'll get an email and an app notification to accept or decline.`,
		);
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		dest = withParam(
			to,
			"msg",
			e.error.issues?.[0]?.message ?? e.error.message,
		);
	}
	revalidatePath("/services", "layout");
	redirect(dest);
}

/** Big mail button: everyone not sent / not answered in these weeks. */
export async function sendScheduleNoticesFormAction(formData: FormData) {
	const planIds = formData
		.getAll("planId")
		.filter((x): x is string => typeof x === "string" && x.length > 0);
	const note = str(formData, "note");
	const teamId = str(formData, "teamId");
	return send(formData, {
		planIds,
		...(note.trim() ? { note } : {}),
		...(teamId ? { teamId } : {}),
	});
}

/** Small mail button beside one person. */
export async function sendOneNoticeFormAction(formData: FormData) {
	return send(formData, { assignmentId: str(formData, "assignmentId") });
}

/** Nudge one waiting person, or everyone waiting (docs/07 § 156). */
export async function nudgeFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const to = backTo(formData);
	const assignmentIds = formData
		.getAll("assignmentId")
		.filter((x): x is string => typeof x === "string" && x.length > 0);
	let dest: string;
	try {
		const r = await _nudgeAssignments(user, { assignmentIds });
		dest = withParam(
			to,
			"done",
			r.nudged === 0
				? "Already nudged today. You can nudge again tomorrow."
				: `Nudged ${r.nudged} ${r.nudged === 1 ? "person" : "people"}.${r.skipped ? ` ${r.skipped} already nudged today.` : ""}`,
		);
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		dest = withParam(
			to,
			"msg",
			e.error.issues?.[0]?.message ?? e.error.message,
		);
	}
	revalidatePath("/services", "layout");
	redirect(dest);
}
