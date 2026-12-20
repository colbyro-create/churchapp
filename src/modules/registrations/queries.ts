// Registration reads (docs/07 § 31).
// - Sign-up page: anyone signed in with a person record (approved events),
//   or anyone with registration.view.
// - Roster: registration.view. Answers need registration.edit. Children's
//   names and answers are hidden unless the viewer has people.read_minors.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import {
	getPublicEvent,
	type PublicEvent,
	publicEventWhere,
} from "@/modules/sharing/public";
import { myAssignments, type SignupForm, signupForms } from "./extras-queries";
import { type FamilyMember, familyFor } from "./family";
import {
	infoEventSelect,
	liveRegistration,
	ownSelect,
	type RegInfo,
	type RegVisibility,
	regInfo,
	regVisibility,
	sortKey,
} from "./info";
import {
	type MyBalance,
	myBalances,
	type SignupMoney,
	signupMoney,
} from "./money-queries";
import { type AgeLimits, limitsText } from "./options-rules";
import {
	answerText,
	type Question,
	STANDARD,
	selectionSpotsLeft,
	signupWindow,
	spotsLeft,
	type WaitingGroup,
	type WindowState,
	waitlistPositions,
} from "./rules";
import { ensureTicketCode } from "./tickets";

const personName = (p: {
	firstName: string;
	nickname: string | null;
	lastName: string;
}) => `${p.nickname || p.firstName} ${p.lastName}`.trim();

const eventPick = infoEventSelect;

type Counted = { confirmed: number; waitlisted: number };

async function countsFor(ids: string[]): Promise<Map<string, Counted>> {
	const out = new Map<string, Counted>();
	if (!ids.length) return out;
	const rows = await db.registrant.groupBy({
		by: ["registrationId", "status"],
		where: {
			registrationId: { in: ids },
			status: { in: ["confirmed", "waitlisted"] },
		},
		_count: { _all: true },
	});
	for (const r of rows) {
		const c = out.get(r.registrationId) ?? { confirmed: 0, waitlisted: 0 };
		if (r.status === "confirmed") c.confirmed = r._count._all;
		else c.waitlisted = r._count._all;
		out.set(r.registrationId, c);
	}
	return out;
}

function windowOf(
	r: {
		isClosed: boolean;
		opensAt: Date | null;
		closesAt: Date | null;
	},
	i: Pick<RegInfo, "startsAt" | "approved" | "draft">,
	now: Date,
): WindowState {
	return signupWindow(
		{
			isClosed: r.isClosed,
			opensAt: r.opensAt,
			closesAt: r.closesAt,
			eventStartsAt: i.startsAt,
			eventApproved: i.approved,
			draft: i.draft,
		},
		now,
	);
}

async function lineFor(registrationId: string) {
	const waiting = await db.registrant.findMany({
		where: { registrationId, status: "waitlisted" },
		select: { groupId: true, queuedAt: true, createdAt: true },
	});
	const groups = new Map<string, WaitingGroup>();
	for (const w of waiting) {
		const g = groups.get(w.groupId);
		if (g) g.size++;
		else
			groups.set(w.groupId, {
				groupId: w.groupId,
				size: 1,
				queuedAt: w.queuedAt ?? w.createdAt,
			});
	}
	return waitlistPositions([...groups.values()]);
}

// ─── Selections (docs/07 § 56) ─────────────────────────────────────────────

/** A kind of spot to pick. `id` "" = the implicit one (no selection types). */
export type SelectionOption = {
	id: string;
	name: string;
	description: string | null;
	priceCents: number | null;
	capacity: number | null;
	confirmed: number;
	/** Counting the registration's own limit too. Null = no limit. */
	spotsLeft: number | null;
	leadersOnly: boolean;
	/** Age / grade limits (docs/07 § 114). */
	limits?: AgeLimits;
	limitsText?: string | null;
};

const questionSelect = {
	id: true,
	label: true,
	kind: true,
	options: true,
	required: true,
	scope: true,
} as const;

export type ScopedQuestion = Question & { scope: "attendee" | "registration" };

async function confirmedBySelection(
	registrationId: string,
): Promise<Map<string, number>> {
	const rows = await db.registrant.groupBy({
		by: ["selectionTypeId"],
		where: { registrationId, status: "confirmed" },
		_count: { _all: true },
	});
	return new Map(
		rows.map((r) => [r.selectionTypeId ?? STANDARD, r._count._all]),
	);
}

