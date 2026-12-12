// Kids check-in station (docs/07 § 69): full screen for an iPad at the
// kids desk — no app menu, big buttons. Needs checkin.run.

import type { Metadata } from "next";
import Link from "next/link";
import { HcMark } from "@/components/brand/hc-mark";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";

export const metadata: Metadata = { title: "Kids check-in" };
export const dynamic = "force-dynamic";

export default async function StationLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const user = await getCurrentUser();
	if (!can(user, "checkin.run")) {
		return (
			<main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
				<HcMark className="h-10 w-auto text-hc-accent" title="" />
				<h1 className="font-bold font-heading text-2xl">Kids check-in</h1>
				<p className="text-muted-foreground">
					You don't have access to run check-in. Ask an admin to turn on
					"Check-ins &amp; attendance" (Edit) for you.
				</p>
				<Link href="/" className="font-semibold text-hc-accent underline">
					Go home
				</Link>
			</main>
		);
	}
	return <div className="min-h-dvh bg-background">{children}</div>;
}
