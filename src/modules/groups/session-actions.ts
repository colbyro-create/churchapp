"use server";

// Form wrappers for group sessions (docs/07 § 141). Rules in sessions.ts.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
	_addSessionMeetings,
	_addSessionMeetingsForAll,
	_addSuggestedSessions,
	_deleteSession,
	_saveSession,
	_setGroupSessionSkip,
	_setSessionTypes,
} from "./sessions";

function problem(err: unknown): string {
	if (err instanceof Error) {
		if (err.name === "ZodError") {
			const issues = (err as unknown as { issues?: { message: string }[] })
				.issues;
			return issues?.[0]?.message ?? "Check the form.";
		}
		if (
			["ValidationError", "ForbiddenError", "NotFoundError"].includes(err.name)
		)
			return err.message;
	}
	return "Something went wrong. Please try again.";
}

const SESSIONS = "/groups/sessions";
const back = (path: string, msg: string, key = "msg") =>
	`${path}?${key}=${encodeURIComponent(msg)}`;

export async function saveSessionFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let target: string;
	try {
		await _saveSession(user, {
			id: String(formData.get("id") ?? ""),
			name: formData.get("name"),
			startsOn: formData.get("startsOn"),
			endsOn: formData.get("endsOn"),
			signupsOpenOn: String(formData.get("signupsOpenOn") ?? ""),
		});
		target = back(SESSIONS, "Session saved.", "done");
	} catch (err) {
		target = back(SESSIONS, problem(err));
	}
	revalidatePath("/groups", "layout");
	redirect(target);
}

export async function addSuggestedSessionsFormAction() {
	const user = await getCurrentUser();
	let target: string;
	try {
		const { added } = await _addSuggestedSessions(user);
		target = back(
			SESSIONS,
			added ? `Added ${added} sessions.` : "Those dates are already set up.",
			"done",
		);
	} catch (err) {
		target = back(SESSIONS, problem(err));
	}
	revalidatePath("/groups", "layout");
	redirect(target);
}

export async function deleteSessionFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let target: string;
	try {
		await _deleteSession(user, { sessionId: formData.get("sessionId") });
		target = back(SESSIONS, "Session deleted.", "done");
	} catch (err) {
		target = back(SESSIONS, problem(err));
	}
	revalidatePath("/groups", "layout");
	redirect(target);
}

export async function setSessionTypesFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let target: string;
	try {
		await _setSessionTypes(user, {
			typeIds: formData.getAll("typeId").map(String),
		});
		target = back(SESSIONS, "Saved which groups follow sessions.", "done");
	} catch (err) {
		target = back(SESSIONS, problem(err));
	}
	revalidatePath("/groups", "layout");
	redirect(target);
}

export async function addSessionMeetingsForAllFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let target: string;
	try {
		const r = await _addSessionMeetingsForAll(user, {
			sessionId: formData.get("sessionId"),
		});
		const parts = [
			r.added
				? `Added ${r.added} meetings to ${r.groups} group${r.groups === 1 ? "" : "s"}.`
				: "No new meetings to add.",
		];
		if (r.noSchedule.length) {
			parts.push(
				`No meeting day set: ${r.noSchedule.slice(0, 5).join(", ")}${r.noSchedule.length > 5 ? "…" : ""}.`,
			);
		}
		target = back(SESSIONS, parts.join(" "), "done");
	} catch (err) {
		target = back(SESSIONS, problem(err));
	}
	revalidatePath("/groups", "layout");
	redirect(target);
}

/** Group page Sessions card (leader app or members app). */
export async function setGroupSessionSkipFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const groupId = String(formData.get("groupId") ?? "");
	const path = safeBack(formData.get("back"), `/groups/${groupId}/events`);
	let target: string;
	try {
		await _setGroupSessionSkip(user, {
			groupId,
			sessionId: formData.get("sessionId"),
			skip: formData.get("skip") === "true",
		});
		target = back(path, "Saved.", "done");
	} catch (err) {
		target = back(path, problem(err));
	}
	revalidatePath(path);
	redirect(target);
}

export async function addSessionMeetingsFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const groupId = String(formData.get("groupId") ?? "");
	const path = safeBack(formData.get("back"), `/groups/${groupId}/events`);
	let target: string;
	try {
		const { added } = await _addSessionMeetings(user, {
			groupId,
			sessionId: formData.get("sessionId"),
		});
		target = back(
			path,
			added ? `Added ${added} meetings.` : "The meetings are already there.",
			"done",
		);
	} catch (err) {
		target = back(path, problem(err));
	}
	revalidatePath(path);
	redirect(target);
}

/** Only our own group pages. */
function safeBack(raw: FormDataEntryValue | null, fallback: string): string {
	const v = typeof raw === "string" ? raw : "";
	return /^\/(my\/)?groups\/[A-Za-z0-9_-]+(\/events)?$/.test(v) ? v : fallback;
}
