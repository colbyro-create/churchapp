// Sending church emails (docs/07 § 67): list emails in batches of 100, and
// the daily birthday / anniversary greetings. Called from after() and the
// daily cron — never from a page.
import "server-only";
import type { GreetingKind } from "@prisma/client";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail, sendEmailBatch } from "@/lib/email/send";
import { churchTodayKey } from "@/modules/groups/queries";
import {
	anniversaryYears,
	BATCH_SIZE,
	cleanEmail,
	emailFooter,
	fillEmail,
	GREETING_DEFAULTS,
	greetable,
	isOnDay,
	joinNames,
	matchingDays,
	parseDayKey,
} from "./rules";
import { emailTokens, stopLink } from "./tokens";

// ─── Emails to a list ──────────────────────────────────────────────────────

/** Send every waiting address on one list email. */
export async function deliverListEmail(
	listEmailId: string,
	origin: string,
): Promise<{ sent: number; failed: number }> {
	const email = await db.listEmail.findUnique({
		where: { id: listEmailId },
		select: { id: true, subject: true, body: true },
	});
	if (!email) return { sent: 0, failed: 0 };
	let sent = 0;
	let failed = 0;
	for (;;) {
		const batch = await db.listEmailRecipient.findMany({
			where: { listEmailId, status: "pending" },
			orderBy: { id: "asc" },
			take: BATCH_SIZE,
			select: {
				id: true,
				email: true,
				names: true,
				personId: true,
				person: { select: { emailOptOutAt: true } },
			},
		});
		if (!batch.length) break;
		// Someone may have turned emails off since this was queued.
		const optedOut = batch.filter((r) => r.person?.emailOptOutAt);
		const go = batch.filter((r) => !r.person?.emailOptOutAt);
		if (optedOut.length) {
			await db.listEmailRecipient.updateMany({
				where: { id: { in: optedOut.map((r) => r.id) } },
				data: { status: "failed" },
			});
			failed += optedOut.length;
		}
		if (go.length) {
			const tokens = await emailTokens(
				go.map((r) => r.personId).filter((x): x is string => !!x),
			);
			const ok = await sendEmailBatch(
				go.map((r) => {
					const token = r.personId ? tokens.get(r.personId) : undefined;
					return {
						to: r.email,
						subject: fillEmail(email.subject, { firstName: r.names }),
						text:
							fillEmail(email.body, { firstName: r.names }) +
							(token
								? emailFooter(stopLink(origin, token))
								: "\n\n— Heart City Church"),
					};
				}),
			);
			await db.listEmailRecipient.updateMany({
				where: { id: { in: go.map((r) => r.id) } },
				data: ok
					? { status: "sent", sentAt: new Date() }
					: { status: "failed" },
			});
			if (ok) sent += go.length;
			else failed += go.length;
		}
	}
	await db.listEmail.update({
		where: { id: listEmailId },
		data: { finishedAt: new Date() },
	});
	return { sent, failed };
}

/**
 * Daily safety net: finish list emails whose after() job never ran (a
 * deploy or timeout mid-send). Only ones queued over 15 minutes ago.
 */
export async function runPendingListEmails({
	origin,
	now = new Date(),
}: {
	origin: string;
	now?: Date;
}): Promise<number> {
	if (!emailEnabled()) return 0;
	const stuck = await db.listEmail.findMany({
		where: {
			finishedAt: null,
			createdAt: { lt: new Date(now.getTime() - 15 * 60_000) },
		},
		select: { id: true },
		take: 20,
	});
	let sent = 0;
	for (const e of stuck) sent += (await deliverListEmail(e.id, origin)).sent;
	return sent;
}

// ─── Birthday + anniversary greetings ──────────────────────────────────────

/** The saved greeting, or the starting words (off) if never saved. */
export async function loadGreeting(kind: GreetingKind) {
	const row = await db.greeting.findUnique({ where: { kind } });
	const d = GREETING_DEFAULTS[kind];
	return row ?? { kind, enabled: false, subject: d.subject, body: d.body };
}

