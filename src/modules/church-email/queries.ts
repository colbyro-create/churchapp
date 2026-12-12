// Reads for church emails (docs/07 § 67). Staff only (email.send /
// email.greetings); children are never listed as people who'll get email.
import "server-only";
import type { GreetingKind } from "@prisma/client";
import { NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { daysUntilNextBirthday } from "@/modules/dashboard/dates";
import { churchTodayKey } from "@/modules/groups/queries";
import { getSavedList, listRuleConditions } from "@/modules/lists/queries";
import {
	cleanEmail,
	greetable,
	MAX_RECIPIENTS,
	parseDayKey,
	planRecipients,
} from "./rules";
import { loadGreeting } from "./send";

// ─── Who a list email goes to ──────────────────────────────────────────────

export type ListAudience = {
	listId: string;
	listName: string;
	recipients: ReturnType<typeof planRecipients>["recipients"];
	skippedChildren: number;
	skippedNoEmail: number;
	skippedOptOut: number;
	/** More people than we'll email in one go. */
	tooMany: boolean;
};

export async function getListAudience(
	user: AppUser,
	listId: string,
	now = new Date(),
): Promise<ListAudience> {
	requirePermission(user, "email.send");
	const list = await getSavedList(user, listId);
	if (!list) throw new NotFoundError("List", listId);
	const conditions = await listRuleConditions(user, list.rules, now);
	const people = await db.person.findMany({
		where: { AND: [...conditions, { deletedAt: null }] },
		orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
		take: MAX_RECIPIENTS * 2 + 1,
		select: {
			id: true,
			firstName: true,
			nickname: true,
			email: true,
			birthdate: true,
			emailOptOutAt: true,
		},
	});
	const plan = planRecipients(people, now);
	return {
		listId: list.id,
		listName: list.name,
		...plan,
		tooMany: plan.recipients.length > MAX_RECIPIENTS,
	};
}

/** Saved lists to pick from. */
export async function listEmailLists(
	user: AppUser,
): Promise<{ id: string; name: string }[]> {
	requirePermission(user, "email.send");
	requirePermission(user, "lists.read");
	return db.savedList.findMany({
		where: { deletedAt: null },
		orderBy: { name: "asc" },
		select: { id: true, name: true },
	});
}

// ─── Sent emails ───────────────────────────────────────────────────────────

export type ListEmailRow = {
	id: string;
	subject: string;
	listName: string;
	sentBy: string;
	createdAt: Date;
	finished: boolean;
	sent: number;
	failed: number;
	pending: number;
};

async function counts(ids: string[]) {
	const rows = ids.length
		? await db.listEmailRecipient.groupBy({
				by: ["listEmailId", "status"],
				where: { listEmailId: { in: ids } },
				_count: true,
			})
		: [];
	const out = new Map<
		string,
		{ sent: number; failed: number; pending: number }
	>();
	for (const r of rows) {
		const c = out.get(r.listEmailId) ?? { sent: 0, failed: 0, pending: 0 };
		c[r.status] = r._count;
		out.set(r.listEmailId, c);
	}
	return out;
}

export async function listListEmails(user: AppUser): Promise<ListEmailRow[]> {
	requirePermission(user, "email.send");
	const rows = await db.listEmail.findMany({
		orderBy: { createdAt: "desc" },
		take: 100,
		select: {
			id: true,
			subject: true,
			listName: true,
			createdAt: true,
			finishedAt: true,
			sentBy: { select: { firstName: true, lastName: true } },
		},
	});
	const c = await counts(rows.map((r) => r.id));
	return rows.map((r) => ({
		id: r.id,
		subject: r.subject,
		listName: r.listName,
		sentBy: `${r.sentBy.firstName} ${r.sentBy.lastName}`.trim(),
		createdAt: r.createdAt,
		finished: Boolean(r.finishedAt),
		...(c.get(r.id) ?? { sent: 0, failed: 0, pending: 0 }),
	}));
}

export type ListEmailDetail = ListEmailRow & {
	body: string;
	listId: string | null;
	skippedChildren: number;
	skippedNoEmail: number;
	skippedOptOut: number;
	recipients: {
		id: string;
		names: string;
		email: string;
		personId: string | null;
		status: "pending" | "sent" | "failed";
	}[];
};

export async function getListEmail(
	user: AppUser,
	id: string,
): Promise<ListEmailDetail | null> {
	requirePermission(user, "email.send");
	const r = await db.listEmail.findUnique({
		where: { id },
		select: {
			id: true,
			subject: true,
			body: true,
			listId: true,
			listName: true,
			createdAt: true,
			finishedAt: true,
			skippedChildren: true,
			skippedNoEmail: true,
			skippedOptOut: true,
			sentBy: { select: { firstName: true, lastName: true } },
			recipients: {
				orderBy: { names: "asc" },
				select: {
					id: true,
					names: true,
					email: true,
					personId: true,
					status: true,
				},
			},
		},
	});
	if (!r) return null;
	const tally = { sent: 0, failed: 0, pending: 0 };
	for (const x of r.recipients) tally[x.status]++;
	return {
		id: r.id,
		subject: r.subject,
		body: r.body,
		listId: r.listId,
		listName: r.listName,
		sentBy: `${r.sentBy.firstName} ${r.sentBy.lastName}`.trim(),
		createdAt: r.createdAt,
		finished: Boolean(r.finishedAt),
		skippedChildren: r.skippedChildren,
		skippedNoEmail: r.skippedNoEmail,
		skippedOptOut: r.skippedOptOut,
		...tally,
		recipients: r.recipients,
	};
}

// ─── Greetings ─────────────────────────────────────────────────────────────

export type GreetingSettings = {
	kind: GreetingKind;
	enabled: boolean;
	subject: string;
	body: string;
	/** Sent so far this year. */
	sentThisYear: number;
	/** Adults with an email whose day is in the next 7 days. */
	upcoming: { id: string; name: string; daysAway: number }[];
};

export async function getGreetingSettings(
	user: AppUser,
	now = new Date(),
): Promise<GreetingSettings[]> {
	requirePermission(user, "email.greetings");
	const todayKey = await churchTodayKey(now);
	const { year } = parseDayKey(todayKey);
	const today = new Date(`${todayKey}T12:00:00Z`);
	const [people, sent] = await Promise.all([
		db.person.findMany({
			where: {
				deletedAt: null,
				emailOptOutAt: null,
				email: { not: null },
				OR: [{ birthdate: { not: null } }, { anniversary: { not: null } }],
			},
			select: {
				id: true,
				firstName: true,
				nickname: true,
				lastName: true,
				email: true,
				birthdate: true,
				anniversary: true,
			},
		}),
		db.greetingSend.groupBy({
			by: ["kind"],
			where: { year, sentAt: { not: null } },
			_count: true,
		}),
	]);
	const adults = people.filter(
		(p) => greetable(p, today) && cleanEmail(p.email)?.includes("@"),
	);
	return Promise.all(
		(["birthday", "anniversary"] as const).map(async (kind) => {
			const g = await loadGreeting(kind);
			const upcoming = adults
				.flatMap((p) => {
					const d = kind === "birthday" ? p.birthdate : p.anniversary;
					if (!d) return [];
					const daysAway = daysUntilNextBirthday(d, today);
					return daysAway <= 6
						? [
								{
									id: p.id,
									name: `${p.nickname || p.firstName} ${p.lastName}`.trim(),
									daysAway,
								},
							]
						: [];
				})
				.sort(
					(a, b) => a.daysAway - b.daysAway || a.name.localeCompare(b.name),
				);
			return {
				kind,
				enabled: g.enabled,
				subject: g.subject,
				body: g.body,
				sentThisYear: sent.find((s) => s.kind === kind)?._count ?? 0,
				upcoming,
			};
		}),
	);
}

// ─── The "stop these emails" page (no sign-in; the token is the key) ───────

export type EmailSettingView = {
	/** "a•••@gmail.com" — enough to recognise, not to harvest. */
	maskedEmail: string;
	stopped: boolean;
};

export function maskEmail(email: string): string {
	const [name, domain] = email.split("@");
	if (!domain) return "your email";
	return `${name.slice(0, 1)}•••@${domain}`;
}

/** The person a token belongs to (following a merge to the kept record). */
export async function personForToken(token: string) {
	let p = await db.person.findUnique({
		where: { emailToken: token },
		select: {
			id: true,
			email: true,
			emailOptOutAt: true,
			deletedAt: true,
			mergedIntoId: true,
		},
	});
	for (let hops = 0; p?.deletedAt && p.mergedIntoId && hops < 5; hops++) {
		p = await db.person.findUnique({
			where: { id: p.mergedIntoId },
			select: {
				id: true,
				email: true,
				emailOptOutAt: true,
				deletedAt: true,
				mergedIntoId: true,
			},
		});
	}
	if (!p || p.deletedAt) return null;
	return p;
}

export async function getEmailSetting(
	token: string,
): Promise<EmailSettingView | null> {
	const p = await personForToken(token);
	if (!p) return null;
	const email = cleanEmail(p.email);
	return {
		maskedEmail: email ? maskEmail(email) : "your email",
		stopped: Boolean(p.emailOptOutAt),
	};
}
