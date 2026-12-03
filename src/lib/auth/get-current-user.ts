// Resolves the current app-level user for every request.
//
// Four resolution paths, in priority order:
//
//   1. **Dev-stub cookie** (`dev-auth-as=admin|planner|member`).
//      Only honored when NOT in production. Returns a hardcoded seeded user.
//      Powers Playwright and ad-hoc manual role testing even when Clerk
//      keys are present.
//
//   2. **Supabase Auth** (when NEXT_PUBLIC_SUPABASE_URL + anon key are set).
//      Verifies the session with Supabase, then maps the auth user onto a
//      local `users` row by `auth_user_id` — linking an invited/imported row
//      by confirmed email, or creating a new member row. See auth-link.ts.
//      Roles always come from the local table, never from Supabase.
//
//   3. **Legacy Clerk** (when `CLERK_SECRET_KEY` is set and Supabase isn't).
//      Reads the Clerk session, looks up the matching local `users` row by
//      `clerk_id`. If no row exists yet (webhook hasn't landed or failed),
//      lazy-create by fetching the profile from Clerk ONCE and upserting
//      into `users`. After lazy-create, the Clerk webhook stays responsible
//      for subsequent updates/deletes — see src/app/api/webhooks/clerk.
//
//   4. **Dev stub via env** (`DEV_AUTH_AS`).
//      Fallback when Clerk isn't configured at all (early dev, tests).
//      Disabled in production by the guard below.
//
// Architecture note: we NEVER call clerkClient for role/permission data —
// that lives locally. Lazy-create is the one and only Clerk-side lookup,
// and it happens at most once per user's lifetime.

import "server-only";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { audit } from "@/lib/audit/log";
import { decideAuthLink } from "@/lib/auth/auth-link";
import { UnauthorizedError } from "@/lib/auth/errors";
import { db } from "@/lib/db";
import { isSupabaseAuthEnabled } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AppRole = "admin" | "planner" | "member";

export type AppUser = {
	id: string;
	clerkId: string | null;
	/** Supabase Auth user id, when signed in through Supabase. */
	authUserId?: string | null;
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

const USER_SELECT = {
	id: true,
	clerkId: true,
	authUserId: true,
	role: true,
	firstName: true,
	lastName: true,
	email: true,
	campusId: true,
	deletedAt: true,
	person: { select: { id: true } },
} as const;

/**
 * Map a verified Supabase Auth user onto the local `users` row (see
 * auth-link.ts for the rules). Throws UnauthorizedError when the session
 * can't be mapped safely — e.g. an unconfirmed email or a deleted account.
 */
async function resolveSupabaseBackedUser(): Promise<AppUser> {
	const supabase = await createSupabaseServerClient();
	const {
		data: { user: authUser },
	} = await supabase.auth.getUser();
	if (!authUser) throw new UnauthorizedError();

	const email = authUser.email?.trim().toLowerCase() ?? "";
	const emailConfirmed = Boolean(authUser.email_confirmed_at) && email !== "";

	const byAuthId = await db.user.findUnique({
		where: { authUserId: authUser.id },
		select: USER_SELECT,
	});
	const byEmail =
		byAuthId || !email
			? null
			: await db.user.findFirst({
					where: { email: { equals: email, mode: "insensitive" } },
					select: USER_SELECT,
				});

	const decision = decideAuthLink({
		authUserId: authUser.id,
		emailConfirmed,
		byAuthId,
		byEmail,
	});

	let row: NonNullable<typeof byAuthId>;
	if (decision.kind === "existing" && byAuthId) {
		row = byAuthId;
	} else if (decision.kind === "link") {
		row = await db.$transaction(async (tx) => {
			// Guard against a race: only link if the row is still unclaimed.
			const { count } = await tx.user.updateMany({
				where: { id: decision.userId, authUserId: null, deletedAt: null },
				data: { authUserId: authUser.id },
			});
			if (count !== 1) throw new UnauthorizedError();
			const linked = await tx.user.findUniqueOrThrow({
				where: { id: decision.userId },
				select: USER_SELECT,
			});
			await audit(
				{
					actorUserId: linked.id,
					action: "user.auth_linked",
					entityType: "User",
					entityId: linked.id,
				},
				tx,
			);
			return linked;
		});
	} else if (decision.kind === "create") {
		const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
		const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
		row = await db.$transaction(async (tx) => {
			const created = await tx.user.create({
				data: {
					authUserId: authUser.id,
					email,
					firstName: text(meta.first_name),
					lastName: text(meta.last_name),
					role: "member",
				},
				select: USER_SELECT,
			});
			await audit(
				{
					actorUserId: created.id,
					action: "user.self_signup",
					entityType: "User",
					entityId: created.id,
				},
				tx,
			);
			return created;
		});
	} else {
		throw new UnauthorizedError();
	}

	return {
		id: row.id,
		clerkId: row.clerkId,
		authUserId: row.authUserId,
		role: row.role,
		firstName: row.firstName,
		lastName: row.lastName,
		email: row.email,
		campusId: row.campusId,
		personId: row.person?.id ?? null,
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

	// ── Path 2: Supabase Auth ───────────────────────────────────────────────
	if (isSupabaseAuthEnabled()) {
		return resolveSupabaseBackedUser();
	}

	// ── Path 3: legacy Clerk ────────────────────────────────────────────────
	if (clerkConfigured) {
		const { userId: clerkId } = await auth();
		if (!clerkId) {
			throw new UnauthorizedError();
		}
		return resolveClerkBackedUser(clerkId);
	}

	// ── Path 4: dev-stub env fallback ──────────────────────────────────────
	if (inProd) {
		throw new Error(
			"getCurrentUser: dev stub is disabled in production. Configure Supabase Auth (see docs/07 § 3.2).",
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
