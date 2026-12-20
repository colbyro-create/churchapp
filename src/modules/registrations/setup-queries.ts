// The leader app's "Set up" checklist and members-app preview (docs/07
// § 97). registration.manage.

import "server-only";
import { cache } from "react";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { infoEventSelect, liveRegistration, regInfo } from "./info";
import {
	moreStep,
	type SetupFacts,
	type SetupStep,
	setupSteps,
} from "./setup-rules";

export type SetupPreview = {
	name: string;
	dateText: string | null;
	location: string | null;
	imageKey: string | null;
	description: string | null;
	tickets: { name: string; priceCents: number | null }[];
	costCents: number | null;
	draft: boolean;
	isClosed: boolean;
	onCalendar: boolean;
};

export type SetupOverview = {
	id: string;
	steps: SetupStep[];
	/** "More options" (docs/07 § 114), after the numbered steps. */
	more: SetupStep;
	preview: SetupPreview;
	facts: SetupFacts;
	/** People signed up (confirmed or waitlisted). */
	taken: number;
	showInApp: boolean;
	guestsAllowed: boolean;
	featured: boolean;
	eventId: string | null;
};

/** "Sat, Jan 16 · 9:00 AM", "Jun 14 – Jun 18", or null. */
export function dateLine(
	i: { startsAt: Date | null; endsAt: Date | null; allDay: boolean },
	tz: string,
): string | null {
	if (!i.startsAt) return null;
	const day = (d: Date) =>
		new Intl.DateTimeFormat("en-US", {
			timeZone: tz,
			weekday: "short",
			month: "short",
			day: "numeric",
		}).format(d);
	const start = day(i.startsAt);
	const end = i.endsAt ? day(i.endsAt) : start;
	if (end !== start) return `${start} – ${end}`;
	if (i.allDay) return start;
	return `${start} · ${formatInCampusTz(i.startsAt, tz, "time")}`;
}

/** Cached per request: the Set up layout and the Publish page both read it. */
export const getSetupOverview = cache(async function getSetupOverview(
	user: AppUser,
	id: string,
): Promise<SetupOverview | null> {
	requirePermission(user, "registration.manage");
	const r = await db.registration.findFirst({
		where: { id, ...liveRegistration },
		include: {
			event: { select: infoEventSelect },
			selectionTypes: {
				where: { isActive: true },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
				select: { name: true, priceCents: true },
			},
			questions: { where: { isActive: true }, select: { scope: true } },
			_count: {
				select: {
					addOns: { where: { isActive: true } },
					discounts: { where: { isActive: true } },
					agreements: { where: { isActive: true } },
					reminders: true,
					assignmentTypes: true,
					registrants: {
						where: { status: { in: ["confirmed", "waitlisted"] } },
					},
				},
			},
		},
	});
	if (!r) return null;
	const info = regInfo(r);
	const { timezone } = await getChurchPlace();
	const dateText = dateLine(info, timezone);
	const facts: SetupFacts = {
		name: info.name,
		hasDescription: Boolean(info.description?.trim()),
		eventName: r.event ? r.event.name : null,
		dateText,
		capacity: r.capacity,
		costCents: r.costCents,
		types: r.selectionTypes,
		addOns: r._count.addOns,
		discounts: r._count.discounts,
		attendeeQuestions: r.questions.filter((q) => q.scope !== "registration")
			.length,
		registrationQuestions: r.questions.filter((q) => q.scope === "registration")
			.length,
		forms: r._count.agreements,
		assignmentTypes: r._count.assignmentTypes,
		hasConfirmation: Boolean(r.confirmationMessage?.trim()),
		reminders: r._count.reminders,
		hasAutomations: Boolean(r.confirmTagId || r.alertEmails?.trim()),
		scholarships: r.scholarshipsEnabled,
		requiresApproval: r.requiresApproval,
		checkinConnected: Boolean(r.checkinEventId),
		draft: info.draft,
		isClosed: r.isClosed,
	};
	return {
		id: r.id,
		steps: setupSteps(facts),
		more: moreStep(facts),
		facts,
		taken: r._count.registrants,
		showInApp: r.showInApp,
		guestsAllowed: r.guestsAllowed,
		featured: r.featured,
		eventId: r.eventId,
		preview: {
			name: info.name,
			dateText,
			location: info.location,
			imageKey: info.imageKey,
			description: info.description,
			tickets: r.selectionTypes,
			costCents: r.costCents,
			draft: info.draft,
			isClosed: r.isClosed,
			onCalendar: Boolean(r.eventId),
		},
	};
});
