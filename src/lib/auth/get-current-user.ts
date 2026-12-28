// Resolves the current app-level user for every request.
//
// Three resolution paths, in priority order:
//
//   1. **Dev-stub cookie** (`dev-auth-as=admin|planner|member`).
//      Only honored when NOT in production. Returns a hardcoded seeded user.
//      Powers Playwright and ad-hoc manual role testing.
//
//   2. **Supabase Auth** (when NEXT_PUBLIC_SUPABASE_URL + anon key are set).
//      Verifies the session with Supabase, then maps the auth user onto a
//      local `users` row by `auth_user_id` — linking an invited/imported row
//      by confirmed email, or creating a new member row. See auth-link.ts.
//      Roles always come from the local table, never from Supabase.
//
//   3. **Dev stub via env** (`DEV_AUTH_AS`).
//      Fallback when Supabase isn't configured (local dev, tests).
//      Disabled in production by the guard below.
//
// (Clerk was removed in Step 1 — the `clerk_id` column stays, unused, since
// migrations are additive-only.)

import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { audit } from "@/lib/audit/log";
import { decideAuthLink } from "@/lib/auth/auth-link";
import { claimPersonForUser } from "@/lib/auth/claim-person";
import { UnauthorizedError } from "@/lib/auth/errors";
import { isMfaEnforced, mfaStep, TWO_STEP_PATH } from "@/lib/auth/mfa";
import { provisionUserFromAuth } from "@/lib/auth/provision-user";
import { db } from "@/lib/db";
import { isSupabaseAuthEnabled } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ServicesAccessLevel = "auto" | "none" | "member" | "full";

export type AppRole =
	| "admin"
	| "staff"
	| "planner"
	| "leader"
	| "volunteer"
	| "member";

export type AppModule =
	| "people"
	| "services"
	| "calendar"
	| "registrations"
	| "prayer"
	| "checkins"
	| "present"
	| "kids"
	| "groups";
export type GrantLevel = "view" | "edit" | "manage";
/** Per-module access from the `module_grants` table (docs/07 § 3.4). */
export type ModuleGrants = Partial<Record<AppModule, GrantLevel>>;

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
	/** Module grants on top of the role (empty for most people). */
	grants?: ModuleGrants;
	/** Active serve teams this person leads (docs/07 § 95). */
	ledTeamIds?: string[];
	/** Leads a team whose leaders may edit the order of service. */
	ledPlanEditor?: boolean;
	/**
	 * Hand-set Services access (docs/07 § 96): "auto" = from their teams;
	 * "none" / "member" take team-leader rights away; "full" = all of
	 * Services. Ignored for admins.
	 */
	servicesAccess?: ServicesAccessLevel;
	/**
	 * Set when Claude is acting for this person through the leader-app
	 * connector (docs/07 § 105): `can()` then refuses ASSISTANT_BLOCKED.
	 */
	via?: "assistant";
};

// IDs match prisma/seed-fixtures.ts so the dev-stub user resolves to a real
// row when the seeded DB is running.
// The dev stub only offers the three seeded roles.
type DevRole = "admin" | "planner" | "member";

const DEV_USERS: Record<DevRole, AppUser> = {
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

function isDevRole(value: string | undefined): value is DevRole {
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

const USER_SELECT = {
	id: true,
	clerkId: true,
	authUserId: true,
	role: true,
	servicesAccess: true,
	firstName: true,
	lastName: true,
	email: true,
	campusId: true,
	deletedAt: true,
	person: {
		select: {
			id: true,
			teamLeads: {
				where: { ministry: { isActive: true } },
				select: {
					ministryId: true,
					ministry: { select: { editsPlans: true } },
				},
			},
		},
	},
	moduleGrants: { select: { module: true, level: true } },
} as const;

/**
 * Map a verified Supabase Auth user onto the local `users` row (see
 * auth-link.ts for the rules). Throws UnauthorizedError when the session
 * can't be mapped safely — e.g. an unconfirmed email or a deleted account.
 */
async function resolveSupabaseBackedUser(opts: {
	allowPendingMfa: boolean;
}): Promise<AppUser> {
	const supabase = await createSupabaseServerClient();
	const {
		data: { user: authUser },
	} = await supabase.auth.getUser();
	// A cookie that Supabase doesn't accept (signed out elsewhere, account
	// removed): back to sign-in. The proxy only reads the cookie.
	if (!authUser) redirect("/sign-in");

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
		row = await provisionUserFromAuth(
			{
				authUserId: authUser.id,
				email,
				firstName: text(meta.first_name),
				lastName: text(meta.last_name),
			},
			USER_SELECT,
		);
	} else {
		throw new UnauthorizedError();
	}

	// Accounts made before their record was imported (or linked by hand
	// earlier) get linked on a later sign-in. No-op once linked — docs/07 § 21.
	if (!row.person) {
		const userId = row.id;
		const personId = await db.$transaction((tx) =>
			claimPersonForUser(tx, userId),
		);
		if (personId) {
			row = await db.user.findUniqueOrThrow({
				where: { id: userId },
				select: USER_SELECT,
			});
		}
	}

	// Two-step verification gate (docs/07 § 3.2): admins/staff without a
	// verified second factor — or anyone who has one but hasn't entered a code
	// this session — can only reach the two-step page. Reads the session JWT;
	// no network call.
	// Off until MFA_ENFORCEMENT=on is set in Vercel (see isMfaEnforced).
	if (!opts.allowPendingMfa && isMfaEnforced()) {
		const { data: aal } =
			await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
		const step = mfaStep({
			role: row.role,
			currentLevel: aal?.currentLevel ?? null,
			hasVerifiedFactor: aal?.nextLevel === "aal2",
		});
		if (step !== "ok") redirect(TWO_STEP_PATH);
	}

	return toAppUser(row);
}

type UserRow = NonNullable<
	Awaited<ReturnType<typeof db.user.findFirst<{ select: typeof USER_SELECT }>>>
>;

/** Maps a `users` row to an AppUser, with the teams they lead (§ 95/96). */
function toAppUser(row: UserRow): AppUser {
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
		grants: Object.fromEntries(
			row.moduleGrants.map((g) => [g.module, g.level]),
		) as ModuleGrants,
		servicesAccess: row.servicesAccess,
		...ledTeamsOf(row.person?.teamLeads ?? [], row.servicesAccess),
	};
}