/**
 * The spot kinds for a registration. Without selection types there's one
 * implicit option (id "") priced at the registration's cost. Leaders-only
 * types are left out unless `withLeadersOnly`.
 */
export async function selectionOptions(
	r: { id: string; capacity: number | null; costCents: number | null },
	confirmed: number,
	opts: { withLeadersOnly?: boolean } = {},
): Promise<SelectionOption[]> {
	const types = await db.registrationSelectionType.findMany({
		where: { registrationId: r.id, isActive: true },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
	});
	const overall = { capacity: r.capacity, confirmed };
	if (!types.length) {
		return [
			{
				id: STANDARD,
				name: "Attendees",
				description: null,
				priceCents: r.costCents,
				capacity: null,
				confirmed,
				spotsLeft: spotsLeft(r.capacity, confirmed),
				leadersOnly: false,
			},
		];
	}
	const by = await confirmedBySelection(r.id);
	return types
		.filter((t) => opts.withLeadersOnly || !t.leadersOnly)
		.map((t) => {
			const n = by.get(t.id) ?? 0;
			return {
				id: t.id,
				name: t.name,
				description: t.description,
				priceCents: t.priceCents,
				capacity: t.capacity,
				confirmed: n,
				spotsLeft: selectionSpotsLeft(overall, {
					capacity: t.capacity,
					confirmed: n,
				}),
				leadersOnly: t.leadersOnly,
				limits: {
					minAge: t.minAge,
					maxAge: t.maxAge,
					minGrade: t.minGrade,
					maxGrade: t.maxGrade,
				},
				limitsText: limitsText(t),
			};
		});
}

// ─── Sign-up page ──────────────────────────────────────────────────────────

export type MySignup = {
	registrantId: string;
	personId: string;
	name: string;
	/** Selection type name, or null without types. */
	selection: string | null;
	status: "confirmed" | "waitlisted";
	/** Place in line when waitlisted. */
	position: number | null;
	/** Waiting for a leader's yes (docs/07 § 114). */
	awaiting?: boolean;
};

/** The family's tickets: one QR per registration (docs/07 § 114). */
export type MyTicket = {
	submissionId: string;
	number: number;
	code: string;
	awaiting: boolean;
	names: string[];
};

export type SignupPage = {
	id: string;
	event: {
		/** Connected calendar event; null for a registration on its own. */
		id: string | null;
		name: string;
		startsAt: Date | null;
		endsAt: Date | null;
		allDay: boolean;
		location: string | null;
		description: string | null;
		calendarName: string;
		color: string;
		/** Event graphic object key (docs/07 § 36). */
		imageKey: string | null;
	};
	capacity: number | null;
	spotsLeft: number | null;
	confirmed: number;
	waitlisted: number;
	waitlistEnabled: boolean;
	mode: "person" | "family";
	costCents: number | null;
	instructions: string | null;
	opensAt: Date | null;
	closesAt: Date | null;
	isClosed: boolean;
	window: WindowState;
	/** Private / Link only / Public (docs/07 § 108) — for the leader banner. */
	visibility: RegVisibility;
	/** Asked for each person. */
	questions: Question[];
	/** Asked once per sign-up (docs/07 § 56). */
	registrationQuestions: Question[];
	selections: SelectionOption[];
	confirmationMessage: string | null;
	/** Who's filling it in. */
	contact: { name: string; email: string | null } | null;
	/** People this user may sign up (self + household they're a grown-up in). */
	family: FamilyMember[];
	/** Of those, who's already in. */
	mine: MySignup[];
	/** Add-ons, codes, scholarships, how to pay (docs/07 § 57). */
	money: SignupMoney;
	/** The family's own registrations: total, paid, balance. */
	balances: MyBalance[];
	/** Forms to agree to (docs/07 § 58). */
	forms: SignupForm[];
	/** personId → places shown to families ("Cabin: Cabin A"). */
	assignments: Record<string, string[]>;
	tickets: MyTicket[];
};

const FALLBACK = { name: "Events", color: "#0197B2" };

