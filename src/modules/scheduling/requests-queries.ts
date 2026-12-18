// Reads for asking to join a serve team (docs/07 § 61).

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { isAdultWithRecord } from "@/modules/groups/chat-access";
import { type JoinState, joinState } from "./request-rules";

export type JoinableTeam = {
	id: string;
	name: string;
	description: string | null;
	/** Team look (docs/07 § 88). */
	icon: string | null;
	color: string | null;
	iconImageKey: string | null;
	/** Off: shown, but people talk to a leader instead of asking here. */
	acceptsRequests: boolean;
	/** Leaders' names (adults only). */
	leaders: string[];
	positions: {
		id: string;
		name: string;
		state: JoinState;
		requestId: string | null;
	}[];
};

export type MyServeOverview = {
	/** Adults with a record may ask; children see a "ask a leader" note. */
	canAsk: boolean;
	teams: JoinableTeam[];
	maxPerMonth: number | null;
};

/** Teams open to sign-ups, with where you stand on each position. */
export async function getMyServeOverview(
	user: AppUser,
): Promise<MyServeOverview> {
	// Signed in with no church record yet: they may still ask — the request
	// makes their Visitor record from their account name (docs/07 § 91).
	const personId = user.personId;
	requirePermission(user, personId ? "serve.self" : "people.create_self");
	const none = Promise.resolve([] as { id: string; teamPositionId: string }[]);
	const [teams, roster, pending, pref, adult] = await Promise.all([
		db.ministry.findMany({
			// Hidden teams (docs/07 § 107) are never listed to the congregation.
			where: { isActive: true, showInApp: true },
			orderBy: { name: "asc" },
			select: {
				id: true,
				name: true,
				description: true,
				icon: true,
				color: true,
				iconImageKey: true,
				acceptsRequests: true,
				leaders: {
					where: { person: { deletedAt: null } },
					orderBy: { createdAt: "asc" },
					select: {
						person: {
							select: {
								firstName: true,
								nickname: true,
								lastName: true,
								birthdate: true,
							},
						},
					},
				},
				teamPositions: {
					where: { isActive: true },
					orderBy: { name: "asc" },
					select: { id: true, name: true },
				},
			},
		}),
		personId
			? db.positionVolunteer.findMany({
					where: { personId },
					select: { id: true, teamPositionId: true },
				})
			: none,
		personId
			? db.serveRequest.findMany({
					where: { personId, status: "pending" },
					select: { id: true, teamPositionId: true },
				})
			: none,
		personId
			? db.servingPreference.findUnique({
					where: { personId },
					select: { maxPerMonth: true },
				})
			: null,
		personId ? isAdultWithRecord(personId) : true,
	]);
	const on = new Set(roster.map((r) => r.teamPositionId));
	const waiting = new Map(pending.map((p) => [p.teamPositionId, p.id]));
	return {
		canAsk: adult,
		maxPerMonth: pref?.maxPerMonth ?? null,
		teams: teams
			.filter((t) => t.teamPositions.length > 0)
			.map((t) => ({
				id: t.id,
				name: t.name,
				description: t.description,
				icon: t.icon,
				color: t.color,
				iconImageKey: t.iconImageKey,
				acceptsRequests: t.acceptsRequests,
				leaders: t.leaders
					.filter((l) => !isProtectedMinor(l.person.birthdate, new Date()))
					.map((l) =>
						`${l.person.nickname || l.person.firstName} ${l.person.lastName}`.trim(),
					),
				positions: t.teamPositions.map((p) => ({
					id: p.id,
					name: p.name,
					state: joinState({
						onRoster: on.has(p.id),
						pending: waiting.has(p.id),
					}),
					requestId: waiting.get(p.id) ?? null,
				})),
			})),
	};
}

/** Your own "how often" (null = no limit). */
export async function getMyServingFrequency(
	user: AppUser,
): Promise<number | null> {
	if (!user.personId) return null;
	const pref = await db.servingPreference.findUnique({
		where: { personId: user.personId },
		select: { maxPerMonth: true },
	});
	return pref?.maxPerMonth ?? null;
}

export type ServeRequestRow = {
	id: string;
	personId: string;
	personName: string;
	email: string | null;
	teamId: string;
	teamName: string;
	positionName: string;
	note: string | null;
	createdAt: Date;
	/** Already serving elsewhere: other positions they're on. */
	alreadyOn: string[];
};

/** Requests waiting for a scheduler, oldest first. */
export async function listPendingServeRequests(
	user: AppUser,
	now = new Date(),
): Promise<ServeRequestRow[]> {
	requirePermission(user, "serviceplan.assign");
	const seeMinors = can(user, "people.read_minors");
	const rows = await db.serveRequest.findMany({
		where: { status: "pending", person: { deletedAt: null } },
		orderBy: { createdAt: "asc" },
		take: 200,
		select: {
			id: true,
			note: true,
			createdAt: true,
			personId: true,
			ministry: { select: { id: true, name: true } },
			teamPosition: { select: { name: true } },
			person: {
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					email: true,
					birthdate: true,
					servePositions: {
						where: { teamPosition: { isActive: true } },
						select: { teamPosition: { select: { name: true } } },
					},
				},
			},
		},
	});
	return rows
		.filter((r) => seeMinors || !isProtectedMinor(r.person.birthdate, now))
		.map((r) => ({
			id: r.id,
			personId: r.personId,
			personName:
				`${r.person.nickname || r.person.firstName} ${r.person.lastName}`.trim(),
			email: r.person.email,
			teamId: r.ministry.id,
			teamName: r.ministry.name,
			positionName: r.teamPosition.name,
			note: r.note,
			createdAt: r.createdAt,
			alreadyOn: r.person.servePositions.map((s) => s.teamPosition.name),
		}));
}

/** How many are waiting (for badges); 0 for anyone who can't decide. */
export async function countPendingServeRequests(
	user: AppUser,
): Promise<number> {
	if (!can(user, "serviceplan.assign")) return 0;
	return db.serveRequest.count({
		where: { status: "pending", person: { deletedAt: null } },
	});
}
