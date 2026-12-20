// Registrations waiting for a leader's yes (docs/07 § 114). registration.view
// to see them; approving / declining needs registration.edit. Children's
// names are hidden without people.read_minors, as on the roster.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";

export type WaitingApproval = {
	id: string;
	number: number;
	since: Date;
	contact: string | null;
	people: string[];
	scholarshipRequested: boolean;
};

export async function listWaitingApproval(
	user: AppUser,
	registrationId: string,
	now = new Date(),
): Promise<WaitingApproval[]> {
	requirePermission(user, "registration.view");
	const seeMinors = can(user, "people.read_minors");
	const subs = await db.registrationSubmission.findMany({
		where: {
			registrationId,
			awaitingApprovalSince: { not: null },
			registration: { deletedAt: null },
		},
		orderBy: { awaitingApprovalSince: "asc" },
		select: {
			id: true,
			number: true,
			awaitingApprovalSince: true,
			scholarshipRequested: true,
			contactPerson: {
				select: { firstName: true, nickname: true, lastName: true },
			},
			registrants: {
				where: { status: { in: ["confirmed", "waitlisted"] } },
				select: {
					status: true,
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
		},
	});
	return subs.map((s) => ({
		id: s.id,
		number: s.number,
		since: s.awaitingApprovalSince ?? now,
		contact: s.contactPerson
			? `${s.contactPerson.nickname || s.contactPerson.firstName} ${s.contactPerson.lastName}`
			: null,
		scholarshipRequested: s.scholarshipRequested,
		people: s.registrants.map((x) => {
			const hidden = !seeMinors && isProtectedMinor(x.person.birthdate, now);
			const name = hidden
				? "Child (hidden)"
				: `${x.person.nickname || x.person.firstName} ${x.person.lastName}`;
			return x.status === "waitlisted" ? `${name} (waitlist)` : name;
		}),
	}));
}
