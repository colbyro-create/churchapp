// Registrations part 3 reads (docs/07 § 58).
// - Assignments tab: registration.view (changing places needs edit).
// - Check-in: registration.edit.
// - Forms, reminders, assignment set-up, automations: registration.manage.
// - A family's own forms to sign and visible assignments: their sign-up page.
// Children's names are hidden without people.read_minors, as on the roster.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { spotsLeft } from "./extras-rules";

type PersonBits = {
	firstName: string;
	nickname: string | null;
	lastName: string;
	birthdate: Date | null;
};

function shownName(p: PersonBits, seeMinors: boolean, now: Date) {
	const isChild = isProtectedMinor(p.birthdate, now);
	const hidden = isChild && !seeMinors;
	return {
		hidden,
		isChild,
		first: hidden ? "Child" : p.nickname || p.firstName,
		last: hidden ? "(hidden)" : p.lastName,
	};
}

// ─── Assignments ───────────────────────────────────────────────────────────

export type AssignmentType = {
	id: string;
	name: string;
	visibleToAttendees: boolean;
	options: {
		id: string;
		name: string;
		capacity: number | null;
		taken: number;
		left: number | null;
	}[];
};

export type AssignmentRow = {
	id: string;
	first: string;
	last: string;
	hidden: boolean;
	status: "confirmed" | "waitlisted";
	selection: string;
	submissionNumber: number | null;
	/** typeId → optionId */
	places: Record<string, string>;
};

async function assignmentTypes(registrationId: string) {
	const types = await db.registrationAssignmentType.findMany({
		where: { registrationId },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: {
			id: true,
			name: true,
			visibleToAttendees: true,
			options: {
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
				select: {
					id: true,
					name: true,
					capacity: true,
					_count: {
						select: {
							picks: {
								where: {
									registrant: { status: { in: ["confirmed", "waitlisted"] } },
								},
							},
						},
					},
				},
			},
		},
	});
	return types.map((t) => ({
		id: t.id,
		name: t.name,
		visibleToAttendees: t.visibleToAttendees,
		options: t.options.map((o) => ({
			id: o.id,
			name: o.name,
			capacity: o.capacity,
			taken: o._count.picks,
			left: spotsLeft(o.capacity, o._count.picks),
		})),
	}));
}

export async function getAssignmentsBoard(
	user: AppUser,
	registrationId: string,
	now = new Date(),
): Promise<{ types: AssignmentType[]; rows: AssignmentRow[] }> {
	requirePermission(user, "registration.view");
	const seeMinors = can(user, "people.read_minors");
	const [types, people] = await Promise.all([
		assignmentTypes(registrationId),
		db.registrant.findMany({
			where: {
				registrationId,
				status: { in: ["confirmed", "waitlisted"] },
				registration: { deletedAt: null },
			},
			orderBy: [
				{ person: { lastName: "asc" } },
				{ person: { firstName: "asc" } },
			],
			select: {
				id: true,
				status: true,
				selectionType: { select: { name: true } },
				submission: { select: { number: true } },
				person: {
					select: {
						firstName: true,
						nickname: true,
						lastName: true,
						birthdate: true,
					},
				},
				assignments: { select: { typeId: true, optionId: true } },
			},
		}),
	]);
	return {
		types,
		rows: people.map((x) => {
			const n = shownName(x.person, seeMinors, now);
			return {
				id: x.id,
				first: n.first,
				last: n.last,
				hidden: n.hidden,
				status: x.status as "confirmed" | "waitlisted",
				selection: x.selectionType?.name ?? "Standard",
				submissionNumber: x.submission?.number ?? null,
				places: Object.fromEntries(
					x.assignments.map((a) => [a.typeId, a.optionId]),
				),
			};
		}),
	};
}

// ─── Check-in ──────────────────────────────────────────────────────────────

export type CheckInRow = {
	id: string;
	first: string;
	last: string;
	hidden: boolean;
	isChild: boolean;
	selection: string;
	submissionNumber: number | null;
	checkedInAt: Date | null;
	/** "Cabin: Cabin A" etc. */
	places: string[];
};

export async function getCheckIn(
	user: AppUser,
	registrationId: string,
	{ q = "" }: { q?: string } = {},
	now = new Date(),
): Promise<{ rows: CheckInRow[]; total: number; checkedIn: number }> {
	requirePermission(user, "registration.edit");
	const seeMinors = can(user, "people.read_minors");
	const people = await db.registrant.findMany({
		where: {
			registrationId,
			status: "confirmed",
			registration: { deletedAt: null },
		},
		orderBy: [
			{ person: { lastName: "asc" } },
			{ person: { firstName: "asc" } },
		],
		select: {
			id: true,
			checkedInAt: true,
			selectionType: { select: { name: true } },
			submission: { select: { number: true } },
			person: {
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					birthdate: true,
				},
			},
			assignments: {
				orderBy: { type: { sortOrder: "asc" } },
				select: {
					type: { select: { name: true } },
					option: { select: { name: true } },
				},
			},
		},
	});
	const all = people.map((x) => {
		const n = shownName(x.person, seeMinors, now);
		return {
			id: x.id,
			first: n.first,
			last: n.last,
			hidden: n.hidden,
			isChild: n.isChild,
			selection: x.selectionType?.name ?? "Standard",
			submissionNumber: x.submission?.number ?? null,
			checkedInAt: x.checkedInAt,
			places: n.hidden
				? []
				: x.assignments.map((a) => `${a.type.name}: ${a.option.name}`),
		};
	});
	const needle = q.trim().toLowerCase().replace(/^#/, "");
	const rows = needle
		? all.filter(
				(r) =>
					(!r.hidden &&
						`${r.first} ${r.last}`.toLowerCase().includes(needle)) ||
					String(r.submissionNumber ?? "") === needle,
			)
		: all;
	return {
		rows,
		total: all.length,
		checkedIn: all.filter((r) => r.checkedInAt).length,
	};
}

