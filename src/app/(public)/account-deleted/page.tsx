// Shown after "Delete my account" (docs/07 § 140). Signed out by then.

import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Account deleted" };

export default function AccountDeletedPage() {
	return (
		<main className="flex flex-col items-start gap-4 py-6">
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				Your account is deleted
			</h1>
			<p className="text-lg">
				You've been signed out. Thank you for being part of Heart City. You're
				always welcome back, and you can make a new account any time.
			</p>
			<Button asChild>
				<Link href="/sign-in">Back to sign in</Link>
			</Button>
		</main>
	);
}
