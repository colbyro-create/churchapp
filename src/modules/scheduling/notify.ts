// Scheduling messages (docs/07 § 47, pastor Dec 10 2026):
// - When someone is scheduled: email + app notification asking them to
//   accept or decline (for someone 18 or under, their grown-ups hear too).
// - Two days before they serve: a reminder, only if they accepted.
// - When someone declines: everyone who can schedule hears (children are
//   never named to them).
// Messages go out after the response (`after()`), never failing the action.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { siteOrigin } from "@/lib/site-origin";
import { getChurchPlace } from "@/modules/calendar/queries";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import {
	grownUpsOf,
	later,
	liveUserIds,
	nameSelect,
	type PersonRow,
} from "@/modules/groups/automations";
import { churchTodayKey } from "@/modules/groups/queries";
import { type PushSender, sendPushToUsers } from "@/modules/notifications/send";
import {
	decisionEmail,
	decisionPayload,
	requestAlertEmail,
	requestAlertPayload,
} from "./request-rules";
import {
	claimedLine,
	type DeclineOutcome,
	type DeclineText,
	declineEmail,
	declinePayload,
	openSpotEmail,
	openSpotPayload,
	reminderEmail,
	reminderPayload,
	type SpotText,
	scheduledEmail,
	scheduledPayload,
	servingReminderDue,
} from "./rules";

type Sent = { emails: string[]; pushedUserIds: string[] };

const spotSelect = {
	id: true,
	status: true,
	personId: true,
	reminderSentAt: true,
	teamPosition: { select: { name: true } },
	person: { select: { ...nameSelect, deletedAt: true } },
	plan: {
		select: {
			id: true,
			title: true,
			deletedAt: true,
			event: {
				select: {
					startsAt: true,
					deletedAt: true,
					campus: { select: { timezone: true } },
				},
			},
		},
	},
} as const;

async function loadSpot(assignmentId: string) {
	const a = await db.servicePlanAssignment.findUnique({
		where: { id: assignmentId },
		select: spotSelect,
	});
	if (!a || a.plan.deletedAt || a.plan.event.deletedAt || a.person.deletedAt)
		return null;
	return a;
}

type Spot = NonNullable<Awaited<ReturnType<typeof loadSpot>>>;

/** Send one message about a spot to the person (and grown-ups of a child). */
async function sendAboutSpot(
	a: Spot,
	origin: string,
	make: {
		email: (s: SpotText) => { subject: string; text: string };
		push: (s: SpotText) => Parameters<typeof sendPushToUsers>[1];
	},
	sender: PushSender | null | undefined,
	now: Date,
): Promise<Sent> {
	const out: Sent = { emails: [], pushedUserIds: [] };
	const when = formatInCampusTz(
		a.plan.event.startsAt,
		a.plan.event.campus.timezone,
		"long",
	);
	const base = {
		planTitle: a.plan.title,
		positionName: a.teamPosition.name,
		when,
		origin,
	};
	const child = isProtectedMinor(a.person.birthdate, now);
	const groups: { to: PersonRow[]; text: SpotText }[] = [
		{ to: [a.person], text: base },
	];
	if (child) {
		groups.push({
			to: await grownUpsOf(a.person.householdId, now),
			text: { ...base, childName: a.person.nickname || a.person.firstName },
		});
	}
	for (const g of groups) {
		const userIds = await liveUserIds(g.to);
		if (sender === undefined) await sendPushToUsers(userIds, make.push(g.text));
		else await sendPushToUsers(userIds, make.push(g.text), sender);
		out.pushedUserIds.push(...userIds);
		const emails = [
			...new Set(g.to.map((p) => p.email).filter((e): e is string => !!e)),
		].filter((e) => !out.emails.includes(e));
		out.emails.push(...emails);
		if (emailEnabled()) {
			const m = make.email(g.text);
			for (const to of emails) await sendEmail({ to, ...m });
		}
	}
	return out;
}

// ─── Scheduled ─────────────────────────────────────────────────────────────

export function scheduledLater(assignmentId: string): void {
	later((origin) => sendScheduled(assignmentId, origin));
}

export async function sendScheduled(
	assignmentId: string,
	origin: string,
	sender?: PushSender | null,
	now = new Date(),
): Promise<Sent> {
	const a = await loadSpot(assignmentId);
	if (!a || a.status !== "unconfirmed")
		return { emails: [], pushedUserIds: [] };
	return sendAboutSpot(
		a,
		origin,
		{ email: scheduledEmail, push: scheduledPayload },
		sender,
		now,
	);
}

// ─── Declined ──────────────────────────────────────────────────────────────

/** Everyone who can schedule (serviceplan.assign), as live user ids. */
export async function schedulerUsers(): Promise<
	{ id: string; email: string; personId: string | null }[]
