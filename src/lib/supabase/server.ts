// Supabase client for Server Components, Server Actions and route handlers.
// Reads/writes the session cookies through next/headers.

import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "./config";

export async function createSupabaseServerClient() {
	const config = getSupabaseConfig();
	if (!config) {
		throw new Error(
			"Supabase Auth is not configured (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).",
		);
	}
	const cookieStore = await cookies();
	return createServerClient(config.url, config.anonKey, {
		cookies: {
			getAll() {
				return cookieStore.getAll();
			},
			setAll(cookiesToSet) {
				try {
					for (const { name, value, options } of cookiesToSet) {
						cookieStore.set(name, value, options);
					}
				} catch {
					// Called from a Server Component, where cookies are read-only.
					// The proxy refreshes the session on every request, so this is safe.
				}
			},
		},
	});
}
