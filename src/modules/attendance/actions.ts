"use server";
// Form actions for attendance (docs/07 § 68). Every one checks permissions
// inside the core function it calls.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { toCsv } from "@/modules/people-export/csv";
import {
	_addCategory,
	_archiveCheckinEvent,
	_createCheckinEvent,
	_deleteSession,
	_moveCategory,
	_saveHeadcounts,
	_setCounterTeams,
	_updateCategory,
	_updateCheckinEvent,
} from "./core";
import { attendanceData, churchToday, earliestCountedDay } from "./queries";
import { parseReportParams, reportCsvRows } from "./report";

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

function friendly(err: unknown): string {
	const e = toActionError(err);
	if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
	return e.error.issues?.[0]?.message ?? e.error.message;
}

const withMsg = (path: string, key: "msg" | "done", text: string) =>
	`${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(text)}`;

function eventFields(f: FormData) {
	return {
		name: str(f, "name"),
		description: str(f, "description"),
		link: str(f, "link"),
		serviceTypeId: str(f, "serviceTypeId") || undefined,
		calendarEventId: str(f, "calendarEventId") || undefined,
		defaultTime: str(f, "defaultTime"),
	};
}

export async function createCheckinEventFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let to: string;
	try {
		const { id } = await _createCheckinEvent(user, eventFields(formData));
		to = withMsg(
			`/checkins/${id}/settings`,
			"done",
			"Event added. Add its headcount groups below.",
		);
	} catch (err) {
		to = withMsg("/checkins/new", "msg", friendly(err));
	}
	revalidatePath("/checkins");
	redirect(to);
}

export async function updateCheckinEventFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	const back = `/checkins/${id}/settings`;
	let to: string;
	try {
		await _updateCheckinEvent(user, { id, ...eventFields(formData) });
		to = withMsg(back, "done", "Saved.");
	} catch (err) {
		to = withMsg(back, "msg", friendly(err));
	}
	revalidatePath("/checkins", "layout");
	redirect(to);
}

export async function archiveCheckinEventFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	const archived = str(formData, "archived") === "1";
	let to: string;
	try {
		await _archiveCheckinEvent(user, { id, archived });
		to = archived
			? withMsg(
					"/checkins",
					"done",
					"Event archived. Its numbers stay in reports.",
				)
			: withMsg(`/checkins/${id}/settings`, "done", "Event is back.");
	} catch (err) {
		to = withMsg(`/checkins/${id}/settings`, "msg", friendly(err));
	}
	revalidatePath("/checkins", "layout");
	redirect(to);
}

export async function addCategoryFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	const back = `/checkins/${eventId}/settings`;
	let to: string;
	try {
		await _addCategory(user, {
			eventId,
			name: str(formData, "name"),
			ageGroup: str(formData, "ageGroup"),
		});
		to = withMsg(back, "done", "Group added.");
	} catch (err) {
		to = withMsg(back, "msg", friendly(err));
	}
	revalidatePath(back);
	redirect(`${to}#groups`);
}

export async function updateCategoryFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const back = `/checkins/${str(formData, "eventId")}/settings`;
	let to: string;
	try {
		await _updateCategory(user, {
			id: str(formData, "id"),
			name: str(formData, "name"),
			ageGroup: str(formData, "ageGroup"),
			color: str(formData, "color"),
			isActive: str(formData, "isActive") !== "0",
		});
		to = withMsg(back, "done", "Saved.");
	} catch (err) {
		to = withMsg(back, "msg", friendly(err));
	}
	revalidatePath(back);
	redirect(`${to}#groups`);
}

export async function moveCategoryFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const back = `/checkins/${str(formData, "eventId")}/settings`;
	let to = `${back}#groups`;
	try {
		await _moveCategory(user, {
			id: str(formData, "id"),
			dir: str(formData, "dir"),
		});
	} catch (err) {
		to = `${withMsg(back, "msg", friendly(err))}#groups`;
	}
	revalidatePath(back);
	redirect(to);
}

export async function setCounterTeamsFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	const back = `/checkins/${eventId}/settings`;
	let to: string;
	try {
		await _setCounterTeams(user, {
			eventId,
			ministryIds: formData
				.getAll("ministryId")
				.filter((v): v is string => typeof v === "string"),
		});
		to = withMsg(back, "done", "Saved who can count.");
	} catch (err) {
		to = withMsg(back, "msg", friendly(err));
	}
	revalidatePath(back);
	redirect(`${to}#counters`);
}

/** Members app or leader app count screen. `back` picks where to land. */
export async function saveHeadcountsFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	const key = str(formData, "key");
	const fromMembers = str(formData, "app") === "my";
	const screen = fromMembers
		? `/my/serving/headcounts/${eventId}/${key}`
		: `/checkins/${eventId}/sessions/${key}`;
	const counts: Record<string, string> = {};
	for (const [k, v] of formData.entries()) {
		if (k.startsWith("count_") && typeof v === "string") counts[k.slice(6)] = v;
	}
	let to: string;
	try {
		const r = await _saveHeadcounts(user, {
			eventId,
			key,
			counts,
			note: formData.has("note") ? str(formData, "note") : undefined,
		});
		const done = `Saved — ${r.total} counted. Thank you!`;
		to = fromMembers
			? withMsg("/my/serving/headcounts", "done", done)
			: withMsg(
					`/checkins/${eventId}/sessions/s_${r.sessionId}`,
					"done",
					"Saved.",
				);
	} catch (err) {
		to = withMsg(screen, "msg", friendly(err));
	}
	revalidatePath("/checkins", "layout");
	revalidatePath("/attendance");
	revalidatePath("/my/serving/headcounts", "layout");
	redirect(to);
}

export async function deleteSessionFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const eventId = str(formData, "eventId");
	let to: string;
	try {
		await _deleteSession(user, { id: str(formData, "id") });
		to = withMsg(`/checkins/${eventId}`, "done", "Removed those numbers.");
	} catch (err) {
		to = withMsg(`/checkins/${eventId}`, "msg", friendly(err));
	}
	revalidatePath("/checkins", "layout");
	revalidatePath("/attendance");
	redirect(to);
}

/** CSV of the table on screen ("summary") or every counted session ("sessions"). */
export async function downloadAttendanceCsvAction(
	query: Record<string, string>,
	kind: "summary" | "sessions",
): Promise<ActionResult<{ csv: string; filename: string }>> {
	try {
		const user = await getCurrentUser();
		const today = await churchToday();
		const params = parseReportParams(
			query,
			today,
			await earliestCountedDay(user),
		);
		const data = await attendanceData(user, params);
		let rows: string[][];
		if (kind === "summary") {
			rows = reportCsvRows(data.report, data.series, data.params.value);
		} else {
			const groups = [
				...new Set(data.sessionRows.flatMap((r) => Object.keys(r.counts))),
			];
			rows = [
				["Date", "Time", "Event", ...groups, "Total"],
				...data.sessionRows.map((r) => [
					r.day,
					r.time,
					r.event,
					...groups.map((g) => (g in r.counts ? String(r.counts[g]) : "")),
					String(r.total),
				]),
			];
		}
		return {
			ok: true,
			data: {
				csv: toCsv(rows),
				filename: `attendance-${kind}-${data.params.from}-to-${data.params.to}.csv`,
			},
		};
	} catch (err) {
		return toActionError(err);
	}
}
