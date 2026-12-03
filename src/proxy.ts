// Next.js middleware — route-level auth gate.
//
// Modes, in priority order:
//
//   0. **Supabase Auth** (NEXT_PUBLIC_SUPABASE_URL + anon key set).
//      Refreshes the session cookie on every request; public routes
//      (sign-in, /auth/*, webhooks) pass through; everything else needs a
//      verified Supabase user or is redirected to /sign-in?next=…
//      The dev-stub cookie still short-circuits outside production.
//
//   1. **Clerk not configured** (`CLERK_SECRET_KEY` unset).
//      Passthrough — the app runs entirely on the dev-stub via DEV_AUTH_AS.
//      This is what early development and the Playwright e2e suite look like.
//
//   2. **Dev-stub cookie override** (`dev-auth-as` cookie present, non-prod).
//      Passthrough. Playwright uses this to impersonate admin/planner/member
//      without going through a real sign-in flow. `getCurrentUser()` honors
//      the same cookie server-side.
//
//   3. **Real Clerk**. Public routes (sign-in, sign-up, Clerk webhook) are
//      exempted; everything else requires a Clerk session. Unauthenticated
//      callers are redirected to /sign-in.
//
// The dev-stub path is hard-guarded off in production both here and in
// getCurrentUser.

import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { type NextRequest, NextResponse } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { refreshSupabaseSession } from "@/lib/supabase/proxy-session";

const SUPABASE_PUBLIC_PREFIXES = ["/sign-in", "/auth/", "/api/webhooks/"];

function isSupabasePublicPath(pathname: string): boolean {
	return SUPABASE_PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

const isPublicRoute = createRouteMatcher([
	"/sign-in(.*)",
	"/sign-up(.*)",
	"/api/webhooks/(.*)",
]);

const clerkHandler = clerkMiddleware(async (auth, req) => {
	// Dev-stub cookie short-circuit, non-prod only.
	if (process.env.NODE_ENV !== "production") {
		const devCookie = req.cookies.get("dev-auth-as");
		if (devCookie?.value) {
			return NextResponse.next();
		}
	}

	if (!isPublicRoute(req)) {
		await auth.protect();
	}
});

export default async function middleware(
	req: NextRequest,
	event: Parameters<typeof clerkHandler>[1],
) {
	const supabase = getSupabaseConfig();
	if (supabase) {
		if (
			process.env.NODE_ENV !== "production" &&
			req.cookies.get("dev-auth-as")?.value
		) {
			return NextResponse.next();
		}
		const { response, userId } = await refreshSupabaseSession(req, supabase);
		if (userId || isSupabasePublicPath(req.nextUrl.pathname)) {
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

	// If Clerk isn't configured at all, skip it entirely. This keeps early
	// dev and Playwright (e2e env has no Clerk keys) working.
	if (!process.env.CLERK_SECRET_KEY) {
		return NextResponse.next();
	}
	return clerkHandler(req, event);
}

export const config = {
	// Clerk's recommended matcher: run on everything except static files and
	// Next's internals, and always run on API + tRPC routes.
	matcher: [
		"/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
		"/(api|trpc)(.*)",
	],
};
