// Reads for the Claude connector (docs/07 § 105). Every one checks the
// same permission as the leader app, and none ever returns a child (18 and
// under): Claude only ever sees adults, by name; children are counted.

import "server-only";
import { NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { minorBirthdateCutoff, notMinorWhere } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { displayName, localDay, whenText } from "./format";

const isMinor = (birthdate: Date | null, now: Date) =>
	birthdate !== null && birthdate > minorBirthdateCutoff(now);

export type PersonHit = {
	id: string;
	name: string;
	email: string | null;
	phone: string | null;
	status: string | null;
};

/** Adults whose name or email matches; at most `limit`. */
export async function findPeople(
	user: AppUser,
	query: string,
	{ limit = 20, now = new Date() }: { limit?: number; now?: Date } = {},
): Promise<PersonHit[]> {
	requirePermission(user, "people.read");
	const words = query.trim().split(/\s+/).filter(Boolean).slice(0, 4);
	if (!words.length) return [];
	const rows = await db.person.findMany({
		where: {
			deletedAt: null,
			AND: [
				notMinorWhere(now),
				...words.map((w) => ({
					OR: [
						{ firstName: { contains: w, mode: "insensitive" as const } },
						{ nickname: { contains: w, mode: "insensitive" as const } },
						{ lastName: { contains: w, mode: "insensitive" as const } },
						{ email: { contains: w, mode: "insensitive" as const } },
					],
				})),
			],
		},
		orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
		take: Math.min(Math.max(limit, 1), 50),
		select: {
			id: true,
			firstName: true,
			nickname: true,
			lastName: true,
			email: true,
			phone: true,
			membershipStatus: { select: { name: true } },
		},
	});
	return rows.map((p) => ({
		id: p.id,
		name: displayName(p),
		email: p.email,
		phone: p.phone,
		status: p.membershipStatus?.name ?? null,
	}));
}

/** One adult's profile, as a leader sees it. Children → not found. */
export async function personProfile(
	user: AppUser,
	id: string,
	now = new Date(),
) {
	requirePermission(user, "people.read");
	const { timezone } = await getChurchPlace();
	const p = await db.person.findFirst({
		where: { id, deletedAt: null },
		select: {
			id: true,
			firstName: true,
			nickname: true,
			lastName: true,
			email: true,
			phone: true,
			birthdate: true,
			anniversary: true,
			joinDate: true,
			addressLine1: true,
			addressLine2: true,
			city: true,
			state: true,
			postalCode: true,
			emailOptOutAt: true,
			membershipStatus: { select: { name: true } },
			household: {
				select: {
					name: true,
					members: {
						where: { deletedAt: null },
						select: {
							id: true,
							firstName: true,
							nickname: true,
							lastName: true,
							birthdate: true,
						},
					},
				},
			},
			tags: {
				where: { tag: { isActive: true } },
				select: { tag: { select: { name: true } } },
			},
			groupMemberships: {
				where: { status: "active", group: { deletedAt: null } },
				select: { role: true, group: { select: { name: true } } },
			},
			servePositions: {
				where: { teamPosition: { isActive: true } },
				select: {
					teamPosition: {
						select: { name: true, defaultMinistry: { select: { name: true } } },
					},
				},
			},
			teamLeads: { select: { ministry: { select: { name: true } } } },
			workflowCards: {
				where: { status: "active", workflow: { deletedAt: null } },
				select: {
					id: true,
					dueAt: true,
					workflow: { select: { name: true } },
					step: { select: { name: true } },
				},
			},
			servicePlanAssignments: {
				where: {
					plan: {
						deletedAt: null,
						event: { deletedAt: null, startsAt: { gte: now } },
					},
				},
				orderBy: { plan: { event: { startsAt: "asc" } } },
				take: 8,
				select: {
					status: true,
					teamPosition: { select: { name: true } },
					plan: {
						select: {
							title: true,
							event: { select: { startsAt: true } },
						},
					},
				},
			},
		},
	});
	if (!p || isMinor(p.birthdate, now)) throw new NotFoundError("Person", id);
	const members = (p.household?.members ?? []).filter((m) => m.id !== p.id);
	const address = [
		p.addressLine1,
		p.addressLine2,
		[p.city, p.state].filter(Boolean).join(", "),
		p.postalCode,
	]
		.filter(Boolean)
		.join(" ");
	return {
		id: p.id,
		name: displayName(p),
		email: p.email,
		phone: p.phone,
		address: address || null,
		status: p.membershipStatus?.name ?? null,
		birthday: p.birthdate ? monthDay(p.birthdate) : null,
		anniversary: p.anniversary ? monthDay(p.anniversary) : null,
		joined: p.joinDate ? p.joinDate.toISOString().slice(0, 10) : null,
		churchEmails: p.emailOptOutAt ? "turned off by them" : "on",
		household: p.household
			? {
					name: p.household.name,
					adults: members
						.filter((m) => !isMinor(m.birthdate, now))
						.map((m) => ({ id: m.id, name: displayName(m) })),
					children: members.filter((m) => isMinor(m.birthdate, now)).length,
				}
			: null,
		tags: can(user, "tags.read") ? p.tags.map((t) => t.tag.name) : [],
		groups: p.groupMemberships.map(
			(g) => `${g.group.name}${g.role === "leader" ? " (leader)" : ""}`,
		),
		serveTeams: [
			...p.teamLeads.map((t) => `${t.ministry.name} (team leader)`),
			...p.servePositions.map(
				(s) =>
					`${s.teamPosition.defaultMinistry?.name ?? "Team"}: ${s.teamPosition.name}`,
			),
		],
		followUps: can(user, "workflow.work")
			? p.workflowCards.map((c) => ({
					cardId: c.id,
					workflow: c.workflow.name,
					step: c.step?.name ?? null,
					due: c.dueAt ? localDay(c.dueAt, timezone) : null,
				}))
			: [],
		upcomingServing: p.servicePlanAssignments.map((a) => ({
			service: a.plan.title,
			when: whenText(a.plan.event.startsAt, null, false, timezone),
			position: a.teamPosition.name,
			status: a.status,
		})),
	};
}

function monthDay(d: Date): string {
	return d.toLocaleDateString("en-US", {
		month: "long",
		day: "numeric",
		timeZone: "UTC",
	});
}
