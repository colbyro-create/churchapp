// Campus reads.
//
// Every user-scoped query starts with `requirePermission`. That's the rule
// from docs/04 § Enforcement rules — server components are still server
// entry points.

import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

export type CampusRow = {
	id: string;
	name: string;
	slug: string;
	address: string | null;
	timezone: string;
	isDefault: boolean;
	isActive: boolean;
};

/**
 * List all campuses (active + inactive). Admin UI wants both; the picker in
 * member-facing UI filters to `isActive: true` itself.
 */
export async function listCampuses(user: AppUser): Promise<CampusRow[]> {
	requirePermission(user, "campus.read");
	return db.campus.findMany({
		orderBy: [{ isActive: "desc" }, { isDefault: "desc" }, { name: "asc" }],
		select: {
			id: true,
			name: true,
			slug: true,
			address: true,
			timezone: true,
			isDefault: true,
			isActive: true,
		},
	});
}

/** Find a campus by id. Returns null if not found. */
export async function getCampus(
	user: AppUser,
	id: string,
): Promise<CampusRow | null> {
	requirePermission(user, "campus.read");
	return db.campus.findUnique({
		where: { id },
		select: {
			id: true,
			name: true,
			slug: true,
			address: true,
			timezone: true,
			isDefault: true,
			isActive: true,
		},
	});
}

/** Resolve the default campus. Used by any UI that needs a campus default. */
export async function getDefaultCampus(
	user: AppUser,
): Promise<CampusRow | null> {
	requirePermission(user, "campus.read");
	return db.campus.findFirst({
		where: { isDefault: true, isActive: true },
		select: {
			id: true,
			name: true,
			slug: true,
			address: true,
			timezone: true,
			isDefault: true,
			isActive: true,
		},
	});
}
