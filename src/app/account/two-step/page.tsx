import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { MFA_REQUIRED_ROLES } from "@/lib/auth/mfa";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { isSupabaseAuthEnabled } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { signOutAction } from "@/modules/auth/actions";
import { AuthShell } from "@/modules/auth/components/auth-shell";
import {
	EnrollTwoStep,
	VerifyTwoStep,
} from "@/modules/auth/components/two-step-forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Two-step verification" };

// Where getCurrentUser() sends admins/staff (and anyone with an authenticator)
// who still owe a code this session. See src/lib/auth/mfa.ts.
export default async function TwoStepPage({
	searchParams,
}: {
	searchParams: Promise<{ next?: string }>;
}) {
	const next = safeNextPath((await searchParams).next);

	if (!isSupabaseAuthEnabled()) {
		return (
			<AuthShell>
				<p className="text-center text-muted-foreground text-sm">
					Two-step verification needs Supabase sign-in, which isn't set up in
					this environment.
				</p>
			</AuthShell>
		);
	}

	const user = await getCurrentUser({ allowPendingMfa: true });
	const supabase = await createSupabaseServerClient();
	const [{ data: aal }, { data: factors }] = await Promise.all([
		supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
		supabase.auth.mfa.listFactors(),
	]);
	const verified = factors?.totp?.[0];

	let body: React.ReactNode;
	if (aal?.currentLevel === "aal2") {
		body = (
			<div className="flex flex-col gap-4 text-center">
				<h2 className="font-bold text-xl">Two-step verification is on</h2>
				<p className="text-muted-foreground text-sm">
					You'll be asked for a code from your authenticator app when you sign
					in. Lost your phone? Ask an admin to reset it for you.
				</p>
				<Button asChild className="h-11 rounded-full font-semibold text-base">
					<Link href={next}>Go to the app</Link>
				</Button>
			</div>
		);
	} else if (verified) {
		body = <VerifyTwoStep factorId={verified.id} next={next} />;
	} else {
		body = (
			<EnrollTwoStep required={MFA_REQUIRED_ROLES.has(user.role)} next={next} />
		);
	}

	return (
		<AuthShell>
			{body}
			<form action={signOutAction} className="mt-6 text-center">
				<button
					type="submit"
					className="text-muted-foreground text-sm underline"
				>
					Sign out
				</button>
			</form>
		</AuthShell>
	);
}
