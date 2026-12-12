// Allergies + medical notes (docs/07 § 73). Server-only.
//
// Extra protection (children's medical data):
//   • medical.read / medical.edit — admin + staff for anyone; everyone else
//     only for people in a household where they're a grown-up (or their own
//     notes when they have no household).
//   • Check-in volunteers never get these permissions: the station reads
//     notes only for children in the family being checked in
//     (`medicalForCheckin`, after checkin.run) and prints them on the tag.
//   • Staff views of someone else's family are audited (`medical.viewed`,
//     at most once per person per 30 minutes).

import "server-only";
import { audit } from "@/lib/audit/log";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, type HouseholdFamilyResource } from "@/lib/auth/permissions";
import { minorBirthdateCutoff } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { ADULT_HOUSEHOLD_ROLES } from "@/modules/households/schema";

export type MedicalNotes = {
	allergies: string | null;
	medicalNotes: string | null;
	updatedAt: Date | null;
};

/** Who counts as this person's family for medical.read / medical.edit. */
export async function medicalResource(
	personId: string,
	today = new Date(),
): Promise<HouseholdFamilyResource | null> {
	const p = await db.person.findFirst({
		where: { id: personId, deletedAt: null },
		select: {
			id: true,
			birthdate: true,
			household: {
				select: {
					id: true,
					deletedAt: true,
					memberships: {
						where: { person: { deletedAt: null } },
						select: {
							personId: true,
							role: true,
							person: { select: { birthdate: true } },
						},
					},
				},
			},
		},
	});
	if (!p) return null;
	const cutoff = minorBirthdateCutoff(today);
	const grownUp = (b: Date | null) => b === null || b <= cutoff;
	const h = p.household && p.household.deletedAt === null ? p.household : null;
	if (!h) {
		// No household: only the person themself (when an adult).
		return {
			householdId: "",
			adultPersonIds: grownUp(p.birthdate) ? [p.id] : [],
		};
	}
	return {
		householdId: h.id,
		adultPersonIds: h.memberships
			.filter(
				(m) =>
					ADULT_HOUSEHOLD_ROLES.includes(m.role) && grownUp(m.person.birthdate),
			)
			.map((m) => m.personId),
	};
}

export async function canReadMedical(
	user: AppUser,
	personId: string,
): Promise<boolean> {
	const r = await medicalResource(personId);
	return !!r && can(user, "medical.read", r);
}

export async function canEditMedical(
	user: AppUser,
	personId: string,
): Promise<boolean> {
	const r = await medicalResource(personId);
	return !!r && can(user, "medical.edit", r);
}

/**
 * A person's notes, or null when this user may not see them. Staff reading
 * a family that isn't theirs leaves an audit entry.
 */
export async function getMedical(
	user: AppUser,
	personId: string,
	now = new Date(),
): Promise<MedicalNotes | null> {
	const r = await medicalResource(personId, now);
	if (!r || !can(user, "medical.read", r)) return null;
	const row = await db.personMedical.findUnique({
		where: { personId },
		select: { allergies: true, medicalNotes: true, updatedAt: true },
	});
	const ownFamily =
		user.personId !== null && r.adultPersonIds.includes(user.personId);
	if (!ownFamily && row) {
		const recent = await db.auditLog.count({
			where: {
				actorUserId: user.id,
				action: "medical.viewed",
				entityId: personId,
				createdAt: { gte: new Date(now.getTime() - 30 * 60 * 1000) },
			},
		});
		if (recent === 0)
			await audit({
				actorUserId: user.id,
				action: "medical.viewed",
				entityType: "PersonMedical",
				entityId: personId,
			});
	}
	return {
		allergies: row?.allergies ?? null,
		medicalNotes: row?.medicalNotes ?? null,
		updatedAt: row?.updatedAt ?? null,
	};
}

/**
 * For the kids station only — call after checkin.run has been checked, with
 * the children of the family being checked in. Never used for lists.
 */
export async function medicalForCheckin(
	personIds: string[],
): Promise<Map<string, string>> {
	if (!personIds.length) return new Map();
	const rows = await db.personMedical.findMany({
		where: { personId: { in: personIds } },
		select: { personId: true, allergies: true, medicalNotes: true },
	});
	const out = new Map<string, string>();
	for (const r of rows) {
		const text = [r.allergies, r.medicalNotes].filter(Boolean).join(" · ");
		if (text) out.set(r.personId, text);
	}
	return out;
}
