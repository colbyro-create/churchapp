// Next.js proxy (middleware) — route-level auth gate.
//
//   • **Supabase Auth configured** (NEXT_PUBLIC_SUPABASE_URL + anon key):
//     refreshes the session cookie on every request. Public routes
//     (/sign-in, /auth/*, /api/*, /events*, /feeds/*) pass through; everything else needs a
//     verified Supabase user or is redirected to /sign-in?next=…
//     Outside production the `dev-auth-as` cookie short-circuits (Playwright).
//
//   • **Not configured** (local dev, tests): passthrough — getCurrentUser()
//     falls back to the dev stub, which is hard-disabled in production.

import { type NextRequest, NextResponse } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { refreshSupabaseSession } from "@/lib/supabase/proxy-session";

// /events and /feeds are the public event pages and calendar feeds
// (docs/07 § 32); they show only events on public calendars.
const PUBLIC_PREFIXES = ["/sign-in", "/auth/", "/api/", "/events", "/feeds/"];

function isPublicPath(pathname: string): boolean {
	return PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

export default async function proxy(req: NextRequest) {
	const supabase = getSupabaseConfig();
	if (!supabase) {
		return NextResponse.next();
	}

	if (
		process.env.NODE_ENV !== "production" &&
		req.cookies.get("dev-auth-as")?.value
	) {
		return NextResponse.next();
	}

	const { response, userId } = await refreshSupabaseSession(req, supabase);
	if (userId || isPublicPath(req.nextUrl.pathname)) {
		return response;
	}

	const signIn = new URL("/sign-in", req.url);
	const next = req.nextUrl.pathname + req.nextUrl.search;
	if (next !== "/") signIn.searchParams.set("next", next);
	const redirect = NextResponse.redirect(signIn);
	// Keep any refreshed/cleared auth cookies on the redirect.
	for (const cookie of response.cookies.getAll()) {
		redirect.cookies.set(cookie);
	}
	return redirect;
}

export const config = {
	// Run on everything except static files and Next internals.
	matcher: [
		"/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
	],
};
