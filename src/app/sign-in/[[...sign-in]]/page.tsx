// Sign-in (Supabase Auth). Without the Supabase keys (local dev) the app
// runs on the dev stub, so this page just says so.

import type { Metadata } from "next";
import Link from "next/link";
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
			<AuthShell>
				<p className="text-center text-muted-foreground text-sm">
					Sign-in isn&rsquo;t set up on this copy of the app (no Supabase keys).
					You&rsquo;re using the developer stand-in account.{" "}
					<Link href="/" className="text-primary underline">
						Go to the app
					</Link>
				</p>
			</AuthShell>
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
