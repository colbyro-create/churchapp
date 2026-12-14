// One account's Services access page (docs/07 § 96). Admin only.

import "server-only";
import type {
	AppRole,
	AppUser,
	ServicesAccessLevel,
} from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { accessSummary } from "./services-access-rules";

export type ServicesAccessPage = {
	id: string;
	name: string;
	email: string;
	role: AppRole;
	level: ServicesAccessLevel;
	personId: string | null;
	isMinor: boolean;
	summary: string;
	leads: { teamId: string; teamName: string }[];
	positions: {
		positionId: string;
		positionName: string;
		teamName: string;
	}[];
	teamChoices: { id: string; name: string }[];
	positionChoices: { id: string; name: string; teamName: string }[];
};

export async function getServicesAccess(
	viewer: AppUser,
	userId: string,
): Promise<ServicesAccessPage | null> {
	requirePermission(viewer, "user.role_change");
	const u = await db.user.findFirst({
		where: { id: userId, deletedAt: null },
		select: {
			id: true,
			email: true,
			firstName: true,
			lastName: true,
			role: true,
			servicesAccess: true,
			moduleGrants: {
				where: { module: "services" },
				select: { level: true },
			},
			person: {
				select: {
					id: true,
					birthdate: true,
					teamLeads: {
						where: { ministry: { isActive: true } },
						select: { ministry: { select: { id: true, name: true } } },
					},
					servePositions: {
						where: {
							teamPosition: {
								isActive: true,
								defaultMinistry: { isActive: true },
							},
						},
						select: {
							teamPosition: {
								select: {
									id: true,
									name: true,
									defaultMinistry: { select: { name: true } },
								},
							},
						},
					},
				},
			},
		},
	});
	if (!u) return null;
	const [teams, positions] = await Promise.all([
		db.ministry.findMany({
			where: { isActive: true },
			orderBy: { name: "asc" },
			select: { id: true, name: true },
		}),
		db.teamPosition.findMany({
			where: { isActive: true, defaultMinistry: { isActive: true } },
			orderBy: [{ defaultMinistry: { name: "asc" } }, { name: "asc" }],
			select: {
				id: true,
				name: true,
				defaultMinistry: { select: { name: true } },
			},
		}),
	]);
	const leads = (u.person?.teamLeads ?? []).map((l) => ({
		teamId: l.ministry.id,
		teamName: l.ministry.name,
	}));
	const mine = (u.person?.servePositions ?? []).map((p) => ({
		positionId: p.teamPosition.id,
		positionName: p.teamPosition.name,
		teamName: p.teamPosition.defaultMinistry?.name ?? "Other",
	}));
	const grant = u.moduleGrants[0]?.level ?? null;
	return {
		id: u.id,
		name: `${u.firstName} ${u.lastName}`.trim() || u.email,
		email: u.email,
		role: u.role,
		level: u.servicesAccess,
		personId: u.person?.id ?? null,
		isMinor: u.person
			? isProtectedMinor(u.person.birthdate, new Date())
			: false,
		summary: accessSummary({
			role: u.role,
			level: u.servicesAccess,
			leads: leads.map((l) => l.teamName),
			onTeams: [...new Set(mine.map((p) => p.teamName))],
			servicesGrant: grant as "view" | "edit" | "manage" | null,
		}),
		leads,
		positions: mine,
		teamChoices: teams.filter((t) => !leads.some((l) => l.teamId === t.id)),
		positionChoices: positions
			.filter((p) => !mine.some((m) => m.positionId === p.id))
			.map((p) => ({
				id: p.id,
				name: p.name,
				teamName: p.defaultMinistry?.name ?? "Other",
			})),
	};
}
