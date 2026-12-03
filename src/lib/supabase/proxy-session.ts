// Session refresh for src/proxy.ts. Runs on every matched request: refreshes
// the Supabase access token if needed and returns the signed-in user (or null).

import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import type { SupabaseConfig } from "./config";

export async function refreshSupabaseSession(
	req: NextRequest,
	config: SupabaseConfig,
): Promise<{ response: NextResponse; userId: string | null }> {
	let response = NextResponse.next({ request: req });
	const supabase = createServerClient(config.url, config.anonKey, {
		cookies: {
			getAll() {
				return req.cookies.getAll();
			},
			setAll(cookiesToSet) {
				for (const { name, value } of cookiesToSet) {
					req.cookies.set(name, value);
				}
				response = NextResponse.next({ request: req });
				for (const { name, value, options } of cookiesToSet) {
					response.cookies.set(name, value, options);
				}
			},
		},
	});
	// getUser() verifies the token with Supabase — never trust getSession()
	// alone for authorization.
	const {
		data: { user },
	} = await supabase.auth.getUser();
	return { response, userId: user?.id ?? null };
}