// ─── Set-up (manage) ───────────────────────────────────────────────────────

export async function getAssignmentConfig(
	user: AppUser,
	registrationId: string,
) {
	requirePermission(user, "registration.manage");
	return assignmentTypes(registrationId);
}

export async function getFormsConfig(user: AppUser, registrationId: string) {
	requirePermission(user, "registration.manage");
	return db.registrationAgreement.findMany({
		where: { registrationId },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: {
			id: true,
			title: true,
			body: true,
			isActive: true,
			_count: { select: { signatures: true } },
		},
	});
}

export async function getReminders(user: AppUser, registrationId: string) {
	requirePermission(user, "registration.manage");
	return db.registrationReminder.findMany({
		where: { registrationId },
		orderBy: [{ daysBefore: "desc" }, { createdAt: "asc" }],
		select: {
			id: true,
			daysBefore: true,
			message: true,
			sentAt: true,
			sentCount: true,
		},
	});
}

export async function getAutomations(user: AppUser, registrationId: string) {
	requirePermission(user, "registration.manage");
	const r = await db.registration.findFirst({
		where: { id: registrationId, deletedAt: null },
		select: {
			confirmTagId: true,
			alertEmails: true,
			confirmTag: { select: { name: true } },
			_count: { select: { taggedPeople: true } },
		},
	});
	if (!r) return null;
	const [tags, messages, reminders] = await Promise.all([
		db.tag.findMany({
			where: { isActive: true },
			orderBy: { name: "asc" },
			select: { id: true, name: true },
		}),
		db.registrationMessage.findMany({
			where: { registrationId },
			orderBy: { createdAt: "desc" },
			take: 20,
			select: {
				id: true,
				subject: true,
				audience: true,
				recipientCount: true,
				createdAt: true,
				sentBy: {
					select: {
						email: true,
						person: {
							select: { firstName: true, nickname: true, lastName: true },
						},
					},
				},
			},
		}),
		db.registrationReminder.count({ where: { registrationId } }),
	]);
	return {
		confirmTagId: r.confirmTagId,
		confirmTagName: r.confirmTag?.name ?? null,
		tagged: r._count.taggedPeople,
		alertEmails: r.alertEmails ?? "",
		tags,
		canTag: can(user, "tags.apply"),
		reminders,
		messages: messages.map((m) => ({
			id: m.id,
			subject: m.subject,
			audience: m.audience,
			recipientCount: m.recipientCount,
			createdAt: m.createdAt,
			sentBy: m.sentBy?.person
				? `${m.sentBy.person.nickname || m.sentBy.person.firstName} ${m.sentBy.person.lastName}`
				: (m.sentBy?.email ?? "Someone"),
		})),
	};
}

// ─── Members + guests ──────────────────────────────────────────────────────

export type SignupForm = { id: string; title: string; body: string };

/** Forms people agree to when registering. */
export async function signupForms(
	registrationId: string,
): Promise<SignupForm[]> {
	return db.registrationAgreement.findMany({
		where: { registrationId, isActive: true },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: { id: true, title: true, body: true },
	});
}

/** personId → "Cabin: Cabin A", only for kinds shown to families. */
export async function myAssignments(
	registrationId: string,
	personIds: string[],
): Promise<Record<string, string[]>> {
	if (!personIds.length) return {};
	const rows = await db.registrantAssignment.findMany({
		where: {
			type: { registrationId, visibleToAttendees: true },
			registrant: {
				registrationId,
				personId: { in: personIds },
				status: { in: ["confirmed", "waitlisted"] },
			},
		},
		orderBy: { type: { sortOrder: "asc" } },
		select: {
			registrant: { select: { personId: true } },
			type: { select: { name: true } },
			option: { select: { name: true } },
		},
	});
	const out: Record<string, string[]> = {};
	for (const r of rows) {
		const k = r.registrant.personId;
		out[k] = [...(out[k] ?? []), `${r.type.name}: ${r.option.name}`];
	}
	return out;
}

/** Forms signed on one registration (#1042). */
export async function getSubmissionForms(user: AppUser, submissionId: string) {
	requirePermission(user, "registration.edit");
	return db.registrationAgreementSignature.findMany({
		where: { submissionId },
		orderBy: { signedAt: "asc" },
		select: {
			id: true,
			title: true,
			body: true,
			signedName: true,
			signedAt: true,
		},
	});
}
