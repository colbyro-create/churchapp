// Dev-mode auth stub.
//
// Phase 0: returns a hardcoded user based on the DEV_AUTH_AS env var
// (admin | planner | member). No DB lookup; no Clerk. This lets us build
// the rest of the MVP before wiring real authentication.
//
// Phase 2: real permission helpers will consume the AppUser shape below.
// Phase 8: the real Clerk-backed path is wired in and the stub is
// retired for production. The stub is hard-guarded off in production below.
//
// See docs/03-architecture.md § "Dev-mode stub" and
// docs/04-permissions-and-roles.md § "Identity model".

import "server-only";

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

const DEV_USERS: Record<AppRole, AppUser> = {
	admin: {
		id: "dev-user-admin",
		clerkId: null,
		role: "admin",
		firstName: "Dev",
		lastName: "Admin",
		email: "admin@dev.local",
		campusId: null,
		personId: null,
	},
	planner: {
		id: "dev-user-planner",
		clerkId: null,
		role: "planner",
		firstName: "Dev",
		lastName: "Planner",
		email: "planner@dev.local",
		campusId: null,
		personId: null,
	},
	member: {
		id: "dev-user-member",
		clerkId: null,
		role: "member",
		firstName: "Dev",
		lastName: "Member",
		email: "member@dev.local",
		campusId: null,
		personId: null,
	},
};

function isAppRole(value: string | undefined): value is AppRole {
	return value === "admin" || value === "planner" || value === "member";
}

export async function getCurrentUser(): Promise<AppUser> {
	const clerkConfigured = Boolean(process.env.CLERK_SECRET_KEY);

	if (process.env.NODE_ENV === "production" && !clerkConfigured) {
		throw new Error(
			"getCurrentUser: dev stub is disabled in production. Configure Clerk (see docs/03-architecture.md Phase 8).",
		);
	}

	if (clerkConfigured) {
		// TODO(Phase 8): swap in the real Clerk-backed lookup.
		// Resolve Clerk userId, look up the local users row by clerk_id, return.
		throw new Error(
			"getCurrentUser: Clerk integration not implemented yet. Unset CLERK_SECRET_KEY to use the dev stub, or complete Phase 8.",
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
