// Short invite links (docs/07 § 111): /i/<code> → the thing it invites to.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { openInvite } from "@/modules/invites/links";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Heart City Church",
	robots: { index: false },
};

export default async function InviteLinkPage({
	params,
}: {
	params: Promise<{ code: string }>;
}) {
	const { code } = await params;
	const to = await openInvite(code);
	if (to) redirect(to);
	return (
		<main className="flex flex-col gap-4">
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				This invite link isn&rsquo;t working
			</h1>
			<p className="text-muted-foreground">
				It may have been typed wrong, or what it was for has ended.
			</p>
			<Link
				href="/events"
				className="inline-flex h-12 w-fit items-center rounded-full bg-hc-teal-dark px-6 font-semibold text-white"
			>
				See what&rsquo;s coming up
			</Link>
		</main>
	);
}