> {
	const rows = await db.user.findMany({
		where: {
			deletedAt: null,
			role: { in: ["admin", "staff", "planner", "leader"] },
		},
		select: {
			id: true,
			role: true,
			email: true,
			firstName: true,
			lastName: true,
			campusId: true,
			clerkId: true,
			person: { select: { id: true } },
			moduleGrants: { select: { module: true, level: true } },
		},
	});
	return rows
		.filter((r) => {
			const u: AppUser = {
				id: r.id,
				clerkId: r.clerkId,
				role: r.role,
				firstName: r.firstName,
				lastName: r.lastName,
				email: r.email,
				campusId: r.campusId,
				personId: r.person?.id ?? null,
				grants: Object.fromEntries(
					r.moduleGrants.map((g) => [g.module, g.level]),
				) as AppUser["grants"],
			};
			return can(u, "serviceplan.assign");
		})
		.map((r) => ({ id: r.id, email: r.email, personId: r.person?.id ?? null }));
}

/** The facts about a decline, taken before the spot changes hands. */
export type DeclineSnapshot = Omit<DeclineText, "origin" | "outcome"> & {
	declinerPersonId: string;
};

export async function declineSnapshot(
	assignmentId: string,
	now = new Date(),
): Promise<DeclineSnapshot | null> {
	const a = await loadSpot(assignmentId);
	if (!a) return null;
	const p = a.person;
	return {
		personName: isProtectedMinor(p.birthdate, now)
			? null
			: `${p.nickname || p.firstName} ${p.lastName}`.trim(),
		planId: a.plan.id,
		planTitle: a.plan.title,
		positionName: a.teamPosition.name,
		when: formatInCampusTz(
			a.plan.event.startsAt,
			a.plan.event.campus.timezone,
			"long",
		),
		declinerPersonId: a.personId,
	};
}

/** Email + push to everyone who schedules, except these people. */
export async function tellSchedulers(
	m: { subject: string; text: string },
	payload: Parameters<typeof sendPushToUsers>[1],
	exceptPersonIds: ReadonlyArray<string>,
	sender: PushSender | null | undefined,
): Promise<Sent> {
	const to = (await schedulerUsers()).filter(
		(u) => !u.personId || !exceptPersonIds.includes(u.personId),
	);
	const userIds = to.map((u) => u.id);
	if (sender === undefined) await sendPushToUsers(userIds, payload);
	else await sendPushToUsers(userIds, payload, sender);
	const emails = [...new Set(to.map((u) => u.email).filter(Boolean))];
	if (emailEnabled()) {
		for (const email of emails) await sendEmail({ to: email, ...m });
	}
	return { emails, pushedUserIds: userIds };
}

export function declineAlertLater(
	snap: DeclineSnapshot,
	outcome: DeclineOutcome,
): void {
	later((origin) => sendDeclineSnapshotAlert(snap, outcome, origin));
}

export async function sendDeclineSnapshotAlert(
	snap: DeclineSnapshot,
	outcome: DeclineOutcome,
	origin: string,
	sender?: PushSender | null,
): Promise<Sent & { line: string }> {
	const { declinerPersonId, ...rest } = snap;
	const d: DeclineText = { ...rest, origin, outcome };
	const m = declineEmail(d);
	// Not the person who declined (when they can schedule too).
	const sent = await tellSchedulers(
		m,
		declinePayload(d),
		[declinerPersonId],
		sender,
	);
	return { ...sent, line: m.text.split("\n").slice(0, 2).join(" ") };
}

/** Plain decline alert (leaders find someone). */
export async function sendDeclineAlert(
	assignmentId: string,
	origin: string,
	sender?: PushSender | null,
	now = new Date(),
): Promise<Sent & { line: string }> {
	const a = await loadSpot(assignmentId);
	if (!a || a.status !== "declined") {
		return { emails: [], pushedUserIds: [], line: "" };
	}
	const snap = await declineSnapshot(assignmentId, now);
	if (!snap) return { emails: [], pushedUserIds: [], line: "" };
	return sendDeclineSnapshotAlert(snap, { kind: "leader" }, origin, sender);
}

// ─── Open spots ────────────────────────────────────────────────────────────

/** "Can you serve?" to team members who are free, after a decline. */
export function openSpotLater(snap: DeclineSnapshot, personIds: string[]) {
	if (personIds.length) {
		later((origin) => sendOpenSpot(snap, personIds, origin));
	}
}

export async function sendOpenSpot(
	snap: Pick<DeclineSnapshot, "planTitle" | "positionName" | "when">,
	personIds: ReadonlyArray<string>,
	origin: string,
	sender?: PushSender | null,
): Promise<Sent> {
	const people = await db.person.findMany({
		where: { id: { in: [...personIds] }, deletedAt: null },
		select: nameSelect,
	});
	const text = { ...snap, origin };
	const userIds = await liveUserIds(people);
	if (sender === undefined)
		await sendPushToUsers(userIds, openSpotPayload(text));
	else await sendPushToUsers(userIds, openSpotPayload(text), sender);
	const emails = [
		...new Set(people.map((p) => p.email).filter((e): e is string => !!e)),
	];
	if (emailEnabled()) {
		const m = openSpotEmail(text);
		for (const to of emails) await sendEmail({ to, ...m });
	}
	return { emails, pushedUserIds: userIds };
}

