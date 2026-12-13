// Facility (building use) requests: pure rules (docs/07 § 52). No database.

import type { EventForm } from "@/modules/calendar/schema";
import type { PushPayload } from "@/modules/notifications/payload";

/** Requests one email address may send in a day (stops repeats and spam). */
export const FACILITY_DAILY_LIMIT_PER_EMAIL = 3;
/** Requests the whole form takes in an hour, from everyone together. */
export const FACILITY_HOURLY_LIMIT = 30;
export const FACILITY_INBOX_PATH = "/calendar/requests";

export type RequestTiming = {
	startDate: string;
	endDate: string | null;
	startTime: string;
	endTime: string;
};

/** Problem with the dates/times as typed, or null when they make sense. */
export function timingProblem(
	t: RequestTiming,
	todayKey: string,
): { field: keyof RequestTiming; message: string } | null {
	if (t.startDate < todayKey) {
		return { field: "startDate", message: "Pick a date that hasn't passed." };
	}
	const end = t.endDate ?? t.startDate;
	if (end < t.startDate) {
		return {
			field: "endDate",
			message: "The last day has to be on or after the first.",
		};
	}
	if (end === t.startDate && t.endTime <= t.startTime) {
		return {
			field: "endTime",
			message: "The end time has to be after the start.",
		};
	}
	const [y] = todayKey.split("-").map(Number);
	if (t.startDate > `${(y ?? 2026) + 2}${todayKey.slice(4)}`) {
		return {
			field: "startDate",
			message: "Pick a date within the next two years.",
		};
	}
	return null;
}

/** "6:30 PM" from "18:30". */
export function clock(hhmm: string): string {
	const [h = 0, m = 0] = hhmm.split(":").map(Number);
	const suffix = h >= 12 ? "PM" : "AM";
	const hour = h % 12 === 0 ? 12 : h % 12;
	return `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** "Sat, Jan 10, 2027" from "2027-01-10". */
export function longDate(ymd: string): string {
	const d = new Date(`${ymd}T12:00:00Z`);
	return d.toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
		year: "numeric",
		timeZone: "UTC",
	});
}

/** "Sat, Jan 10, 2027 · 6:00 PM – 9:00 PM" (or across days). */
export function describeWhen(t: RequestTiming): string {
	if (!t.endDate || t.endDate === t.startDate) {
		return `${longDate(t.startDate)} · ${clock(t.startTime)} – ${clock(t.endTime)}`;
	}
	return `${longDate(t.startDate)}, ${clock(t.startTime)} – ${longDate(t.endDate)}, ${clock(t.endTime)}`;
}

/** The calendar event an approval makes. Private unless they pick public. */
export function toEventForm(
	r: RequestTiming & { description: string | null },
	choice: {
		name: string;
		calendarId: string;
		isPublic: boolean;
		resourceIds: string[];
		allowConflicts: boolean;
	},
): EventForm {
	return {
		name: choice.name,
		calendarId: choice.calendarId,
		allDay: false,
		startDate: r.startDate,
		startTime: r.startTime,
		endDate: r.endDate ?? r.startDate,
		endTime: r.endTime,
		location: undefined,
		description: r.description ?? undefined,
		repeat: "none",
		days: [],
		ends: "until",
		until: undefined,
		count: undefined,
		resourceIds: choice.resourceIds,
		allowConflicts: choice.allowConflicts,
		hideFromPublic: !choice.isPublic,
		featured: false,
	};
}

type Summary = RequestTiming & { name: string; eventName: string };

/** Sent to the person right after they send the form. */
export function receivedEmail(r: Summary): { subject: string; text: string } {
	return {
		subject: `We got your request: ${r.eventName}`,
		text: [
			`Hi ${r.name},`,
			"",
			"Thanks for asking to use Heart City Church. We received your request:",
			"",
			`${r.eventName}`,
			describeWhen(r),
			"",
			"Our staff will look it over and email you when it's approved or if we have questions.",
			"",
			"Heart City Church",
		].join("\n"),
	};
}

export function decisionEmail(
	r: Summary,
	approved: boolean,
	note: string | null,
): { subject: string; text: string } {
	const lines = approved
		? [
				`Good news — your request to use Heart City Church is approved:`,
				"",
				r.eventName,
				describeWhen(r),
			]
		: [
				"Thanks for asking to use Heart City Church. We're not able to approve this request:",
				"",
				r.eventName,
				describeWhen(r),
			];
	return {
		subject: approved
			? `Approved: ${r.eventName}`
			: `About your request: ${r.eventName}`,
		text: [
			`Hi ${r.name},`,
			"",
			...lines,
			...(note ? ["", note] : []),
			"",
			"Questions? Reply to this email or call the church office.",
			"",
			"Heart City Church",
		].join("\n"),
	};
}

/** Alert for staff who approve: who and when (details are in the app). */
export function staffAlert(
	r: Summary,
	origin: string,
): { email: { subject: string; text: string }; push: PushPayload } {
	const when = describeWhen(r);
	return {
		email: {
			subject: `Facility request: ${r.eventName}`,
			text: [
				`${r.name} asked to use the building:`,
				"",
				r.eventName,
				when,
				"",
				"Review it here:",
				`${origin}${FACILITY_INBOX_PATH}`,
			].join("\n"),
		},
		push: {
			title: "New facility request",
			body: `${r.eventName} — ${when}`,
			url: FACILITY_INBOX_PATH,
			tag: "facility",
		},
	};
}
