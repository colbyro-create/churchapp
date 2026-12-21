// Coral "waiting for you" numbers per leader-app section (docs/07 § 117):
// side menu, phone bar dots and Home launchpad tiles. Counts only — never
// names — and each one only for people who can act on it. Cached per request
// so the layout and Home share one set of queries.

import "server-only";
import { cache } from "react";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { countPendingApprovals } from "@/modules/calendar/queries";
import { countPendingFacilityRequests } from "@/modules/facility/queries";
import { countNewResponses } from "@/modules/forms/queries";
import { countFamilyRequests } from "@/modules/households/family-self-queries";
import { countPendingServeRequests } from "@/modules/scheduling/requests-queries";
import { badgeNote, type SectionBadge } from "./nav-rules";

export type SectionBadges = Record<string, SectionBadge>;

async function safe(p: Promise<number>): Promise<number> {
	try {
		return await p;
	} catch {
		// A badge must never break the page.
		return 0;
	}
}

export const getSectionBadges = cache(
	async (user: AppUser): Promise<SectionBadges> => {
		const [approvals, rooms, responses, serve, groupAsks, regAsks, family] =
			await Promise.all([
				safe(countPendingApprovals(user)),
				can(user, "facility.review")
					? safe(countPendingFacilityRequests(user))
					: 0,
				safe(countNewResponses(user)),
				safe(countPendingServeRequests(user)),
				can(user, "group.edit")
					? safe(
							db.groupMember.count({
								where: { status: "pending", group: { deletedAt: null } },
							}),
						)
					: 0,
				can(user, "registration.edit")
					? safe(
							db.registrationSubmission.count({
								where: {
									awaitingApprovalSince: { not: null },
									registration: { deletedAt: null, archivedAt: null },
								},
							}),
						)
					: 0,
				safe(countFamilyRequests(user)),
			]);
		const counts: Record<string, number> = {
			calendar: approvals + rooms,
			people: responses + family,
			services: serve,
			groups: groupAsks,
			registrations: regAsks,
		};
		return Object.fromEntries(
			Object.entries(counts).map(([k, n]) => [
				k,
				{ count: n, note: badgeNote(k, n) },
			]),
		);
	},
);