/** Leaders hear when someone takes an open spot. */
export function claimedLater(d: {
	personId: string;
	personName: string;
	planId: string;
	planTitle: string;
	positionName: string;
	when: string;
}) {
	later((origin) => sendClaimedAlert(d, origin));
}

export async function sendClaimedAlert(
	d: {
		personId: string;
		personName: string;
		planId: string;
		planTitle: string;
		positionName: string;
		when: string;
	},
	origin: string,
	sender?: PushSender | null,
): Promise<Sent> {
	const line = claimedLine(d);
	return tellSchedulers(
		{
			subject: `Filled: ${d.positionName} — ${d.planTitle}`,
			text: `${line}\n\nSee the service: ${origin}/services/${d.planId}\n\n— Heart City Church`,
		},
		{
			title: `Filled: ${d.positionName}`,
			body: line,
			url: `/services/${d.planId}`,
			tag: `claimed-${d.planId}`,
		},
		[d.personId],
		sender,
	);
}

// ─── Requests to join a team (docs/07 § 61) ────────────────────────────────

const requestSelect = {
	id: true,
	note: true,
	status: true,
	personId: true,
	ministry: { select: { name: true } },
	teamPosition: { select: { name: true } },
	person: { select: { ...nameSelect, deletedAt: true } },
} as const;

export function serveRequestLater(requestId: string): void {
	later((origin) => sendServeRequestAlert(requestId, origin));
}

/** Schedulers hear that someone wants to serve (adults only ask). */
export async function sendServeRequestAlert(
	requestId: string,
	origin: string,
	sender?: PushSender | null,
): Promise<Sent> {
	const r = await db.serveRequest.findUnique({
		where: { id: requestId },
		select: requestSelect,
	});
	if (!r || r.status !== "pending" || r.person.deletedAt)
		return { emails: [], pushedUserIds: [] };
	const text = {
		personName:
			`${r.person.nickname || r.person.firstName} ${r.person.lastName}`.trim(),
		teamName: r.ministry.name,
		positionName: r.teamPosition.name,
		note: r.note,
		origin,
	};
	return tellSchedulers(
		requestAlertEmail(text),
		requestAlertPayload(text),
		[r.personId],
		sender,
	);
}

export function serveDecisionLater(requestId: string): void {
	later((origin) => sendServeDecision(requestId, origin));
}

/** The person who asked hears yes or no. */
export async function sendServeDecision(
	requestId: string,
	origin: string,
	sender?: PushSender | null,
): Promise<Sent> {
	const r = await db.serveRequest.findUnique({
		where: { id: requestId },
		select: requestSelect,
	});
	if (
		!r ||
		(r.status !== "approved" && r.status !== "declined") ||
		r.person.deletedAt
	)
		return { emails: [], pushedUserIds: [] };
	const text = {
		firstName: r.person.nickname || r.person.firstName,
		teamName: r.ministry.name,
		positionName: r.teamPosition.name,
		approved: r.status === "approved",
		origin,
	};
	const userIds = await liveUserIds([r.person]);
	if (sender === undefined)
		await sendPushToUsers(userIds, decisionPayload(text));
	else await sendPushToUsers(userIds, decisionPayload(text), sender);
	const emails = r.person.email ? [r.person.email] : [];
	if (emailEnabled()) {
		for (const to of emails) await sendEmail({ to, ...decisionEmail(text) });
	}
	return { emails, pushedUserIds: userIds };
}

// ─── Reminders (daily cron) ────────────────────────────────────────────────

/** Accepted spots two church-days out get one reminder each. */
export async function runServingReminders(
	now = new Date(),
	sender?: PushSender | null,
): Promise<{ reminders: number }> {
	const { timezone } = await getChurchPlace();
	const todayKey = await churchTodayKey(now);
	const origin = await siteOrigin();
	const keyOf = (d: Date) =>
		d.toLocaleDateString("en-CA", { timeZone: timezone });
	const soon = await db.servicePlanAssignment.findMany({
		where: {
			status: "confirmed",
			reminderSentAt: null,
			person: { deletedAt: null },
			plan: {
				deletedAt: null,
				event: {
					deletedAt: null,
					startsAt: { gte: now, lte: new Date(now.getTime() + 4 * 86400000) },
				},
			},
		},
		select: spotSelect,
	});
	let reminders = 0;
	for (const a of soon) {
		if (!servingReminderDue(keyOf(a.plan.event.startsAt), todayKey)) continue;
		// Claim it first so two runs never double-send.
		const claimed = await db.servicePlanAssignment.updateMany({
			where: { id: a.id, reminderSentAt: null },
			data: { reminderSentAt: now },
		});
		if (claimed.count === 0) continue;
		await sendAboutSpot(
			a,
			origin,
			{ email: reminderEmail, push: reminderPayload },
			sender,
			now,
		);
		reminders += 1;
	}
	return { reminders };
}