/**
 * Loads an account by id the same way sign-in does — roles, grants, led
 * teams, hand-set Services access. For tests and background jobs only;
 * request code uses getCurrentUser().
 */
export async function appUserById(id: string): Promise<AppUser | null> {
	const row = await db.user.findFirst({
		where: { id, deletedAt: null },
		select: USER_SELECT,
	});
	return row ? toAppUser(row) : null;
}

/**
 * The account linked to a Supabase Auth user, loaded like sign-in does.
 * Only already-linked, not-deleted accounts — never links or creates one.
 * For the Claude connector (docs/07 § 105).
 */
export async function appUserByAuthId(
	authUserId: string,
): Promise<AppUser | null> {
	const row = await db.user.findFirst({
		where: { authUserId, deletedAt: null },
		select: USER_SELECT,
	});
	return row ? toAppUser(row) : null;
}

/** Dev stub users: look up the teams their seeded person leads. */
async function withDevTeams(u: AppUser): Promise<AppUser> {
	if (!u.personId) return u;
	try {
		const [leads, row] = await Promise.all([
			db.teamLeader.findMany({
				where: { personId: u.personId, ministry: { isActive: true } },
				select: {
					ministryId: true,
					ministry: { select: { editsPlans: true } },
				},
			}),
			db.user.findUnique({
				where: { id: u.id },
				select: { servicesAccess: true },
			}),
		]);
		const level = row?.servicesAccess ?? "auto";
		return { ...u, servicesAccess: level, ...ledTeamsOf(leads, level) };
	} catch {
		return u;
	}
}

/** Teams this person leads, and whether any lets leaders edit the order. */
export function ledTeamsOf(
	leads: { ministryId: string; ministry: { editsPlans: boolean } }[],
	level: ServicesAccessLevel = "auto",
): Pick<AppUser, "ledTeamIds" | "ledPlanEditor"> {
	// Hand-set "none" / "team member" takes team-leader rights away (§ 96).
	if (level === "none" || level === "member") {
		return { ledTeamIds: [], ledPlanEditor: false };
	}
	return {
		ledTeamIds: leads.map((l) => l.ministryId),
		ledPlanEditor: leads.some((l) => l.ministry.editsPlans),
	};
}

/**
 * @param opts.allowPendingMfa Only for the two-step page and its actions:
 *   resolve the user even when they still owe a second factor.
 */
export async function getCurrentUser(
	opts: { allowPendingMfa?: boolean } = {},
): Promise<AppUser> {
	return resolveCurrentUser(opts.allowPendingMfa ?? false);
}

/**
 * Once per request: the layout, the page and its queries all ask for the
 * user, and each ask used to be a round trip to Supabase Auth plus database
 * reads. React's cache() shares one answer for the whole request.
 */
const resolveCurrentUser = cache(async function resolveCurrentUser(
	allowPendingMfa: boolean,
): Promise<AppUser> {
	const inProd = process.env.NODE_ENV === "production";

	// ── Path 1: dev-stub cookie override (non-prod only) ────────────────────
	if (!inProd) {
		const cookieRole = await readDevAuthCookie();
		if (cookieRole) {
			if (!isDevRole(cookieRole)) {
				throw new Error(
					`getCurrentUser: dev-auth-as="${cookieRole}" is not valid. Use admin, planner, or member.`,
				);
			}
			return withDevTeams(DEV_USERS[cookieRole]);
		}
	}

	// ── Path 2: Supabase Auth ───────────────────────────────────────────────
	if (isSupabaseAuthEnabled()) {
		return resolveSupabaseBackedUser({ allowPendingMfa });
	}

	// ── Path 3: dev-stub env fallback ──────────────────────────────────────
	if (inProd) {
		throw new Error(
			"getCurrentUser: dev stub is disabled in production. Configure Supabase Auth (see docs/07 § 3.2).",
		);
	}
	const raw = process.env.DEV_AUTH_AS ?? "admin";
	if (!isDevRole(raw)) {
		throw new Error(
			`getCurrentUser: DEV_AUTH_AS="${raw}" is not valid. Use admin, planner, or member.`,
		);
	}
	return withDevTeams(DEV_USERS[raw]);
});
