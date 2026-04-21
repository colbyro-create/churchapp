// Next.js middleware — route-level auth gate.
//
// Three modes, in priority order:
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
