// Facility (building use) requests (docs/07 § 52).
//
// - Send: the public form at /rent — no sign-in, like the sign-in page.
//   Guarded instead by a hidden trap field, 3 requests per email a day and
//   30 an hour overall, and full validation.
// - Approve: facility.review (same people as event.approve). Makes the
//   calendar event through _createEvent (rooms checked; "book anyway" to
//   override), private unless they choose public. Audited.
// - Decline: facility.review, with an optional note to the requester. Audited.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import { type AppUser, getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { _createEvent } from "@/modules/calendar/actions";
import { checkResourceIds } from "@/modules/calendar/rooms/check";
import { later } from "@/modules/groups/automations";
import { churchTodayKey } from "@/modules/groups/queries";
import { sendFacilityDecision, sendFacilityReceived } from "./notify";
import {
	FACILITY_DAILY_LIMIT_PER_EMAIL,
	FACILITY_HOURLY_LIMIT,
	timingProblem,
	toEventForm,
} from "./rules";
import { approveSchema, declineSchema, facilityRequestSchema } from "./schema";

const HOUR = 3600 * 1000;

/** Public: save a request. Returns its id. */
export async function _submitFacilityRequest(
	input: unknown,
	now = new Date(),
): Promise<{ id: string }> {
	const f = facilityRequestSchema.parse(input);
	const problem = timingProblem(
		{
			startDate: f.startDate,
			endDate: f.endDate ?? null,
			startTime: f.startTime,
			endTime: f.endTime,
		},
		await churchTodayKey(now),
	);
	if (problem) {
		throw new ValidationError(problem.message, [
			{ path: [problem.field], message: problem.message },
		]);
	}
	const [byEmail, overall] = await Promise.all([
		db.facilityRequest.count({
			where: {
				email: f.email,
				createdAt: { gte: new Date(now.getTime() - 24 * HOUR) },
			},
		}),
		db.facilityRequest.count({
			where: { createdAt: { gte: new Date(now.getTime() - HOUR) } },
		}),
	]);
	if (
		byEmail >= FACILITY_DAILY_LIMIT_PER_EMAIL ||
		overall >= FACILITY_HOURLY_LIMIT
	) {
		throw new ConflictError(
			"We've received several requests already. Please try again tomorrow or call the church office.",
		);
	}
	const resourceIds = await checkResourceIds(f.resourceIds);
	const row = await db.facilityRequest.create({
		data: {
			name: f.name,
			email: f.email,
			phone: f.phone,
			organization: f.organization ?? null,
			eventName: f.eventName,
			description: f.description ?? null,
			expectedCount: f.expectedCount ?? null,
			startDate: f.startDate,
			endDate: f.endDate && f.endDate !== f.startDate ? f.endDate : null,
			startTime: f.startTime,
			endTime: f.endTime,
			resourceIds,
			notes: f.notes ?? null,
		},
		select: { id: true },
	});
	return row;
}

async function loadPending(id: string) {
	const r = await db.facilityRequest.findUnique({ where: { id } });
	if (!r) throw new NotFoundError("FacilityRequest", id);
	if (r.status !== "pending") {
		throw new ConflictError("Someone already decided this request.");
	}
	return r;
}

export async function _approveFacilityRequest(
	user: AppUser,
	input: unknown,
): Promise<{ eventId: string }> {
	const c = approveSchema.parse(input);
	requirePermission(user, "facility.review");
	const r = await loadPending(c.id);
	const { id: eventId } = await _createEvent(
		user,
		toEventForm(r, {
			name: c.eventName,
			calendarId: c.calendarId,
			isPublic: c.isPublic,
			resourceIds: c.resourceIds,
			allowConflicts: c.allowConflicts,
		}),
	);
	const done = await db.facilityRequest.updateMany({
		where: { id: c.id, status: "pending" },
		data: {
			status: "approved",
			eventId,
			decidedByUserId: user.id,
			decidedAt: new Date(),
			decisionNote: c.note ?? null,
		},
	});
	if (done.count === 0) {
		// Someone else decided it at the same moment: undo our event.
		await db.event.update({
			where: { id: eventId },
			data: { deletedAt: new Date() },
		});
		throw new ConflictError("Someone already decided this request.");
	}
	await audit({
		actorUserId: user.id,
		action: "facility.approved",
		entityType: "FacilityRequest",
		entityId: c.id,
		metadata: { eventId, public: c.isPublic, calendarId: c.calendarId },
	});
	return { eventId };
}

