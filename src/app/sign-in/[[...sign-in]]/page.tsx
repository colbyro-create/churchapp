// Sign-in. Uses Supabase Auth when it's configured; until the Supabase keys
// are added in Vercel, the previous Clerk screen is shown instead.

import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { isSupabaseAuthEnabled } from "@/lib/supabase/config";
import { AuthShell } from "@/modules/auth/components/auth-shell";
import { SignInForm } from "@/modules/auth/components/sign-in-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({
	searchParams,
}: {
	searchParams: Promise<{ next?: string; error?: string }>;
}) {
	const params = await searchParams;

	if (!isSupabaseAuthEnabled()) {
		return (
			<main className="flex min-h-screen items-center justify-center p-8">
				<SignIn />
			</main>
		);
	}

	const next = safeNextPath(params.next);
	return (
		<AuthShell>
			{params.error === "link" ? (
				<p
					role="alert"
					className="mb-5 rounded-xl bg-destructive/10 px-3.5 py-2.5 text-destructive text-sm"
				>
					That sign-in link has expired or was already used. Request a new one
					below.
				</p>
			) : null}
			<SignInForm next={next === "/" ? undefined : next} />
		</AuthShell>
	);
}