export async function getSignupPage(
	user: AppUser,
	id: string,
	now = new Date(),
): Promise<SignupPage | null> {
	const leader = can(user, "registration.view");
	if (!leader && !user.personId) return null;
	const r = await db.registration.findFirst({
		where: { id, ...liveRegistration },
		include: {
			event: { select: eventPick },
			questions: {
				where: { isActive: true },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
				select: questionSelect,
			},
		},
	});
	if (!r) return null;
	const info = regInfo(r);
	// Not-yet-approved / turned-down events and drafts stay with leaders.
	if (!leader && (!info.approved || info.draft)) return null;
	const c = (await countsFor([r.id])).get(r.id) ?? {
		confirmed: 0,
		waitlisted: 0,
	};
	const family = await familyFor(user.personId, now);
	const rows = family.length
		? await db.registrant.findMany({
				where: {
					registrationId: r.id,
					personId: { in: family.map((m) => m.id) },
					status: { in: ["confirmed", "waitlisted"] },
				},
				select: {
					id: true,
					personId: true,
					status: true,
					groupId: true,
					selectionType: { select: { name: true } },
					submission: {
						select: {
							id: true,
							number: true,
							ticketCode: true,
							awaitingApprovalSince: true,
						},
					},
				},
			})
		: [];
	const me = user.personId
		? await db.person.findUnique({
				where: { id: user.personId },
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					email: true,
				},
			})
		: null;
	const line = rows.some((x) => x.status === "waitlisted")
		? await lineFor(r.id)
		: new Map<string, number>();
	const names = new Map(family.map((m) => [m.id, m.name]));
	return {
		id: r.id,
		event: {
			id: info.eventId,
			name: info.name,
			startsAt: info.startsAt,
			endsAt: info.endsAt,
			allDay: info.allDay,
			location: info.location,
			description: info.description,
			calendarName: info.calendarName ?? "Registrations",
			color: info.color ?? FALLBACK.color,
			imageKey: info.imageKey,
		},
		capacity: r.capacity,
		spotsLeft: spotsLeft(r.capacity, c.confirmed),
		confirmed: c.confirmed,
		waitlisted: c.waitlisted,
		waitlistEnabled: r.waitlistEnabled,
		mode: r.mode,
		costCents: r.costCents,
		instructions: r.instructions,
		opensAt: r.opensAt,
		closesAt: r.closesAt,
		isClosed: r.isClosed,
		// Leaders can test a Private one (docs/07 § 108).
		window: windowOf(r, leader ? { ...info, draft: false } : info, now),
		visibility: regVisibility(r),
		questions: r.questions.filter((q) => q.scope === "attendee"),
		registrationQuestions: r.questions.filter(
			(q) => q.scope === "registration",
		),
		selections: await selectionOptions(r, c.confirmed),
		confirmationMessage: r.confirmationMessage,
		contact: me
			? { name: personName(me), email: me.email ?? user.email ?? null }
			: null,
		family,
		money: await signupMoney(r.id, now),
		balances: await myBalances(
			r.id,
			rows.map((x) => x.personId),
		),
		forms: await signupForms(r.id),
		assignments: await myAssignments(
			r.id,
			rows.map((x) => x.personId),
		),
		tickets: await ticketsFor(rows, names),
		mine: rows.map((x) => ({
			registrantId: x.id,
			personId: x.personId,
			name: names.get(x.personId) ?? "",
			selection: x.selectionType?.name ?? null,
			status: x.status as "confirmed" | "waitlisted",
			position:
				x.status === "waitlisted" ? (line.get(x.groupId) ?? null) : null,
			awaiting: Boolean(x.submission?.awaitingApprovalSince),
		})),
	};
}

/** Group a family's rows by registration; older ones get a code now. */
async function ticketsFor(
	rows: {
		personId: string;
		status: string;
		submission: {
			id: string;
			number: number;
			ticketCode: string | null;
			awaitingApprovalSince: Date | null;
		} | null;
	}[],
	names: Map<string, string>,
): Promise<MyTicket[]> {
	const by = new Map<string, MyTicket>();
	for (const x of rows) {
		const sub = x.submission;
		if (!sub || x.status !== "confirmed") continue;
		const t = by.get(sub.id) ?? {
			submissionId: sub.id,
			number: sub.number,
			code: sub.ticketCode ?? (await ensureTicketCode(sub.id)),
			awaiting: Boolean(sub.awaitingApprovalSince),
			names: [],
		};
		t.names.push(names.get(x.personId) ?? "");
		by.set(sub.id, t);
	}
	return [...by.values()].sort((a, b) => a.number - b.number);
}

