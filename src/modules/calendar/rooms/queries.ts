// Rooms & equipment reads (docs/07 § 30). calendar.view.

import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

export type ResourceRow = {
	id: string;
	name: string;
	kind: "room" | "equipment";
	capacity: number | null;
	notes: string | null;
	isActive: boolean;
};

export async function listResources(
	user: AppUser,
	opts: { includeArchived?: boolean } = {},
): Promise<ResourceRow[]> {
	requirePermission(user, "calendar.view");
	return db.resource.findMany({
		where: opts.includeArchived ? {} : { isActive: true },
		orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
		select: {
			id: true,
			name: true,
			kind: true,
			capacity: true,
			notes: true,
			isActive: true,
		},
	});
}

export async function getResource(
	user: AppUser,
	id: string,
): Promise<ResourceRow | null> {
	requirePermission(user, "calendar.view");
	return db.resource.findUnique({
		where: { id },
		select: {
			id: true,
			name: true,
			kind: true,
			capacity: true,
			notes: true,
			isActive: true,
		},
	});
}

export type RoomBooking = {
	eventId: string;
	name: string;
	startsAt: Date;
	endsAt: Date | null;
	allDay: boolean;
	color: string;
	pending: boolean;
	servicePlanId: string | null;
};

/** Live (not turned-down) bookings of one room in [from, to). */
export async function listRoomBookings(
	user: AppUser,
	resourceId: string,
	from: Date,
	to: Date,
): Promise<RoomBooking[]> {
	requirePermission(user, "calendar.view");
	const rows = await db.eventResource.findMany({
		where: {
			resourceId,
			event: {
				deletedAt: null,
				approvalStatus: { not: "rejected" },
				startsAt: { lt: to },
				OR: [
					{ endsAt: { gt: from } },
					{ endsAt: null, startsAt: { gte: from } },
				],
			},
		},
		select: {
			event: {
				select: {
					id: true,
					name: true,
					startsAt: true,
					endsAt: true,
					allDay: true,
					approvalStatus: true,
					calendar: { select: { color: true } },
					servicePlan: { select: { id: true, deletedAt: true } },
				},
			},
		},
		take: 500,
	});
	return rows
		.map(({ event: e }) => ({
			eventId: e.id,
			name: e.name,
			startsAt: e.startsAt,
			endsAt: e.endsAt,
			allDay: e.allDay,
			color: e.calendar?.color ?? "#0197B2",
			pending: e.approvalStatus === "pending",
			servicePlanId:
				e.servicePlan && !e.servicePlan.deletedAt ? e.servicePlan.id : null,
		}))
		.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}
