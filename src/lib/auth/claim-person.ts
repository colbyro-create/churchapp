// Applies decidePersonClaim inside a transaction (see person-claim.ts).

import "server-only";
import type { Prisma } from "@prisma/client";
import { audit } from "@/lib/audit/log";
import { decidePersonClaim } from "@/lib/auth/person-claim";

type Tx = Prisma.TransactionClient;

/**
 * Links (or creates) the Person for a user that has none. Safe to call on
 * every sign-in: it does nothing once the user has a Person.
 * Returns the linked person id, or null when nothing was linked.
 */
export async function claimPersonForUser(
	tx: Tx,
	userId: string,
	today: Date = new Date(),
): Promise<string | null> {
	const user = await tx.user.findUnique({
		where: { id: userId },
		select: {
			id: true,
			email: true,
			firstName: true,
			lastName: true,
			campusId: true,
			deletedAt: true,
			person: { select: { id: true } },
		},
	});
	if (!user || user.deletedAt || user.person || !user.email) return null;

	const candidates = await tx.person.findMany({
		where: {
			email: { equals: user.email, mode: "insensitive" },
			userId: null,
			deletedAt: null,
		},
		select: {
			id: true,
			birthdate: true,
			householdMemberships: { select: { role: true } },
		},
	});
	const decision = decidePersonClaim({
		candidates: candidates.map((c) => ({
			id: c.id,
			birthdate: c.birthdate,
			householdRoles: c.householdMemberships.map((m) => m.role),
		})),
		hasName: user.firstName.trim() !== "" && user.lastName.trim() !== "",
		today,
	});

	if (decision.kind === "link") {
		// Guard against a race: only claim if still unlinked.
		const { count } = await tx.person.updateMany({
			where: { id: decision.personId, userId: null, deletedAt: null },
			data: { userId: user.id },
		});
		if (count !== 1) return null;
		const person = await tx.person.findUniqueOrThrow({
			where: { id: decision.personId },
			select: { firstName: true, lastName: true, campusId: true },
		});
		// Fill in the account's name/campus from the record if blank.
		await tx.user.update({
			where: { id: user.id },
			data: {
				firstName: user.firstName.trim() || person.firstName,
				lastName: user.lastName.trim() || person.lastName,
				campusId: user.campusId ?? person.campusId,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "person.claimed",
				entityType: "Person",
				entityId: decision.personId,
			},
			tx,
		);
		return decision.personId;
	}

	if (decision.kind === "create") {
		const campusId =
			user.campusId ??
			(
				(await tx.campus.findFirst({
					where: { isDefault: true },
					select: { id: true },
				})) ??
				(await tx.campus.findFirstOrThrow({
					where: { isActive: true },
					select: { id: true },
				}))
			).id;
		const person = await tx.person.create({
			data: {
				userId: user.id,
				campusId,
				firstName: user.firstName.trim(),
				lastName: user.lastName.trim(),
				email: user.email,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "person.created_on_signup",
				entityType: "Person",
				entityId: person.id,
			},
			tx,
		);
		return person.id;
	}

	return null;
}
