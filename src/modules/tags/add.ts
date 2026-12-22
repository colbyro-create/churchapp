// Give a tag to people, and start any "Someone gets a tag" automations for
// the ones who didn't have it yet (docs/07 § 124).

import "server-only";
import type { Prisma } from "@prisma/client";
import { fireLater } from "@/modules/workflows/triggers";

type Tx = Prisma.TransactionClient;

/** Returns the people who newly got the tag. */
export async function addTagToPeople(
	tx: Tx,
	tagId: string,
	personIds: ReadonlyArray<string>,
	from: {
		createdByUserId: string | null;
		sourceGroupId?: string;
		sourceRegistrationId?: string;
	},
): Promise<string[]> {
	const ids = [...new Set(personIds)];
	if (ids.length === 0) return [];
	const had = await tx.personTag.findMany({
		where: { tagId, personId: { in: ids } },
		select: { personId: true },
	});
	const hadSet = new Set(had.map((h) => h.personId));
	const fresh = ids.filter((id) => !hadSet.has(id));
	if (fresh.length === 0) return [];
	await tx.personTag.createMany({
		data: fresh.map((personId) => ({ personId, tagId, ...from })),
		skipDuplicates: true,
	});
	fireLater({ kind: "tag_added", tagId, personIds: fresh });
	return fresh;
}
