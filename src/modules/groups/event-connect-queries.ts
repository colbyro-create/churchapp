// What a group event is connected to (docs/07 § 112), and what it could be
// connected to. Each part only for people allowed to change it.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import type { Choice, Linked } from "@/modules/connections/queries";
import { eventAccess } from "./event-access";
import { loadGroupResource } from "./queries";

export type GroupEventConnections = {
	eventId: string;
	calendar: Linked | null;
	/** "Pending approval" etc., shown under the calendar card. */
	calendarNote: string | null;
	canPutOnCalendar: boolean;
	canTakeOff: boolean;
	calendars: (Choice & { needsApproval: boolean })[];
	registration: Linked | null;
	/** Registration's state: Draft / Open / Private. */
	registrationNote: string | null;
	manageRegistration: boolean;
	seeRegistrations: boolean;
	registrationChoices: Choice[];
	checkins: Linked[];
	manageCheckins: boolean;
	checkinChoices: Choice[];
};

function dayLabel(d: Date, timezone: string) {
	return d.toLocaleDateString("en-US", {
		timeZone: timezone,
		weekday: "short",
		month: "short",
		day: "numeric",
	});
}

export async function getGroupEventConnections(
	user: AppUser,
	eventId: string,
): Promise<GroupEventConnections | null> {
	const e = await db.groupEvent.findFirst({
		where: { id: eventId, deletedAt: null, group: { deletedAt: null } },
		select: {
			id: true,
			groupId: true,
			calendarEvent: {
				select: {
					id: true,
					name: true,
					startsAt: true,
					deletedAt: true,
					approvalStatus: true,
					visibility: true,
					calendar: { select: { name: true } },
				},
			},
			registration: {
				select: {
					id: true,
					name: true,
					deletedAt: true,
					archivedAt: true,
					publishedAt: true,
					showInApp: true,
				},
			},
			checkinEvents: {
				where: { archivedAt: null },
				orderBy: { name: "asc" },
				select: { id: true, name: true },
			},
		},
	});
	if (!e) return null;
	const loaded = await loadGroupResource(e.groupId);
	if (!loaded) return null;
	const access = await eventAccess(user, loaded.resource);
	if (!access.see && !access.lead) return null;
	const { timezone } = await getChurchPlace();

	const cal =
		e.calendarEvent && !e.calendarEvent.deletedAt ? e.calendarEvent : null;
	const reg =
		e.registration && !e.registration.deletedAt ? e.registration : null;
	const manageRegistration = can(user, "registration.manage");
	const manageCheckins = can(user, "attendance.manage");
	const canPutOnCalendar = !cal && access.lead && can(user, "event.create");

	const [calendars, regChoices, checkinRows] = await Promise.all([
		canPutOnCalendar
			? db.calendar.findMany({
					where: { isActive: true },
					orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
					select: { id: true, name: true, requiresApproval: true },
				})
			: [],
		manageRegistration && !reg
			? db.registration.findMany({
					// Only ones not connected to anything yet (docs/07 § 113).
					where: {
						deletedAt: null,
						archivedAt: null,
						groupEventId: null,
						eventId: null,
					},
					orderBy: { createdAt: "desc" },
					take: 200,
					select: { id: true, name: true, event: { select: { name: true } } },
				})
			: [],
		manageCheckins
			? db.checkinEvent.findMany({
					where: { archivedAt: null },
					orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
					select: { id: true, name: true },
				})
			: [],
	]);
	const linkedCheckins = new Set(e.checkinEvents.map((c) => c.id));

	return {
		eventId: e.id,
		calendar:
			cal && can(user, "calendar.view")
				? {
						id: cal.id,
						name: cal.name,
						href: `/calendar/events/${cal.id}`,
						note: `${cal.calendar?.name ?? "Calendar"} · ${dayLabel(cal.startsAt, timezone)}`,
					}
				: cal
					? {
							id: cal.id,
							name: cal.name,
							href: "#connections",
							note: cal.calendar?.name ?? "On the church calendar",
						}
					: null,
		calendarNote: cal
			? cal.approvalStatus === "pending"
				? "Waiting for approval before it shows on the calendar."
				: cal.visibility === "private"
					? "Private: leaders see it on the calendar; members and the website don't."
					: cal.visibility === "link"
						? "Link only: anyone with its link can see it."
						: "Public: on the members app and website calendar."
			: null,
		canPutOnCalendar,
		canTakeOff: Boolean(cal) && access.lead && can(user, "event.delete"),
		calendars: calendars.map((c) => ({
			id: c.id,
			label: c.requiresApproval ? `${c.name} (needs approval)` : c.name,
			needsApproval: c.requiresApproval,
		})),
		registration:
			reg && can(user, "registration.view")
				? {
						id: reg.id,
						name: reg.name?.trim() || "Registration",
						href: `/registrations/${reg.id}`,
					}
				: null,
		registrationNote: reg
			? reg.archivedAt
				? "Archived."
				: !reg.publishedAt
					? "Private (draft): finish setting it up, then Publish."
					: reg.showInApp
						? "Public: listed in the members app."
						: "Link only: people can sign up from its link."
			: null,
		manageRegistration,
		seeRegistrations: can(user, "registration.view"),
		registrationChoices: regChoices.map((r) => ({
			id: r.id,
			label: r.name?.trim() || r.event?.name || "Registration",
		})),
		checkins: can(user, "attendance.view")
			? e.checkinEvents.map((c) => ({
					id: c.id,
					name: c.name,
					href: `/checkins/${c.id}`,
				}))
			: [],
		manageCheckins,
		checkinChoices: checkinRows
			.filter((c) => !linkedCheckins.has(c.id))
			.map((c) => ({ id: c.id, label: c.name })),
	};
}
