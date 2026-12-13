// Registration automations (docs/07 § 58):
// - Tag on confirm: everyone confirmed gets the registration's tag; it comes
//   off when they cancel (only tags this registration gave — tags given by
//   hand or by a group are never touched).
// - Staff alert: an email to the listed addresses for each new sign-up.
// - Reminders: emails N days before the event to everyone confirmed, sent
//   once by the daily cron.
// Emails go out after the response and never fail the action.

import "server-only";
import type { Prisma } from "@prisma/client";
import { after } from "next/server";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { siteOrigin } from "@/lib/site-origin";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { churchTodayKey } from "@/modules/groups/queries";
import {
	parseAlertEmails,
	registrationReminderDue,
	staffAlertEmail,
	uniqueEmails,
} from "./extras-rules";
import { infoEventSelect, ownSelect, regInfo } from "./info";

type Tx = Prisma.TransactionClient;

// ─── Tag on confirm ────────────────────────────────────────────────────────

export async function applyConfirmTag(
	tx: Tx,
	registrationId: string,
	personIds: ReadonlyArray<string>,
	userId: string | null,
): Promise<number> {
	if (!personIds.length) return 0;
	const r = await tx.registration.findUnique({
		where: { id: registrationId },
		select: { confirmTag: { select: { id: true, isActive: true } } },
	});
	const tag = r?.confirmTag;
	if (!tag?.isActive) return 0;
	const res = await tx.personTag.createMany({
		data: personIds.map((personId) => ({
			personId,
			tagId: tag.id,
			sourceRegistrationId: registrationId,
			createdByUserId: userId,
		})),
		skipDuplicates: true,
	});
	return res.count;
}

/** Take off the tag this registration gave these people. */
export async function releaseConfirmTag(
	tx: Tx,
	registrationId: string,
	personIds: ReadonlyArray<string>,
): Promise<number> {
	if (!personIds.length) return 0;
	const res = await tx.personTag.deleteMany({
		where: {
			sourceRegistrationId: registrationId,
			personId: { in: [...personIds] },
		},
	});
	return res.count;
}

// ─── Staff alert ───────────────────────────────────────────────────────────

export async function alertStaff(
	registrationId: string,
	submissionId: string,
	now = new Date(),
) {
	if (!emailEnabled()) return;
	const r = await db.registration.findUnique({
		where: { id: registrationId },
		select: {
			alertEmails: true,
			name: true,
			event: { select: { name: true } },
		},
	});
	const parsed = parseAlertEmails(r?.alertEmails ?? "");
	if (!r || !parsed.ok || !parsed.emails.length) return;
	const s = await db.registrationSubmission.findUnique({
		where: { id: submissionId },
		select: {
			number: true,
			contactPerson: {
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					birthdate: true,
				},
			},
			registrants: {
				select: { status: true, person: { select: { birthdate: true } } },
			},
		},
	});
	if (!s) return;
	const children = s.registrants.filter((x) =>
		isProtectedMinor(x.person.birthdate, now),
	).length;
	const c = s.contactPerson;
	const m = staffAlertEmail({
		eventName: r.name?.trim() || r.event?.name || "Registration",
		number: s.number,
		contactName:
			c && !isProtectedMinor(c.birthdate, now)
				? `${c.nickname || c.firstName} ${c.lastName}`
				: null,
		adults: s.registrants.length - children,
		children,
		waitlisted: s.registrants.filter((x) => x.status === "waitlisted").length,
		link: `${await siteOrigin()}/registrations/${registrationId}/submissions/${submissionId}`,
	});
	for (const to of parsed.emails) after(() => sendEmail({ to, ...m }));
}

// ─── Contacts (reminders, email everyone) ──────────────────────────────────

/**
 * Who to write to for these registrants: each registration's contact (the
 * person who filled it in), or the account that signed them up.
 */
export async function contactEmails(
	registrationId: string,
	statuses: ReadonlyArray<"confirmed" | "waitlisted">,
): Promise<string[]> {
	const subs = await db.registrationSubmission.findMany({
		where: {
			registrationId,
			registrants: { some: { status: { in: [...statuses] } } },
		},
		select: {
			contactPerson: { select: { email: true, deletedAt: true } },
			signedUpBy: { select: { email: true, deletedAt: true } },
		},
	});
	return uniqueEmails(
		subs.map((s) =>
			s.contactPerson?.email && !s.contactPerson.deletedAt
				? s.contactPerson.email
				: s.signedUpBy && !s.signedUpBy.deletedAt
					? s.signedUpBy.email
					: null,
		),
	);
}

// ─── Reminders (daily cron) ────────────────────────────────────────────────

export async function runRegistrationReminders(now = new Date()) {
	if (!emailEnabled()) return { reminders: 0, emails: 0 };
	const { timezone } = await getChurchPlace();
	const todayKey = await churchTodayKey(now);
	const origin = await siteOrigin();
	const keyOf = (d: Date) =>
		d.toLocaleDateString("en-CA", { timeZone: timezone });
	const soon = { gt: now, lte: new Date(now.getTime() + 32 * 86400000) };
	const due = await db.registrationReminder.findMany({
		where: {
			sentAt: null,
			registration: {
				deletedAt: null,
				// Connected: the event's date. On its own: its own date
				// (docs/07 § 79); no date → no reminders.
				OR: [
					{ event: { deletedAt: null, startsAt: soon } },
					{ eventId: null, startsAt: soon },
				],
			},
		},
		select: {
			id: true,
			daysBefore: true,
			sentAt: true,
			message: true,
			registrationId: true,
			registration: {
				select: {
					instructions: true,
					...ownSelect,
					event: { select: infoEventSelect },
				},
			},
		},
	});
	let reminders = 0;
	let emails = 0;
	for (const r of due) {
		const info = regInfo(r.registration);
		const startsAt = info.startsAt;
		if (!startsAt) continue;
		const e = { ...info, startsAt };
		if (
			!registrationReminderDue(
				r,
				{ startKey: keyOf(e.startsAt), startsAt: e.startsAt },
				todayKey,
				now,
			)
		) {
			continue;
		}
		// Claim it first so two runs never send twice.
		const claimed = await db.registrationReminder.updateMany({
			where: { id: r.id, sentAt: null },
			data: { sentAt: now },
		});
		if (!claimed.count) continue;
		const to = await contactEmails(r.registrationId, ["confirmed"]);
		const day = e.startsAt.toLocaleDateString("en-US", {
			timeZone: timezone,
			weekday: "long",
			month: "long",
			day: "numeric",
		});
		const text = [
			`This is a reminder that you're registered for ${e.name}.`,
			`When: ${day} · ${describeTiming(e, timezone)}`,
			e.location ? `Where: ${e.location}` : null,
			r.message ? `\n${r.message}` : null,
			r.registration.instructions ? `\n${r.registration.instructions}` : null,
			`\nSee your registration: ${origin}/my/signups/${r.registrationId}`,
			"\n— Heart City Church",
		]
			.filter(Boolean)
			.join("\n");
		for (const addr of to) {
			await sendEmail({ to: addr, subject: `Reminder: ${e.name}`, text });
		}
		await db.registrationReminder.update({
			where: { id: r.id },
			data: { sentCount: to.length },
		});
		reminders++;
		emails += to.length;
	}
	return { reminders, emails };
}
