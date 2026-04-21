// Audit log reads.
//
// The audit log is append-only — no actions live in this module. Writes come
// from the `audit(...)` helper called inside other modules' transactions.
// See docs/03-architecture.md § Audit logging.
//
// MVP: return the most recent 200 entries. Cursor pagination lands when
// there's enough history to need it.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

export type AuditRow = {
	id: string;
	action: string;
	entityType: string;
	entityId: string;
	metadata: unknown;
	createdAt: Date;
	actor: {
		id: string;
		firstName: string;
		lastName: string;
		email: string;
	};
};

export async function listAuditEntries(
	user: AppUser,
	opts: { limit?: number } = {},
): Promise<AuditRow[]> {
	requirePermission(user, "audit.read");
	const take = Math.min(opts.limit ?? 200, 500);
	return db.auditLog.findMany({
		orderBy: { createdAt: "desc" },
		take,
		select: {
			id: true,
			action: true,
			entityType: true,
			entityId: true,
			metadata: true,
			createdAt: true,
			actor: {
				select: {
					id: true,
					firstName: true,
					lastName: true,
					email: true,
				},
			},
		},
	});
}