// ─── On the calendar event page ────────────────────────────────────────────

export type EventSignups = {
	id: string;
	/** The registration's own name (may differ from the event's). */
	name: string;
	capacity: number | null;
	confirmed: number;
	waitlisted: number;
	spotsLeft: number | null;
	window: WindowState;
};

/** The sign-up card on an event. Null when the event takes no sign-ups. */
export async function getEventSignups(
	eventId: string,
	now = new Date(),
	opts: { includeDrafts?: boolean } = {},
): Promise<EventSignups | null> {
	const r = await db.registration.findFirst({
		where: { eventId, deletedAt: null },
		select: {
			id: true,
			capacity: true,
			isClosed: true,
			opensAt: true,
			closesAt: true,
			...ownSelect,
			event: { select: eventPick },
		},
	});
	if (!r) return null;
	const c = (await countsFor([r.id])).get(r.id) ?? {
		confirmed: 0,
		waitlisted: 0,
	};
	const info = regInfo(r);
	// Drafts (docs/07 § 97) only show on the leaders' event page.
	if (info.draft && !opts.includeDrafts) return null;
	return {
		id: r.id,
		name: info.name,
		capacity: r.capacity,
		...c,
		spotsLeft: spotsLeft(r.capacity, c.confirmed),
		window: windowOf(r, info, now),
	};
}

/** What a guest sees of the registration's event (or its own details). */
export type GuestEvent = Omit<
	PublicEvent,
	"id" | "startsAt" | "updatedAt" | "registrationId" | "featured" | "seriesId"
> & { id: string | null; startsAt: Date | null };

/**
 * A sign-up as a guest sees it (/signup/[id]): on public events, or a
 * registration on its own that lets guests in (docs/07 § 79).
 */
export type GuestSignupPage = {
	id: string;
	event: GuestEvent;
	spotsLeft: number | null;
	waitlistEnabled: boolean;
	costCents: number | null;
	instructions: string | null;
	window: WindowState;
	questions: Question[];
	registrationQuestions: Question[];
	selections: SelectionOption[];
	confirmationMessage: string | null;
	money: SignupMoney;
	forms: SignupForm[];
};

export async function getGuestSignupPage(
	id: string,
	now = new Date(),
): Promise<GuestSignupPage | null> {
	const r = await db.registration.findFirst({
		where: { id, ...liveRegistration },
		include: {
			event: { select: eventPick },
			questions: {
				where: { isActive: true },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
				select: questionSelect,
			},
		},
	});
	if (!r) return null;
	const info = regInfo(r);
	if (info.draft) return null;
	let event: GuestEvent;
	if (r.eventId) {
		const pub = await getPublicEvent(r.eventId);
		if (!pub) return null;
		event = {
			...pub,
			name: info.name,
			description: info.description,
			location: info.location,
			imageKey: info.imageKey,
		};
	} else {
		if (!r.guestsAllowed) return null;
		event = {
			id: null,
			name: info.name,
			startsAt: info.startsAt,
			endsAt: info.endsAt,
			allDay: info.allDay,
			location: info.location,
			description: info.description,
			calendarName: "Registrations",
			color: FALLBACK.color,
			imageKey: info.imageKey,
		};
	}
	const c = (await countsFor([r.id])).get(r.id) ?? {
		confirmed: 0,
		waitlisted: 0,
	};
	return {
		id: r.id,
		event,
		spotsLeft: spotsLeft(r.capacity, c.confirmed),
		waitlistEnabled: r.waitlistEnabled,
		costCents: r.costCents,
		instructions: r.instructions,
		window: windowOf(r, info, now),
		questions: r.questions.filter((q) => q.scope === "attendee"),
		registrationQuestions: r.questions.filter(
			(q) => q.scope === "registration",
		),
		selections: await selectionOptions(r, c.confirmed),
		confirmationMessage: r.confirmationMessage,
		money: await signupMoney(r.id, now),
		forms: await signupForms(r.id),
	};
}

// ─── Lists ─────────────────────────────────────────────────────────────────

