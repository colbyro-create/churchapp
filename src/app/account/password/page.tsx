import type { Metadata } from "next";
import { AuthShell } from "@/modules/auth/components/auth-shell";
import { ChangePasswordForm } from "@/modules/auth/components/change-password-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set your password" };

// Signed-in only: the proxy redirects signed-out visitors to /sign-in, and
// changePasswordAction re-checks the session + permission on the server.
export default function AccountPasswordPage() {
	return (
		<AuthShell>
			<ChangePasswordForm />
		</AuthShell>
	);
}
