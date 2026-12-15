// Weekly staff email (docs/07 § 102): Monday mornings, from the daily cron,
// to every admin and staff account. Once a week (staff_digests). Off until
// RESEND_API_KEY is set.

import "server-only";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	isProtectedMinor,
	shortYmd,
	unplannedSundays,
} from "@/modules/dashboard/dates";
import { displayName } from "@/modules/people/display";
import { type DigestData, digestEmail, digestWeek } from "./rules";

const DAY = 86_400_000;
const NAMES = 10;

export async function collectDigest(
	now: Date,
	timezone: string,
): Promise<DigestData> {
	const since = new Date(now.getTime() - 7 * DAY);
	const weekEnd = new Date(now.getTime() + 7 * DAY);
	const [
		people,
		plans,
		later,
		registrants,
		prayer,
		forms,
		approvals,
		facility,
		overdueTasks,
	] = await Promise.all([
		db.person.findMany({
			where: { deletedAt: null, mergedIntoId: null, createdAt: { gte: since } },
			orderBy: { createdAt: "desc" },
			select: {
				firstName: true,
				nickname: true,
				lastName: true,
				birthdate: true,
			},
		}),
		db.servicePlan.findMany({
			where: {
				deletedAt: null,
				event: { deletedAt: null, startsAt: { gte: now, lt: weekEnd } },
			},
			orderBy: { event: { startsAt: "asc" } },
			select: {
				title: true,
				event: { select: { startsAt: true } },
				assignments: {
					where: { person: { deletedAt: null } },
					select: { status: true },
				},
			},
		}),
		db.servicePlan.findMany({
			where: {
				deletedAt: null,
				event: {
					deletedAt: null,
					startsAt: {
						gte: new Date(now.getTime() - DAY),
						lte: new Date(now.getTime() + 29 * DAY),
					},
				},
			},
			select: { event: { select: { startsAt: true } } },
		}),
		db.registrant.groupBy({
			by: ["registrationId"],
			where: { createdAt: { gte: since } },
			_count: { _all: true },
		}),
		db.prayerRequest.count({ where: { archivedAt: null, prayedAt: null } }),
		db.formSubmission.count({
			where: { status: "new", form: { deletedAt: null } },
		}),
		db.event.count({
			where: {
				deletedAt: null,
				approvalStatus: "pending",
				startsAt: { gte: new Date(now.getTime() - DAY) },
			},
		}),
		db.facilityRequest.count({ where: { status: "pending" } }),
		db.workflowCard.count({ where: { status: "active", dueAt: { lt: now } } }),
	]);

	const adults = people.filter((p) => !isProtectedMinor(p.birthdate, now));
	const regs = registrants.length
		? await db.registration.findMany({
				where: { id: { in: registrants.map((r) => r.registrationId) } },
				select: { id: true, name: true, event: { select: { name: true } } },
			})
		: [];
	const regName = new Map(
		regs.map((r) => [r.id, r.name ?? r.event?.name ?? "Sign-up"]),
	);

	return {
		newPeople: {
			adults: adults.slice(0, NAMES).map((p) => displayName(p)),
			adultCount: adults.length,
			children: people.length - adults.length,
		},
		plans: plans.map((p) => ({
			title: p.title,
			when: p.event.startsAt.toLocaleString("en-US", {
				weekday: "short",
				month: "short",
				day: "numeric",
				hour: "numeric",
				minute: "2-digit",
				timeZone: timezone,
			}),
			people: p.assignments.length,
			waiting: p.assignments.filter((a) => a.status === "unconfirmed").length,
			declined: p.assignments.filter((a) => a.status === "declined").length,
		})),
		unplannedSundays: unplannedSundays(
			later.map((p) => p.event.startsAt),
			now,
			timezone,
			4,
		).map(shortYmd),
		signups: registrants
			.map((r) => ({
				name: regName.get(r.registrationId) ?? "Sign-up",
				count: r._count._all,
			}))
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
			.slice(0, 8),
		waiting: { prayer, forms, approvals, facility, overdueTasks },
	};
}

/** Daily cron calls this; it sends only on Monday, once per week. */
export async function runStaffDigest({
	origin,
	now = new Date(),
}: {
	origin: string;
	now?: Date;
}): Promise<{ staffDigest: number }> {
	if (!emailEnabled()) return { staffDigest: 0 };
	const { timezone } = await getChurchPlace();
	const { weekKey, isMonday } = digestWeek(now, timezone);
	if (!isMonday) return { staffDigest: 0 };
	// Claim the week first so two runs can't both send.
	const claimed = await db.staffDigest
		.create({ data: { weekKey } })
		.then(() => true)
		.catch(() => false);
	if (!claimed) return { staffDigest: 0 };

	const staff = await db.user.findMany({
		where: { deletedAt: null, role: { in: ["admin", "staff"] } },
		select: { email: true },
	});
	if (!staff.length) return { staffDigest: 0 };
	const { subject, text } = digestEmail(
		await collectDigest(now, timezone),
		origin,
	);
	let sent = 0;
	for (const u of staff) {
		if (await sendEmail({ to: u.email, subject, text })) sent++;
	}
	await db.staffDigest.update({
		where: { weekKey },
		data: { recipients: sent },
	});
	return { staffDigest: sent };
}
