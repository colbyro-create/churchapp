// Reads for family self-service (docs/07 § 119).
import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { inviteState, privateNameLabel } from "./family-rules";

export type MyInviteRow = {
	id: string;
	code: string;
	role: "spouse" | "adult";
	expiresAt: Date;
	/** Sent to someone by name (docs/07 § 120): "Lauren O.", no link. */
	invitedLabel: string | null;
};

/** Open invites for a household (caller checks the person may see it). */
export async function listOpenFamilyInvites(
	householdId: string,
	now = new Date(),
): Promise<MyInviteRow[]> {
	const rows = await db.householdInvite.findMany({
		where: {
			householdId,
			acceptedAt: null,
			revokedAt: null,
			expiresAt: { gt: now },
		},
		orderBy: { createdAt: "desc" },
		select: {
			id: true,
			code: true,
			role: true,
			expiresAt: true,
			acceptedAt: true,
			revokedAt: true,
			invited: { select: { firstName: true, nickname: true, lastName: true } },
		},
	});
	return rows
		.filter((r) => inviteState(r, now) === "open")
		.map((r) => ({
			id: r.id,
			code: r.code,
			role: r.role === "spouse" ? "spouse" : "adult",
			expiresAt: r.expiresAt,
			invitedLabel: r.invited ? privateNameLabel(r.invited) : null,
		}));
}

/** Waiting family changes you asked for (members see "waiting for the office"). */
export async function countMyWaitingFamilyRequests(
	user: AppUser,
): Promise<number> {
	return db.householdRequest.count({
		where: { requestedByUserId: user.id, decidedAt: null },
	});
}

export type FamilyRequestRow = {
	id: string;
	kind: "join" | "child";
	householdId: string;
	householdName: string;
	who: string;
	personId: string | null;
	role: string;
	childBirthdate: string | null;
	requestedBy: string;
	createdAt: Date;
};

export async function countFamilyRequests(user: AppUser): Promise<number> {
	if (!can(user, "household.requests")) return 0;
	return db.householdRequest.count({ where: { decidedAt: null } });
}

export async function listFamilyRequests(
	user: AppUser,
): Promise<FamilyRequestRow[]> {
	requirePermission(user, "household.requests");
	const rows = await db.householdRequest.findMany({
		where: { decidedAt: null },
		orderBy: { createdAt: "asc" },
		take: 200,
		select: {
			id: true,
			kind: true,
			householdId: true,
			personId: true,
			role: true,
			childData: true,
			requestedByUserId: true,
			createdAt: true,
			household: { select: { name: true } },
			person: { select: { firstName: true, lastName: true } },
		},
	});
	const users = new Map(
		(
			await db.user.findMany({
				where: {
					id: { in: [...new Set(rows.map((r) => r.requestedByUserId))] },
				},
				select: { id: true, firstName: true, lastName: true, email: true },
			})
		).map((u) => [
			u.id,
			[u.firstName, u.lastName].filter(Boolean).join(" ") || u.email,
		]),
	);
	return rows.map((r) => {
		const child = (r.childData ?? {}) as {
			firstName?: string;
			lastName?: string;
			birthdate?: string | null;
		};
		return {
			id: r.id,
			kind: r.kind === "child" ? "child" : "join",
			householdId: r.householdId,
			householdName: r.household.name,
			who:
				r.kind === "child"
					? `${child.firstName ?? ""} ${child.lastName ?? ""}`.trim()
					: `${r.person?.firstName ?? ""} ${r.person?.lastName ?? ""}`.trim(),
			personId: r.personId,
			role: r.role,
			childBirthdate: child.birthdate ?? null,
			requestedBy: users.get(r.requestedByUserId) ?? "Someone",
			createdAt: r.createdAt,
		};
	});
}
