// Clerk-hosted sign-in flow. The `[[...sign-in]]` catch-all lets Clerk own
// every step of the flow (factor selection, verification, SSO callback)
// under this one route segment.

import { SignIn } from "@clerk/nextjs";

export const dynamic = "force-dynamic";

export default function SignInPage() {
	return (
		<main className="flex min-h-screen items-center justify-center p-8">
			<SignIn />
		</main>
	);
}
