// Audit log helper.
//
// One table (`audit_log`), one function. Called from sensitive server actions
// INSIDE the transaction that performs the audited change — so the audit row
// is only written if the change itself commits. See docs/03 § Audit logging.
//
// Guidance:
//   • `action` uses dotted identifiers: `campus.updated`, `serviceplan.deleted`.
//   • `entityType` is the Prisma model name: `Campus`, `ServicePlan`, etc.
//   • `metadata` is small — IDs over names/emails. Do NOT dump whole records.

import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import { db as defaultDb } from "@/lib/db";

export type AuditClient =
	| PrismaClient
	| Omit<PrismaClient, `$${string}`>
	| Prisma.TransactionClient;

export type AuditParams = {
	actorUserId: string;
	action: string;
	entityType: string;
	entityId: string;
	metadata?: Prisma.InputJsonValue;
};

/**
 * Write an audit entry. Pass a transaction client if you're inside a tx so the
 * audit row commits atomically with the underlying change.
 *
 * @example
 *   await db.$transaction(async (tx) => {
 *     const updated = await tx.campus.update({ ... });
 *     await audit({ actorUserId: user.id, action: "campus.updated",
 *                   entityType: "Campus", entityId: updated.id }, tx);
 *   });
 */
export async function audit(
	params: AuditParams,
	client: AuditClient = defaultDb,
): Promise<void> {
	await client.auditLog.create({
		data: {
			actorUserId: params.actorUserId,
			action: params.action,
			entityType: params.entityType,
			entityId: params.entityId,
			metadata: params.metadata,
		},
	});
}
