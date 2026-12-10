// Daily group emails (docs/07 § 39), run by Vercel Cron once a day:
// - RSVP reminder N days before an event, to group members with an email.
// - Attendance nudge to the group's leaders after a meeting with no
//   attendance yet (when the group has "Ask leaders to take attendance").
// Each email is sent once (reminder_sent_at / attendance_reminder_sent_at).
// Does nothing until RESEND_API_KEY is set.
import "server-only";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { siteOrigin } from "@/lib/site-origin";
import { getChurchPlace } from "@/modules/calendar/queries";
import { attendanceNudgeDue, reminderDue } from "./events-rules";
import { churchTodayKey } from "./queries";

const SIGN_OFF = "\n\n— Heart City Church";

export async function runGroupReminders(now = new Date()) {
	if (!emailEnabled()) return { reminders: 0, nudges: 0, skipped: "email off" };
	const { timezone } = await getChurchPlace();
	const todayKey = await churchTodayKey(now);
	const origin = await siteOrigin();
	const keyOf = (d: Date) =>
		d.toLocaleDateString("en-CA", { timeZone: timezone });

	// RSVP reminders: events in the next two weeks with a reminder set.
	const soon = await db.groupEvent.findMany({
		where: {
			deletedAt: null,
			canceledAt: null,
			reminderSentAt: null,
			reminderDaysBefore: { not: null },
			startsAt: { gte: now, lte: new Date(now.getTime() + 15 * 86400000) },
			group: { deletedAt: null },
		},
		select: {
			id: true,
			groupId: true,
			name: true,
			startsAt: true,
			location: true,
			askRsvp: true,
			reminderDaysBefore: true,
			group: {
				select: {
					name: true,
					members: {
						where: { status: "active", person: { deletedAt: null } },
						select: { person: { select: { email: true } } },
					},
				},
			},
		},
	});
	let reminders = 0;
	for (const e of soon) {
		if (
			!reminderDue(
				{
					reminderDaysBefore: e.reminderDaysBefore,
					reminderSentAt: null,
					canceled: false,
					startKey: keyOf(e.startsAt),
				},
				todayKey,
			)
		) {
			continue;
		}
		// Claim it first so two runs never double-send.
		const claimed = await db.groupEvent.updateMany({
			where: { id: e.id, reminderSentAt: null },
			data: { reminderSentAt: now },
		});
		if (claimed.count === 0) continue;
		const when = formatInCampusTz(e.startsAt, timezone, "long");
		const link = `${origin}/my/groups/${e.groupId}/events/${e.id}`;
		const emails = new Set(
			e.group.members
				.map((m) => m.person.email)
				.filter((x): x is string => !!x),
		);
		for (const to of emails) {
			await sendEmail({
				to,
				subject: `Reminder: ${e.name} — ${formatInCampusTz(e.startsAt, timezone, "date")}`,
				text: `${e.group.name}: ${e.name}\n${when}${e.location ? `\n${e.location}` : ""}\n\n${e.askRsvp ? "Let your leader know if you're coming" : "See the details"}: ${link}${SIGN_OFF}`,
			});
			reminders += 1;
		}
	}

	// Attendance nudges: meetings that ended in the last week.
	const ended = await db.groupEvent.findMany({
		where: {
			deletedAt: null,
			canceledAt: null,
			attendanceTakenAt: null,
			attendanceReminderSentAt: null,
			endsAt: { lt: now, gte: new Date(now.getTime() - 7 * 86400000) },
			group: { deletedAt: null, attendanceReminder: true },
		},
		select: {
			id: true,
			groupId: true,
			name: true,
			startsAt: true,
			endsAt: true,
			group: {
				select: {
					name: true,
					members: {
						where: {
							role: "leader",
							status: "active",
							person: { deletedAt: null },
						},
						select: { person: { select: { email: true } } },
					},
				},
			},
		},
	});
	let nudges = 0;
	for (const e of ended) {
		if (
			!attendanceNudgeDue(
				{
					groupWantsIt: true,
					attendanceTakenAt: null,
					attendanceReminderSentAt: null,
					canceled: false,
					endsAt: e.endsAt,
				},
				now,
			)
		) {
			continue;
		}
		const claimed = await db.groupEvent.updateMany({
			where: { id: e.id, attendanceReminderSentAt: null },
			data: { attendanceReminderSentAt: now },
		});
		if (claimed.count === 0) continue;
		const link = `${origin}/my/groups/${e.groupId}/events/${e.id}`;
		for (const m of e.group.members) {
			if (!m.person.email) continue;
			await sendEmail({
				to: m.person.email,
				subject: `Take attendance: ${e.group.name}`,
				text: `How did ${e.name} on ${formatInCampusTz(e.startsAt, timezone, "date")} go? Tick who came — it takes a minute:\n${link}${SIGN_OFF}`,
			});
			nudges += 1;
		}
	}
	return { reminders, nudges };
}
