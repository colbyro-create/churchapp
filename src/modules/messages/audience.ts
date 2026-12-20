// Who a church message goes to (docs/07 § 115). Children are never sent
// one: for a group, serve team or registration, the grown-ups in a
// child's household get it instead. Staff only (messages.send).

import "server-only";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { getSavedList, listRuleConditions } from "@/modules/lists/queries";
import { type Audience, type Candidate, planMessageRecipients } from "./rules";

const candidateSelect = {
	id: true,
	userId: true,
	email: true,
	birthdate: true,
	emailOptOutAt: true,
	householdId: true,
	user: { select: { deletedAt: true } },
} as const;

type Row = {
	id: string;
	userId: string | null;
	email: string | null;
	birthdate: Date | null;
	emailOptOutAt: Date | null;
	householdId: string | null;
	user: { deletedAt: Date | null } | null;
};

const toCandidate = (p: Row): Candidate => ({
	personId: p.id,
	userId: p.user && !p.user.deletedAt ? p.userId : null,
	email: p.email,
	birthdate: p.birthdate,
	emailOptOutAt: p.emailOptOutAt,
});

/** People, with each child swapped for their household's grown-ups. */
async function withGrownUps(
	personIds: string[],
	today: Date,
): Promise<{ people: Row[]; children: number }> {
	const people = await db.person.findMany({
		where: { id: { in: [...new Set(personIds)] }, deletedAt: null },
		select: candidateSelect,
	});
	const kids = people.filter((p) => isProtectedMinor(p.birthdate, today));
	const households = [
		...new Set(kids.map((k) => k.householdId).filter((h): h is string => !!h)),
	];
	const grownUps = households.length
		? await db.person.findMany({
				where: {
					deletedAt: null,
					householdMemberships: {
						some: {
							householdId: { in: households },
							role: { in: ["head", "spouse", "adult"] },
						},
					},
				},
				select: candidateSelect,
			})
		: [];
	const adults = [
		...people.filter((p) => !isProtectedMinor(p.birthdate, today)),
		...grownUps.filter((p) => !isProtectedMinor(p.birthdate, today)),
	];
	return { people: adults, children: kids.length };
}

export type ResolvedAudience = {
	label: string;
	audienceId: string | null;
	candidates: Candidate[];
	/** Children left out (their grown-ups get it where we know them). */
	children: number;
};

export async function resolveAudience(
	user: AppUser,
	audience: Audience,
	audienceId: string | null,
	today = new Date(),
): Promise<ResolvedAudience> {
	requirePermission(user, "messages.send");
	const need = () => {
		if (!audienceId) throw new ValidationError("Pick who it's for.", []);
		return audienceId;
	};
	switch (audience) {
		case "everyone": {
			const rows = await db.person.findMany({
				where: {
					deletedAt: null,
					OR: [{ userId: { not: null } }, { email: { not: null } }],
				},
				select: candidateSelect,
			});
			const adults = rows.filter((p) => !isProtectedMinor(p.birthdate, today));
			return {
				label: "Everyone",
				audienceId: null,
				candidates: adults.map(toCandidate),
				children: rows.length - adults.length,
			};
		}
		case "list": {
			const list = await getSavedList(user, need());
			if (!list) throw new NotFoundError("List", need());
			const conditions = await listRuleConditions(user, list.rules, today);
			const rows = await db.person.findMany({
				where: { AND: [...conditions, { deletedAt: null }] },
				select: candidateSelect,
			});
			const adults = rows.filter((p) => !isProtectedMinor(p.birthdate, today));
			return {
				label: list.name,
				audienceId: list.id,
				candidates: adults.map(toCandidate),
				children: rows.length - adults.length,
			};
		}
		case "group": {
			const g = await db.group.findFirst({
				where: { id: need(), deletedAt: null },
				select: {
					id: true,
					name: true,
					members: {
						where: { status: "active" },
						select: { personId: true },
					},
				},
			});
			if (!g) throw new NotFoundError("Group", need());
			const { people, children } = await withGrownUps(
				g.members.map((m) => m.personId),
				today,
			);
			return {
				label: g.name,
				audienceId: g.id,
				candidates: people.map(toCandidate),
				children,
			};
		}
		case "team": {
			const t = await db.ministry.findFirst({
				where: { id: need(), isActive: true },
				select: { id: true, name: true },
			});
			if (!t) throw new NotFoundError("Team", need());
			const [roster, leaders] = await Promise.all([
				db.positionVolunteer.findMany({
					where: {
						teamPosition: { defaultMinistryId: t.id, isActive: true },
					},
					select: { personId: true },
				}),
				db.teamLeader.findMany({
					where: { ministryId: t.id },
					select: { personId: true },
				}),
			]);
			const { people, children } = await withGrownUps(
				[...roster, ...leaders].map((r) => r.personId),
				today,
			);
			return {
				label: t.name,
				audienceId: t.id,
				candidates: people.map(toCandidate),
				children,
			};
		}
		case "registration": {
			const r = await db.registration.findFirst({
				where: { id: need() },
				select: {
					id: true,
					name: true,
					event: { select: { name: true } },
					registrants: {
						where: { status: { not: "cancelled" } },
						select: { personId: true },
					},
				},
			});
			if (!r) throw new NotFoundError("Registration", need());
			const { people, children } = await withGrownUps(
				r.registrants.map((x) => x.personId),
				today,
			);
			return {
				label: r.name || r.event?.name || "Sign-up",
				audienceId: r.id,
				candidates: people.map(toCandidate),
				children,
			};
		}
	}
}

/** Counts for the composer: how many people, by app and by email. */
export async function previewAudience(
	user: AppUser,
	audience: Audience,
	audienceId: string | null,
	byEmail: boolean,
	today = new Date(),
) {
	const a = await resolveAudience(user, audience, audienceId, today);
	const plan = planMessageRecipients(a.candidates, today, byEmail);
	return {
		label: a.label,
		people: plan.recipients.length,
		withApp: plan.withApp,
		withEmail: plan.withEmail,
		children: a.children,
	};
}