export async function _declineFacilityRequest(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const c = declineSchema.parse(input);
	requirePermission(user, "facility.review");
	await loadPending(c.id);
	const done = await db.facilityRequest.updateMany({
		where: { id: c.id, status: "pending" },
		data: {
			status: "declined",
			decidedByUserId: user.id,
			decidedAt: new Date(),
			decisionNote: c.note ?? null,
		},
	});
	if (done.count === 0) {
		throw new ConflictError("Someone already decided this request.");
	}
	await audit({
		actorUserId: user.id,
		action: "facility.declined",
		entityType: "FacilityRequest",
		entityId: c.id,
	});
}

// ─── Form actions ──────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

export type FacilityFormState = {
	error?: string;
	field?: string;
	attempt: number;
	sentTo?: string;
};

export async function submitFacilityFormAction(
	prev: FacilityFormState,
	formData: FormData,
): Promise<FacilityFormState> {
	const attempt = prev.attempt + 1;
	// Trap field people never see; bots fill it in. Pretend it worked.
	if (str(formData, "website"))
		return { attempt, sentTo: str(formData, "email") };
	try {
		const { id } = await _submitFacilityRequest({
			name: str(formData, "name"),
			email: str(formData, "email"),
			phone: str(formData, "phone"),
			organization: str(formData, "organization"),
			eventName: str(formData, "eventName"),
			description: str(formData, "description"),
			expectedCount: str(formData, "expectedCount"),
			startDate: str(formData, "startDate"),
			endDate: str(formData, "endDate"),
			startTime: str(formData, "startTime"),
			endTime: str(formData, "endTime"),
			resourceIds: formData.getAll("resourceId").map(String),
			notes: str(formData, "notes"),
		});
		later((origin) => sendFacilityReceived(id, origin));
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "UNKNOWN" || e.error.code === "FORBIDDEN") throw err;
		const issue = e.error.issues?.[0];
		return {
			attempt,
			error: issue?.message ?? e.error.message,
			field: issue ? String(issue.path[0] ?? "") : undefined,
		};
	}
	revalidatePath("/calendar", "layout");
	return { attempt, sentTo: str(formData, "email").trim() };
}

function backWith(id: string, msg: string | null): never {
	const to = `/calendar/requests/${encodeURIComponent(id)}`;
	redirect(msg ? `${to}?msg=${encodeURIComponent(msg)}` : to);
}

export async function approveFacilityFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	let msg: string | null = null;
	try {
		await _approveFacilityRequest(user, {
			id,
			calendarId: str(formData, "calendarId"),
			eventName: str(formData, "eventName"),
			isPublic: formData.get("isPublic") === "on",
			resourceIds: formData.getAll("resourceId").map(String),
			allowConflicts: formData.get("allowConflicts") === "on",
			note: str(formData, "note"),
		});
		later(() => sendFacilityDecision(id));
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "UNKNOWN" || e.error.code === "FORBIDDEN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/calendar", "layout");
	revalidatePath("/", "page");
	backWith(id, msg);
}

export async function declineFacilityFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	let msg: string | null = null;
	try {
		await _declineFacilityRequest(user, { id, note: str(formData, "note") });
		later(() => sendFacilityDecision(id));
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "UNKNOWN" || e.error.code === "FORBIDDEN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/calendar", "layout");
	revalidatePath("/", "page");
	backWith(id, msg);
}