export type RegistrationRow = {
	id: string;
	/** Connected calendar event; null for a registration on its own. */
	eventId: string | null;
	eventName: string;
	startsAt: Date | null;
	allDay: boolean;
	color: string;
	/** Event graphic object key (docs/07 § 36). */
	imageKey: string | null;
	capacity: number | null;
	confirmed: number;
	waitlisted: number;
	spotsLeft: number | null;
	window: WindowState;
	/** How many of this user's family are in. */
	mineCount: number;
	/** Shown on the public site (docs/07 § 32). */
	isPublic: boolean;
	/** Latest sign-up. */
	lastSignupAt: Date | null;
	/** Set when archived (docs/07 § 80). */
	archivedAt: Date | null;
	/** Ticked "Featured" here or on its event — members Home (docs/07 § 85). */
	featured: boolean;
	/** Not published yet (docs/07 § 97). */
	draft: boolean;
	/** Lowest and highest price (ticket types, else the one cost); null = free. */
	price: { min: number; max: number } | null;
};

/**
 * Upcoming sign-ups. Leaders (registration.view) see all, including closed
 * and pending ones; everyone else sees approved events that are open or
 * that their family is in.
 */
export async function listRegistrations(
	user: AppUser,
	now = new Date(),
	opts: { archived?: boolean } = {},
): Promise<RegistrationRow[]> {
	const leader = can(user, "registration.view");
	if (!leader && !user.personId) return [];
	const archived = leader && opts.archived === true;
	const since = new Date(now.getTime() - 24 * 3600 * 1000);
	// Connected: upcoming events (approved for members). On their own:
	// undated or upcoming, and listed in the app for members (docs/07 § 79).
	// Archived ones (docs/07 § 80) only on the leaders' Archived list, any date.
	const regs = await db.registration.findMany({
		where: archived
			? { ...liveRegistration, archivedAt: { not: null } }
			: {
					deletedAt: null,
					archivedAt: null,
					// Private (drafts) and Link only stay off members' lists
					// (docs/07 §§ 97, 108).
					...(leader ? {} : { publishedAt: { not: null }, showInApp: true }),
					OR: [
						{
							event: {
								deletedAt: null,
								startsAt: { gte: since },
								...(leader
									? { approvalStatus: { not: "rejected" } }
									: { approvalStatus: "approved" }),
							},
						},
						{
							eventId: null,
							OR: [
								{ startsAt: null, closesAt: null },
								{ startsAt: null, closesAt: { gte: since } },
								{ startsAt: { gte: since } },
							],
						},
					],
				},
		orderBy: { createdAt: "asc" },
		take: 200,
		select: {
			id: true,
			capacity: true,
			isClosed: true,
			opensAt: true,
			closesAt: true,
			guestsAllowed: true,
			archivedAt: true,
			featured: true,
			costCents: true,
			selectionTypes: {
				where: { isActive: true },
				select: { priceCents: true },
			},
			...ownSelect,
			event: { select: { ...eventPick, featured: true } },
		},
	});
	const counts = await countsFor(regs.map((r) => r.id));
	const family = await familyFor(user.personId, now);
	const mine = family.length
		? await db.registrant.groupBy({
				by: ["registrationId"],
				where: {
					registrationId: { in: regs.map((r) => r.id) },
					personId: { in: family.map((m) => m.id) },
					status: { in: ["confirmed", "waitlisted"] },
				},
				_count: { _all: true },
			})
		: [];
	const mineBy = new Map(mine.map((m) => [m.registrationId, m._count._all]));
	const ids = regs.map((r) => r.id);
	const publicIds = new Set(
		(
			await db.event.findMany({
				where: {
					AND: [
						{
							id: {
								in: regs.flatMap((r) => (r.eventId ? [r.eventId] : [])),
							},
						},
						await publicEventWhere(),
					],
				},
				select: { id: true },
			})
		).map((e) => e.id),
	);
	const latest = leader
		? await db.registrant.groupBy({
				by: ["registrationId"],
				where: { registrationId: { in: ids } },
				_max: { createdAt: true },
			})
		: [];
	const latestBy = new Map(
		latest.map((l) => [l.registrationId, l._max.createdAt]),
	);
	return regs
		.map((r) => {
			const c = counts.get(r.id) ?? { confirmed: 0, waitlisted: 0 };
			const info = regInfo(r);
			return {
				id: r.id,
				eventId: info.eventId,
				eventName: info.name,
				startsAt: info.startsAt,
				allDay: info.allDay,
				color: info.color ?? FALLBACK.color,
				imageKey: info.imageKey,
				capacity: r.capacity,
				...c,
				spotsLeft: spotsLeft(r.capacity, c.confirmed),
				window: windowOf(r, info, now),
				mineCount: mineBy.get(r.id) ?? 0,
				isPublic: r.eventId ? publicIds.has(r.eventId) : r.guestsAllowed,
				lastSignupAt: latestBy.get(r.id) ?? null,
				archivedAt: r.archivedAt,
				featured: r.featured || (r.event?.featured ?? false),
				draft: info.draft,
				price: priceRange(
					r.selectionTypes.length
						? r.selectionTypes.map((t) => t.priceCents ?? 0)
						: [r.costCents ?? 0],
				),
			};
		})
		.filter((r) => leader || r.window.open || r.mineCount > 0)
		.sort((a, b) =>
			archived
				? (b.archivedAt?.getTime() ?? 0) - (a.archivedAt?.getTime() ?? 0)
				: sortKey(a) - sortKey(b),
		);
}

