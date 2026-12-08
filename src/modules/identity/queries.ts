// Identity reads.
//
// MVP surface: list all non-deleted users, sorted by email. Admin-only.
// `user.role_change` is the permission we gate on — it's admin-only in the
// matrix, which is exactly the scope we need for the admin user-list page.
// If a more granular `user.read` permission ever appears, swap it in.

import "server-only";
import type {
	AppRole,
	AppUser,
	ModuleGrants,
} from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

export type UserRow = {
	id: string;
	email: string;
	firstName: string;
	lastName: string;
	role: AppRole;
	createdAt: Date;
	person: { id: string } | null;
	grants: ModuleGrants;
};

export async function listUsers(user: AppUser): Promise<UserRow[]> {
	requirePermission(user, "user.role_change");
	const rows = await db.user.findMany({
		where: { deletedAt: null },
		orderBy: [{ role: "asc" }, { email: "asc" }],
		select: {
			id: true,
			email: true,
			firstName: true,
			lastName: true,
			role: true,
			createdAt: true,
			person: { select: { id: true } },
			moduleGrants: { select: { module: true, level: true } },
		},
	});
	return rows.map(({ moduleGrants, ...row }) => ({
		...row,
		grants: Object.fromEntries(
			moduleGrants.map((g) => [g.module, g.level]),
		) as ModuleGrants,
	}));
}
