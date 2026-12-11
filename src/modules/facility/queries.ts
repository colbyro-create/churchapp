// Facility request reads (docs/07 § 52). Reviewers only (facility.review).

import "server-only";
import type { FacilityRequestStatus } from "@prisma/client";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { planOccurrences } from "@/modules/calendar/occurrences";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	describeConflict,
	roomConflicts,
} from "@/modules/calendar/rooms/check";
import { toEventForm } from "./rules";

export type FacilityRow = {
	id: string;
	status: FacilityRequestStatus;
	name: string;
	organization: string | null;
	eventName: string;
	startDate: string;
	endDate: string | null;
	startTime: string;
	endTime: string;
	createdAt: Date;
};

const rowSelect = {
	id: true,
	status: true,
	name: true,
	organization: true,
	eventName: true,
	startDate: true,
	endDate: true,
	startTime: true,
	endTime: true,
	createdAt: true,
} as const;

export async function listFacilityRequests(
	user: AppUser,
	status: FacilityRequestStatus,
): Promise<FacilityRow[]> {
	requirePermission(user, "facility.review");
	return db.facilityRequest.findMany({
		where: { status },
		orderBy:
			status === "pending"
				? [{ startDate: "asc" }, { startTime: "asc" }]
				: [{ decidedAt: "desc" }],
		take: 200,
		select: rowSelect,
	});
}

export async function countPendingFacilityRequests(
	user: AppUser,
): Promise<number> {
	requirePermission(user, "facility.review");
	return db.facilityRequest.count({ where: { status: "pending" } });
}

export async function getFacilityRequest(user: AppUser, id: string) {
	requirePermission(user, "facility.review");
	const r = await db.facilityRequest.findUnique({
		where: { id },
		include: {
			decidedBy: { select: { firstName: true, lastName: true, email: true } },
			event: { select: { id: true, deletedAt: true } },
		},
	});
	if (!r) return null;
	const { timezone } = await getChurchPlace();
	// Rooms already booked then (only worth checking while it's pending).
	let conflicts: string[] = [];
	if (r.status === "pending" && r.resourceIds.length) {
		const plan = planOccurrences(
			toEventForm(r, {
				name: r.eventName,
				calendarId: "-",
				isPublic: false,
				resourceIds: r.resourceIds,
				allowConflicts: true,
			}),
			timezone,
		);
		if ("timings" in plan) {
			conflicts = (await roomConflicts(plan.timings, r.resourceIds)).map((c) =>
				describeConflict(c, timezone),
			);
		}
	}
	return { ...r, conflicts };
}

/**
 * Rooms people can ask for on the public form: active rooms only (not
 * equipment), names only. Public — no sign-in.
 */
export async function listBookableRooms(): Promise<
	{ id: string; name: string; capacity: number | null }[]
> {
	return db.resource.findMany({
		where: { isActive: true, kind: "room" },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select: { id: true, name: true, capacity: true },
	});
}