function priceRange(cents: number[]): { min: number; max: number } | null {
	const paid = cents.filter((c) => c > 0);
	if (!paid.length) return null;
	return { min: Math.min(...cents), max: Math.max(...paid) };
}

// ─── Roster ────────────────────────────────────────────────────────────────

export type RosterRow = {
	id: string;
	personId: string | null;
	/** Hidden for children unless the viewer may see them. */
	name: string;
	firstName: string;
	lastName: string;
	/** Sign-up (#1042) they came in on. */
	submissionId: string | null;
	submissionNumber: number | null;
	selectionTypeId: string | null;
	/** "Standard" without selection types. */
	selection: string;
	priceCents: number | null;
	hidden: boolean;
	isChild: boolean;
	status: "confirmed" | "waitlisted" | "cancelled";
	position: number | null;
	groupId: string;
	signedUpBy: string;
	signedUpAt: Date;
	/** questionId → answer; empty without registration.edit. */
	answers: Record<string, string>;
};

export type Roster = {
	id: string;
	eventId: string | null;
	eventName: string;
	startsAt: Date | null;
	capacity: number | null;
	confirmed: number;
	waitlisted: number;
	questions: Question[];
	showAnswers: boolean;
	rows: RosterRow[];
	cancelled: number;
	/** Every type, leaders-only ones too, for changing someone's selection. */
	selections: SelectionOption[];
};

