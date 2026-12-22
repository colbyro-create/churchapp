// Put someone on a position's roster, and start any "Someone joins a serve
// team" automations when they're new to that team (docs/07 § 124).

import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fireLater } from "@/modules/workflows/triggers";

type Tx = Prisma.TransactionClient;

export async function addToRoster(
	teamPositionId: string,
	personId: string,
	tx: Tx = db,
): Promise<void> {
	const pos = await tx.teamPosition.findUnique({
		where: { id: teamPositionId },
		select: { defaultMinistryId: true },
	});
	const onTeam = pos?.defaultMinistryId
		? await tx.positionVolunteer.count({
				where: {
					personId,
					teamPosition: { defaultMinistryId: pos.defaultMinistryId },
				},
			})
		: 1;
	await tx.positionVolunteer.upsert({
		where: { teamPositionId_personId: { teamPositionId, personId } },
		update: {},
		create: { teamPositionId, personId },
	});
	if (pos?.defaultMinistryId && onTeam === 0) {
		fireLater({
			kind: "team_joined",
			ministryId: pos.defaultMinistryId,
			personIds: [personId],
		});
	}
}