type Candidate = {
	id: string;
	first_name: string;
	nickname: string | null;
	email: string;
	birthdate: Date | null;
	anniversary: Date | null;
};

async function candidates(
	kind: GreetingKind,
	todayKey: string,
): Promise<Candidate[]> {
	const days = matchingDays(todayKey);
	const months = days.map((d) => d.month);
	const dayNums = days.map((d) => d.day);
	const rows =
		kind === "birthday"
			? await db.$queryRaw<Candidate[]>`
				SELECT id, first_name, nickname, email, birthdate, anniversary
				FROM people
				WHERE deleted_at IS NULL AND email_opt_out_at IS NULL
				  AND email IS NOT NULL AND email <> ''
				  AND birthdate IS NOT NULL
				  AND EXTRACT(MONTH FROM birthdate) = ANY(${months})
				  AND EXTRACT(DAY FROM birthdate) = ANY(${dayNums})
				ORDER BY id`
			: await db.$queryRaw<Candidate[]>`
				SELECT id, first_name, nickname, email, birthdate, anniversary
				FROM people
				WHERE deleted_at IS NULL AND email_opt_out_at IS NULL
				  AND email IS NOT NULL AND email <> ''
				  AND anniversary IS NOT NULL
				  AND EXTRACT(MONTH FROM anniversary) = ANY(${months})
				  AND EXTRACT(DAY FROM anniversary) = ANY(${dayNums})
				ORDER BY id`;
	// The SQL above is broad (Feb 28 + 29 crossed); check the exact day here.
	return rows.filter((r) => {
		const d = kind === "birthday" ? r.birthdate : r.anniversary;
		return d ? isOnDay(d, todayKey) : false;
	});
}

/**
 * Send today's greetings (adults only; one per address; once per person
 * per year). Off until a greeting is turned on and email is set up.
 */
export async function runGreetings({
	origin,
	now = new Date(),
}: {
	origin: string;
	now?: Date;
}): Promise<Record<GreetingKind, number>> {
	const out: Record<GreetingKind, number> = { birthday: 0, anniversary: 0 };
	if (!emailEnabled()) return out;
	const todayKey = await churchTodayKey(now);
	const { year } = parseDayKey(todayKey);
	const today = new Date(`${todayKey}T12:00:00Z`);
	for (const kind of ["birthday", "anniversary"] as const) {
		const g = await loadGreeting(kind);
		if (!g.enabled) continue;
		const people = (await candidates(kind, todayKey)).filter((p) =>
			greetable(p, today),
		);
		const byEmail = new Map<string, Candidate[]>();
		for (const p of people) {
			const e = cleanEmail(p.email);
			if (!e?.includes("@")) continue;
			byEmail.set(e, [...(byEmail.get(e) ?? []), p]);
		}
		for (const [address, group] of byEmail) {
			// Claim each person for this year first; skip anyone already done.
			const claimed: Candidate[] = [];
			for (const p of group) {
				const r = await db.greetingSend.createMany({
					data: [{ personId: p.id, kind, year, email: address }],
					skipDuplicates: true,
				});
				if (r.count) claimed.push(p);
			}
			if (!claimed.length) continue;
			const first = claimed[0];
			const years =
				kind === "anniversary" && first.anniversary
					? anniversaryYears(first.anniversary, todayKey)
					: null;
			const v = {
				firstName: joinNames(claimed.map((p) => p.nickname || p.first_name)),
				years,
			};
			const tokens = await emailTokens([first.id]);
			const token = tokens.get(first.id);
			const ok = await sendEmail({
				to: address,
				subject: fillEmail(g.subject, v),
				text:
					fillEmail(g.body, v) +
					(token ? emailFooter(stopLink(origin, token)) : ""),
			});
			if (ok) {
				await db.greetingSend.updateMany({
					where: {
						personId: { in: claimed.map((p) => p.id) },
						kind,
						year,
					},
					data: { sentAt: new Date() },
				});
				out[kind]++;
			}
		}
	}
	return out;
}