export async function getRoster(
	user: AppUser,
	id: string,
	now = new Date(),
): Promise<Roster | null> {
	requirePermission(user, "registration.view");
	const r = await db.registration.findFirst({
		where: { id, ...liveRegistration },
		select: {
			id: true,
			capacity: true,
			costCents: true,
			...ownSelect,
			event: { select: eventPick },
			questions: {
				where: { isActive: true, scope: "attendee" },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
				select: {
					id: true,
					label: true,
					kind: true,
					options: true,
					required: true,
				},
			},
		},
	});
	if (!r) return null;
	const showAnswers = can(user, "registration.edit");
	const seeMinors = can(user, "people.read_minors");
	const rows = await db.registrant.findMany({
		where: { registrationId: id },
		orderBy: [{ createdAt: "asc" }],
		select: {
			id: true,
			personId: true,
			status: true,
			groupId: true,
			createdAt: true,
			selectionTypeId: true,
			priceCents: true,
			selectionType: { select: { name: true } },
			submission: { select: { id: true, number: true } },
			person: {
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					birthdate: true,
				},
			},
			signedUpBy: {
				select: {
					email: true,
					person: {
						select: { firstName: true, nickname: true, lastName: true },
					},
				},
			},
			answers: showAnswers
				? {
						select: {
							questionId: true,
							value: true,
							question: { select: { kind: true } },
						},
					}
				: false,
		},
	});
	const line = await lineFor(id);
	const out: RosterRow[] = rows.map((x) => {
		const isChild = isProtectedMinor(x.person.birthdate, now);
		const hidden = isChild && !seeMinors;
		return {
			id: x.id,
			personId: hidden ? null : x.personId,
			name: hidden ? "Child (hidden)" : personName(x.person),
			firstName: hidden ? "Child" : x.person.nickname || x.person.firstName,
			lastName: hidden ? "(hidden)" : x.person.lastName,
			submissionId: x.submission?.id ?? null,
			submissionNumber: x.submission?.number ?? null,
			selectionTypeId: x.selectionTypeId,
			selection: x.selectionType?.name ?? "Standard",
			priceCents: x.priceCents,
			hidden,
			isChild,
			status: x.status,
			position:
				x.status === "waitlisted" ? (line.get(x.groupId) ?? null) : null,
			groupId: x.groupId,
			signedUpBy: !x.signedUpBy
				? "a guest (no account)"
				: x.signedUpBy.person
					? personName(x.signedUpBy.person)
					: x.signedUpBy.email,
			signedUpAt: x.createdAt,
			answers:
				showAnswers && !hidden && "answers" in x && Array.isArray(x.answers)
					? Object.fromEntries(
							(
								x.answers as unknown as {
									questionId: string;
									value: string;
									question: { kind: string };
								}[]
							).map((a) => [
								a.questionId,
								answerText(a.question?.kind ?? "text", a.value),
							]),
						)
					: {},
		};
	});
	const order = { confirmed: 0, waitlisted: 1, cancelled: 2 } as const;
	out.sort(
		(a, b) =>
			order[a.status] - order[b.status] ||
			(a.position ?? 0) - (b.position ?? 0) ||
			a.signedUpAt.getTime() - b.signedUpAt.getTime(),
	);
	const info = regInfo(r);
	return {
		id: r.id,
		eventId: info.eventId,
		eventName: info.name,
		startsAt: info.startsAt,
		capacity: r.capacity,
		confirmed: out.filter((x) => x.status === "confirmed").length,
		waitlisted: out.filter((x) => x.status === "waitlisted").length,
		questions: r.questions,
		showAnswers,
		rows: out,
		cancelled: out.filter((x) => x.status === "cancelled").length,
		selections: await selectionOptions(
			r,
			out.filter((x) => x.status === "confirmed").length,
			{ withLeadersOnly: true },
		),
	};
}

// ─── Leader pages (docs/07 § 56) ───────────────────────────────────────────

export type RegistrationHeader = {
	id: string;
	eventId: string | null;
	eventName: string;
	startsAt: Date | null;
	endsAt: Date | null;
	allDay: boolean;
	isPublic: boolean;
	isClosed: boolean;
	window: WindowState;
	imageKey: string | null;
	/** Archived (docs/07 § 80). */
	archivedAt: Date | null;
	/** Not published yet (docs/07 § 97). */
	draft: boolean;
};

/** Title bar on every leader registration page. */
export async function getRegistrationHeader(
	user: AppUser,
	id: string,
	now = new Date(),
): Promise<RegistrationHeader | null> {
	requirePermission(user, "registration.view");
	const r = await db.registration.findFirst({
		where: { id, ...liveRegistration },
		select: {
			id: true,
			isClosed: true,
			opensAt: true,
			closesAt: true,
			guestsAllowed: true,
			archivedAt: true,
			...ownSelect,
			event: { select: eventPick },
		},
	});
	if (!r) return null;
	const info = regInfo(r);
	const isPublic = r.eventId
		? Boolean(
				await db.event.findFirst({
					where: { AND: [{ id: r.eventId }, await publicEventWhere()] },
					select: { id: true },
				}),
			)
		: r.guestsAllowed;
	return {
		id: r.id,
		eventId: info.eventId,
		eventName: info.name,
		startsAt: info.startsAt,
		endsAt: info.endsAt,
		allDay: info.allDay,
		isPublic,
		isClosed: r.isClosed,
		window: windowOf(r, info, now),
		imageKey: info.imageKey,
		archivedAt: r.archivedAt,
		draft: info.draft,
	};
}

export type SubmissionDetail = {
	id: string;
	number: number;
	registrationId: string;
	createdAt: Date;
	contact: {
		personId: string | null;
		name: string;
		email: string | null;
	} | null;
	signedUpBy: string;
	totalCents: number;
	registrationAnswers: { label: string; value: string }[];
	people: (RosterRow & { answers: Record<string, string> })[];
};

