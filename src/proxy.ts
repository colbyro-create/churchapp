// Next.js proxy (middleware) — route-level auth gate.
//
//   • **Supabase Auth configured** (NEXT_PUBLIC_SUPABASE_URL + anon key):
//     refreshes the session cookie on every request. Public routes
//     (/sign-in, /auth/*, /api/*, /events*, /feeds/*, /rent, /forms/*, /signup/*, /join/*) pass through;
//     /my/groups/<id> and /my/signups/<id> send signed-out visitors to their
//     public guest pages (docs/07 § 55); everything else needs a
//     verified Supabase user or is redirected to /sign-in?next=…
//     Outside production the `dev-auth-as` cookie short-circuits (Playwright).
//
//   • Always: `/` on my.heartcitychurch.net opens the congregation app, and
//     the opened path is passed on in `x-hc-path` (see src/lib/congregation.ts).
//
//   • **Not configured** (local dev, tests): passthrough — getCurrentUser()
//     falls back to the dev stub, which is hard-disabled in production.

import { type NextRequest, NextResponse } from "next/server";
import {
	isCongregationHost,
	isPresentHost,
	MY_HOME,
	PATH_HEADER,
	PRESENT_HOME,
} from "@/lib/congregation";
import { guestPathFor } from "@/lib/guest-paths";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { refreshSupabaseSession } from "@/lib/supabase/proxy-session";

// /rent is the public facility request form (docs/07 § 52).
// /forms/<id> are church forms anyone can fill in (docs/07 § 64).
// /email-settings/<token> is the "stop these emails" link (docs/07 § 67).
// /events and /feeds are the public event pages and calendar feeds
// (docs/07 § 32); they show only events on public calendars.
const PUBLIC_PREFIXES = [
	"/sign-in",
	"/auth/",
	"/api/",
	"/events",
	"/feeds/",
	"/rent",
	"/forms/",
	"/email-settings/",
	"/signup/",
	"/join/",
	"/group-events/",
	"/news/",
	"/i/",
	// Church message email links (docs/07 § 115): mark opened, then sign in.
	"/m/",
	"/sunday",
	// Privacy policy, help page, "your account is deleted" (docs/07 § 140).
	"/privacy",
	"/support",
	"/account-deleted",
	// Claude connector sign-in info (docs/07 § 105); /api/mcp checks its own token.
	"/.well-known/",
];

function isPublicPath(pathname: string): boolean {
	return PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

function passThrough(req: NextRequest, extra: Record<string, string>) {
	const headers = new Headers(req.headers);
	for (const [k, v] of Object.entries(extra)) headers.set(k, v);
	return NextResponse.next({ request: { headers } });
}

export default async function proxy(req: NextRequest) {
	// my.heartcitychurch.net opens the congregation app.
	if (
		req.nextUrl.pathname === "/" &&
		isCongregationHost(req.headers.get("host"))
	) {
		return NextResponse.redirect(new URL(MY_HOME, req.url));
	}
	if (req.nextUrl.pathname === "/" && isPresentHost(req.headers.get("host"))) {
		return NextResponse.redirect(new URL(PRESENT_HOME, req.url));
	}
	const extra = { [PATH_HEADER]: req.nextUrl.pathname + req.nextUrl.search };

	const supabase = getSupabaseConfig();
	if (!supabase) {
		return passThrough(req, extra);
	}

	if (
		process.env.NODE_ENV !== "production" &&
		req.cookies.get("dev-auth-as")?.value
	) {
		return passThrough(req, extra);
	}

	const { response, userId } = await refreshSupabaseSession(
		req,
		supabase,
		extra,
	);
	if (userId || isPublicPath(req.nextUrl.pathname)) {
		return response;
	}

	const guestPath = guestPathFor(req.nextUrl.pathname);
	const signIn = new URL(guestPath ?? "/sign-in", req.url);
	const next = req.nextUrl.pathname + req.nextUrl.search;
	if (!guestPath && next !== "/") signIn.searchParams.set("next", next);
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
