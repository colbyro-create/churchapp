// Who Claude is acting for, on the leader-app connector (docs/07 § 105).
//
// Claude signs in through Supabase Auth's OAuth 2.1 server: the person
// approves on our /oauth/consent page, and Claude then sends a Supabase
// access token with every request. Here we check that token with Supabase
// and load the local account it belongs to — only an existing, linked
// account (never link or create one), only admins + staff
// (`assistant.connect`), and always marked `via: "assistant"` so `can()`
// refuses ASSISTANT_BLOCKED (children, medical notes, exports, admin powers).

import "server-only";
import {
	type AppUser,
	appUserByAuthId,
	appUserById,
} from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { getSupabaseConfig } from "@/lib/supabase/config";

export const MCP_PATH = "/api/mcp";
export const RESOURCE_METADATA_PATH = "/.well-known/oauth-protected-resource";

/** The bearer token from an Authorization header, or null. */
export function bearerToken(header: string | null): string | null {
	const m = header?.match(/^Bearer\s+([A-Za-z0-9._~+/=-]{10,4096})$/);
	return m ? m[1] : null;
}

/** Marks a signed-in account as acting through Claude, or null if not allowed. */
export function asAssistant(user: AppUser | null): AppUser | null {
	if (!user || !can(user, "assistant.connect")) return null;
	return { ...user, via: "assistant" };
}

type Fetch = typeof fetch;

/**
 * Ask Supabase who this access token belongs to. Returns the Supabase user
 * id, or null when the token is missing, expired, revoked or not ours.
 */
export async function verifyAccessToken(
	token: string,
	{ fetchImpl = fetch }: { fetchImpl?: Fetch } = {},
): Promise<string | null> {
	const config = getSupabaseConfig();
	if (!config) return null;
	try {
		const res = await fetchImpl(`${config.url}/auth/v1/user`, {
			headers: { apikey: config.anonKey, Authorization: `Bearer ${token}` },
			cache: "no-store",
		});
		if (!res.ok) return null;
		const body = (await res.json()) as { id?: unknown };
		return typeof body.id === "string" && body.id ? body.id : null;
	} catch {
		return null;
	}
}

/** Local dev only (no Supabase): "dev-admin" acts as the seeded admin. */
const DEV_TOKENS: Record<string, string> = {
	"dev-admin-token": "seed-user-admin",
	"dev-planner-token": "seed-user-planner",
	"dev-member-token": "seed-user-member",
};

/**
 * The account Claude acts for, from the request's Authorization header.
 * null → answer 401 so Claude (re)connects.
 */
export async function assistantUserFromHeader(
	header: string | null,
	opts: { fetchImpl?: Fetch } = {},
): Promise<AppUser | null> {
	const token = bearerToken(header);
	if (!token) return null;
	if (!getSupabaseConfig()) {
		if (process.env.NODE_ENV === "production") return null;
		const id = DEV_TOKENS[token];
		return id ? asAssistant(await appUserById(id)) : null;
	}
	const authUserId = await verifyAccessToken(token, opts);
	if (!authUserId) return null;
	return asAssistant(await appUserByAuthId(authUserId));
}

/** Where Claude finds out how to sign in (RFC 9728). */
export function protectedResourceMetadata(origin: string) {
	const config = getSupabaseConfig();
	return {
		resource: `${origin}${MCP_PATH}`,
		authorization_servers: config ? [`${config.url}/auth/v1`] : [],
		bearer_methods_supported: ["header"],
		resource_name: "Heart City leader app",
		resource_documentation: `${origin}/claude`,
	};
}

/** The 401 header that points Claude at the metadata above. */
export function challengeHeader(origin: string): string {
	return `Bearer resource_metadata="${origin}${RESOURCE_METADATA_PATH}"`;
}

/**
 * Whether Supabase's OAuth 2.1 server is switched on (the one-time admin
 * step on /claude). Reads Supabase's public sign-in metadata.
 */
export async function isOAuthServerOn({
	fetchImpl = fetch,
}: {
	fetchImpl?: Fetch;
} = {}): Promise<boolean | null> {
	const config = getSupabaseConfig();
	if (!config) return null;
	try {
		const res = await fetchImpl(
			`${config.url}/.well-known/oauth-authorization-server/auth/v1`,
			{ next: { revalidate: 300 }, signal: AbortSignal.timeout(3000) },
		);
		if (!res.ok) return false;
		const body = (await res.json()) as { authorization_endpoint?: unknown };
		return typeof body.authorization_endpoint === "string";
	} catch {
		return null;
	}
}
