// Resolves the current app-level user for every request.
//
// Three resolution paths, in priority order:
//
//   1. **Dev-stub cookie** (`dev-auth-as=admin|planner|member`).
//      Only honored when NOT in production. Returns a hardcoded seeded user.
//      Powers Playwright and ad-hoc manual role testing even when Clerk
//      keys are present.
//
//   2. **Real Clerk** (when `CLERK_SECRET_KEY` is set).
//      Reads the Clerk session, looks up the matching local `users` row by
//      `clerk_id`. If no row exists yet (webhook hasn't landed or failed),
//      lazy-create by fetching the profile from Clerk ONCE and upserting
//      into `users`. After lazy-create, the Clerk webhook stays responsible
//      for subsequent updates/deletes — see src/app/api/webhooks/clerk.
//
//   3. **Dev stub via env** (`DEV_AUTH_AS`).
//      Fallback when Clerk isn't configured at all (early dev, tests).
//      Disabled in production by the guard below.
//
// Architecture note: we NEVER call clerkClient for role/permission data —
// that lives locally. Lazy-create is the one and only Clerk-side lookup,
// and it happens at most once per user's lifetime.

import "server-only";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { UnauthorizedError } from "@/lib/auth/errors";
import { db } from "@/lib/db";

export type AppRole = "admin" | "planner" | "member";

export type AppUser = {
	id: string;
	clerkId: string | null;
	role: AppRole;
	firstName: string;
	lastName: string;
	email: string;
	campusId: string | null;
	personId: string | null;
};

// IDs match prisma/seed-fixtures.ts so the dev-stub user resolves to a real
// row when the seeded DB is running.
const DEV_USERS: Record<AppRole, AppUser> = {
	admin: {
		id: "seed-user-admin",
		clerkId: null,
		role: "admin",
		firstName: "Dev",
		lastName: "Admin",
		email: "admin@dev.local",
		campusId: "seed-campus-main",
		personId: "seed-person-admin",
	},
	planner: {
		id: "seed-user-planner",
		clerkId: null,
		role: "planner",
		firstName: "Dev",
		lastName: "Planner",
		email: "planner@dev.local",
		campusId: "seed-campus-main",
		personId: "seed-person-planner",
	},
	member: {
		id: "seed-user-member",
		clerkId: null,
		role: "member",
		firstName: "Dev",
		lastName: "Member",
		email: "member@dev.local",
		campusId: "seed-campus-main",
		personId: "seed-person-member",
	},
};

function isAppRole(value: string | undefined): value is AppRole {
	return value === "admin" || value === "planner" || value === "member";
}

async function readDevAuthCookie(): Promise<string | undefined> {
	try {
		const store = await cookies();
		return store.get("dev-auth-as")?.value;
	} catch {
		return undefined;
	}
}

/**
 * Fetch the user row that matches a Clerk user id, or lazily create one by
 * pulling profile data from Clerk. The result is cached from that point on
 * by the unique `clerk_id` row — subsequent requests are a single DB read.
 */
async function resolveClerkBackedUser(clerkId: string): Promise<AppUser> {
	const existing = await db.user.findFirst({
		where: { clerkId, deletedAt: null },
		select: {
			id: true,
			clerkId: true,
			role: true,
			firstName: true,
			lastName: true,
			email: true,
			campusId: true,
			person: { select: { id: true } },
		},
	});
	if (existing) {
		return {
			id: existing.id,
			clerkId: existing.clerkId,
			role: existing.role,
			firstName: existing.firstName,
			lastName: existing.lastName,
			email: existing.email,
			campusId: existing.campusId,
			personId: existing.person?.id ?? null,
		};
	}

	// Lazy sync: webhook hasn't landed yet (or failed). Pull from Clerk once
	// and upsert. Subsequent requests hit the fast path above.
	const client = await clerkClient();
	const clerkUser = await client.users.getUser(clerkId);
	const primaryEmail =
		clerkUser.emailAddresses.find(
			(e) => e.id === clerkUser.primaryEmailAddressId,
		)?.emailAddress ??
		clerkUser.emailAddresses[0]?.emailAddress ??
		"";

	const created = await db.user.upsert({
		where: { clerkId },
		// Upsert (not create) races safely if the webhook fires between our
		// lookup and this statement.
		update: {},
		create: {
			clerkId,
			email: primaryEmail,
			firstName: clerkUser.firstName ?? "",
			lastName: clerkUser.lastName ?? "",
			role: "member",
		},
		select: {
			id: true,
			clerkId: true,
			role: true,
			firstName: true,
			lastName: true,
			email: true,
			campusId: true,
			person: { select: { id: true } },
		},
	});

	return {
		id: created.id,
		clerkId: created.clerkId,
		role: created.role,
		firstName: created.firstName,
		lastName: created.lastName,
		email: created.email,
		campusId: created.campusId,
		personId: created.person?.id ?? null,
	};
}

export async function getCurrentUser(): Promise<AppUser> {
	const clerkConfigured = Boolean(process.env.CLERK_SECRET_KEY);
	const inProd = process.env.NODE_ENV === "production";

	// ── Path 1: dev-stub cookie override (non-prod only) ────────────────────
	if (!inProd) {
		const cookieRole = await readDevAuthCookie();
		if (cookieRole) {
			if (!isAppRole(cookieRole)) {
				throw new Error(
					`getCurrentUser: dev-auth-as="${cookieRole}" is not valid. Use admin, planner, or member.`,
				);
			}
			return DEV_USERS[cookieRole];
		}
	}

	// ── Path 2: real Clerk ──────────────────────────────────────────────────
	if (clerkConfigured) {
		const { userId: clerkId } = await auth();
		if (!clerkId) {
			throw new UnauthorizedError();
		}
		return resolveClerkBackedUser(clerkId);
	}

	// ── Path 3: dev-stub env fallback ──────────────────────────────────────
	if (inProd) {
		throw new Error(
			"getCurrentUser: dev stub is disabled in production. Configure Clerk (see docs/03-architecture.md Phase 8).",
		);
	}
	const raw = process.env.DEV_AUTH_AS ?? "admin";
	if (!isAppRole(raw)) {
		throw new Error(
			`getCurrentUser: DEV_AUTH_AS="${raw}" is not valid. Use admin, planner, or member.`,
		);
	}
	return DEV_USERS[raw];
}
