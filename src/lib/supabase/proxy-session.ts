// Session refresh for src/proxy.ts. Runs on every matched request: refreshes
// the Supabase access token if needed and returns the session's user id (or
// null). Not a security check — see below.

import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import type { SupabaseConfig } from "./config";

export async function refreshSupabaseSession(
	req: NextRequest,
	config: SupabaseConfig,
	extraHeaders: Record<string, string> = {},
): Promise<{ response: NextResponse; userId: string | null }> {
	// Forward the (possibly refreshed) cookies plus any extra request headers.
	const forward = () => {
		const headers = new Headers(req.headers);
		for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v);
		return NextResponse.next({ request: { headers } });
	};
	let response = forward();
	const supabase = createServerClient(config.url, config.anonKey, {
		cookies: {
			getAll() {
				return req.cookies.getAll();
			},
			setAll(cookiesToSet) {
				for (const { name, value } of cookiesToSet) {
					req.cookies.set(name, value);
				}
				response = forward();
				for (const { name, value, options } of cookiesToSet) {
					response.cookies.set(name, value, options);
				}
			},
		},
	});
	// Speed (docs/07 § 40): getSession() reads the cookie and only calls
	// Supabase when the token needs refreshing, instead of a round trip on
	// every tap. This is just the "send signed-out people to /sign-in"
	// gate — it is NOT authorization. Every page and action still verifies
	// the token with Supabase through getCurrentUser() (getUser()), once per
	// request, and sends unverified sessions to /sign-in.
	const {
		data: { session },
	} = await supabase.auth.getSession();
	return { response, userId: session?.user?.id ?? null };
}