/** One sign-up (#1042): contact, its answers and its people. */
export async function getSubmission(
	user: AppUser,
	registrationId: string,
	submissionId: string,
	now = new Date(),
): Promise<{ s: SubmissionDetail; roster: Roster } | null> {
	requirePermission(user, "registration.view");
	const sub = await db.registrationSubmission.findFirst({
		where: { id: submissionId, registrationId },
		select: {
			id: true,
			number: true,
			createdAt: true,
			contactPerson: {
				select: {
					id: true,
					firstName: true,
					nickname: true,
					lastName: true,
					email: true,
					birthdate: true,
				},
			},
			signedUpBy: {
				select: {
					email: true,
					person: {
						select: { firstName: true, nickname: true, lastName: true },
					},
				},
			},
			answers: {
				select: {
					value: true,
					question: { select: { label: true, sortOrder: true, kind: true } },
				},
			},
		},
	});
	if (!sub) return null;
	const roster = await getRoster(user, registrationId, now);
	if (!roster) return null;
	const people = roster.rows.filter((x) => x.submissionId === sub.id);
	const showAnswers = can(user, "registration.edit");
	const seeMinors = can(user, "people.read_minors");
	const c = sub.contactPerson;
	const contactHidden = c
		? isProtectedMinor(c.birthdate, now) && !seeMinors
		: false;
	return {
		roster,
		s: {
			id: sub.id,
			number: sub.number,
			registrationId,
			createdAt: sub.createdAt,
			contact: c
				? contactHidden
					? { personId: null, name: "Child (hidden)", email: null }
					: { personId: c.id, name: personName(c), email: c.email }
				: null,
			signedUpBy: !sub.signedUpBy
				? "a guest (no account)"
				: sub.signedUpBy.person
					? personName(sub.signedUpBy.person)
					: sub.signedUpBy.email,
			totalCents: people
				.filter((x) => x.status !== "cancelled")
				.reduce((a, x) => a + (x.priceCents ?? 0), 0),
			registrationAnswers: showAnswers
				? [...sub.answers]
						.sort((a, b) => a.question.sortOrder - b.question.sortOrder)
						.map((a) => ({
							label: a.question.label,
							value: answerText(a.question.kind, a.value),
						}))
				: [],
			people,
		},
	};
}

/** Everything the Configuration pages edit (registration.manage). */
export async function getRegistrationConfig(user: AppUser, id: string) {
	requirePermission(user, "registration.manage");
	const r = await db.registration.findFirst({
		where: { id, ...liveRegistration },
		include: {
			event: { select: eventPick },
			questions: {
				where: { isActive: true },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			},
		},
	});
	if (!r) return null;
	const c = (await countsFor([r.id])).get(r.id) ?? {
		confirmed: 0,
		waitlisted: 0,
	};
	const types = await db.registrationSelectionType.count({
		where: { registrationId: r.id, isActive: true },
	});
	return {
		...r,
		info: regInfo(r),
		hasSelectionTypes: types > 0,
		selections: types
			? await selectionOptions(r, c.confirmed, { withLeadersOnly: true })
			: [],
	};
}

/** Settings form values (registration.manage). */
export async function getRegistrationSettings(user: AppUser, id: string) {
	requirePermission(user, "registration.manage");
	return db.registration.findFirst({
		where: { id, ...liveRegistration },
		include: {
			event: { select: eventPick },
			questions: {
				where: { isActive: true },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			},
		},
	});
}

/** People a leader can add (search by name). Children only with read_minors. */
export async function searchPeopleToAdd(
	user: AppUser,
	q: string,
	now = new Date(),
): Promise<{ id: string; name: string }[]> {
	requirePermission(user, "registration.edit");
	const term = q.trim();
	if (term.length < 2) return [];
	const rows = await db.person.findMany({
		where: {
			deletedAt: null,
			OR: [
				{ firstName: { contains: term, mode: "insensitive" } },
				{ lastName: { contains: term, mode: "insensitive" } },
				{ nickname: { contains: term, mode: "insensitive" } },
			],
		},
		orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
		take: 25,
		select: {
			id: true,
			firstName: true,
			nickname: true,
			lastName: true,
			birthdate: true,
		},
	});
	const seeMinors = can(user, "people.read_minors");
	return rows
		.filter((p) => seeMinors || !isProtectedMinor(p.birthdate, now))
		.map((p) => ({ id: p.id, name: personName(p) }));
}
