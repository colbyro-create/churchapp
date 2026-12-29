"use server";

// Form wrappers for group sessions (docs/07 § 141). Rules in sessions.ts.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { siteOrigin } from "@/lib/site-origin";
import {
	_connectSessionCalendar,
	_disconnectSessionCalendar,
} from "./session-calendar";
import {
	_addSessionMeetings,
	_addSessionMeetingsForAll,
	_addSuggestedSessions,
	_deleteSession,
	_invitePastMembersBack,
	_keepMySpot,
	_remindSessionSpots,
	_saveSession,
	_setGroupSessions,
	_setSessionGroups,
} from "./sessions";

function problem(err: unknown): string {
	if (err instanceof Error) {
		if (err.name === "ZodError") {
			const issues = (err as unknown as { issues?: { message: string }[] })
				.issues;
			return issues?.[0]?.message ?? "Check the form.";
		}
		if (
			[
				"ValidationError",
				"ForbiddenError",
				"NotFoundError",
				"ConflictError",
			].includes(err.name)
		)
			return err.message;
	}
	return "Something went wrong. Please try again.";
}

const SESSIONS = "/groups/sessions";
const withMsg = (path: string, msg: string, key: "done" | "error") =>
	`${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`;

/** Only our own group pages. */
function safeBack(raw: FormDataEntryValue | null, fallback: string): string {
	const v = typeof raw === "string" ? raw : "";
	return /^\/(my\/)?groups(\/[A-Za-z0-9_-]+(\/(settings|events))?)?$/.test(v)
		? v
		: fallback;
}

async function run(
	path: string,
	revalidate: string,
	task: () => Promise<string>,
): Promise<never> {
	let target: string;
	try {
		target = withMsg(path, await task(), "done");
	} catch (err) {
		target = withMsg(path, problem(err), "error");
	}
	revalidatePath(revalidate, "layout");
	redirect(target);
}

export async function saveSessionFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await run(SESSIONS, "/groups", async () => {
		await _saveSession(user, {
			id: String(formData.get("id") ?? ""),
			name: formData.get("name"),
			startsOn: formData.get("startsOn"),
			endsOn: formData.get("endsOn"),
			signupsOpenOn: String(formData.get("signupsOpenOn") ?? ""),
		});
		return "Session saved.";
	});
}

export async function addSuggestedSessionsFormAction() {
	const user = await getCurrentUser();
	await run(SESSIONS, "/groups", async () => {
		const { added } = await _addSuggestedSessions(user);
		return added
			? `Added ${added} sessions.`
			: "Those dates are already set up.";
	});
}

export async function deleteSessionFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await run(SESSIONS, "/groups", async () => {
		await _deleteSession(user, { sessionId: formData.get("sessionId") });
		return "Session deleted.";
	});
}

export async function addSessionMeetingsForAllFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await run(SESSIONS, "/groups", async () => {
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
		return parts.join(" ");
	});
}

// ─── One group ─────────────────────────────────────────────────────────────

export async function setGroupSessionsFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const groupId = String(formData.get("groupId") ?? "");
	const path = safeBack(formData.get("back"), `/groups/${groupId}/settings`);
	await run(path, `/groups/${groupId}`, async () => {
		await _setGroupSessions(user, {
			groupId,
			sessionIds: formData.getAll("sessionId").map(String),
		});
		return "Sessions saved.";
	});
}

export async function remindSessionSpotsFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const groupId = String(formData.get("groupId") ?? "");
	const path = safeBack(formData.get("back"), `/groups/${groupId}/settings`);
	await run(path, `/groups/${groupId}`, async () => {
		const { people } = await _remindSessionSpots(
			user,
			{ groupId, sessionId: formData.get("sessionId") },
			await siteOrigin(),
		);
		return people
			? `Sent to ${people} ${people === 1 ? "person" : "people"}.`
			: "Everyone has answered.";
	});
}

export async function invitePastMembersFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const groupId = String(formData.get("groupId") ?? "");
	const path = safeBack(formData.get("back"), `/groups/${groupId}/settings`);
	await run(path, `/groups/${groupId}`, async () => {
		const { people } = await _invitePastMembersBack(
			user,
			{ groupId },
			await siteOrigin(),
		);
		return people
			? `Invited ${people} past ${people === 1 ? "member" : "members"} back.`
			: "No past members yet.";
	});
}

export async function addSessionMeetingsFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const groupId = String(formData.get("groupId") ?? "");
	const path = safeBack(formData.get("back"), `/groups/${groupId}/settings`);
	await run(path, `/groups/${groupId}`, async () => {
		const { added } = await _addSessionMeetings(user, {
			groupId,
			sessionId: formData.get("sessionId"),
		});
		return added
			? `Added ${added} meetings to Events.`
			: "Those meetings are already there.";
	});
}

/** Members app: "Keep my spot" (yourself and/or your children). */
export async function keepMySpotFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const groupId = String(formData.get("groupId") ?? "");
	const path = safeBack(formData.get("back"), `/my/groups/${groupId}`);
	await run(path, "/my/groups", async () => {
		const { kept } = await _keepMySpot(user, {
			groupId,
			sessionId: formData.get("sessionId"),
			personIds: formData.getAll("personId").map(String),
		});
		return kept === 1
			? "Your spot is kept. See you there!"
			: `${kept} spots kept. See you there!`;
	});
}

export async function setSessionGroupsFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await run(SESSIONS, "/groups", async () => {
		const r = await _setSessionGroups(user, {
			sessionId: formData.get("sessionId"),
			groupIds: formData.getAll("groupId").map(String),
		});
		if (!r.added && !r.removed) return "No changes.";
		const bits = [
			r.added ? `added ${r.added} group${r.added === 1 ? "" : "s"}` : "",
			r.removed ? `took off ${r.removed}` : "",
		].filter(Boolean);
		const msg = bits.join(", ");
		return `${msg.charAt(0).toUpperCase()}${msg.slice(1)}.`;
	});
}

export async function connectSessionCalendarFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await run(SESSIONS, "/groups", async () => {
		const sessionId = String(formData.get("sessionId") ?? "");
		const showMeetings = formData.get("showMeetings") === "on";
		const r = await _connectSessionCalendar(user, {
			sessionId,
			calendarId: formData.get("calendarId"),
			showMeetings,
		});
		// Groups' weekly meetings for the session, straight onto the calendar.
		let added = 0;
		if (showMeetings && can(user, "group.edit")) {
			added = (await _addSessionMeetingsForAll(user, { sessionId })).added;
		}
		const total = r.meetings + added;
		return `On the ${r.calendarName} calendar: first and last day${
			showMeetings ? ` and ${total} group meeting${total === 1 ? "" : "s"}` : ""
		}.`;
	});
}

export async function disconnectSessionCalendarFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await run(SESSIONS, "/groups", async () => {
		await _disconnectSessionCalendar(user, {
			sessionId: formData.get("sessionId"),
		});
		return "Taken off the church calendar. The groups' meetings stay in Groups.";
	});
}
