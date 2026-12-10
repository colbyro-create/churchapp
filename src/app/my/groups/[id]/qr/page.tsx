// QR code for a group's own leaders (members app, docs/07 § 45).

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { GroupQrCode } from "@/modules/groups/components/group-qr";
import { groupQr } from "@/modules/groups/qr";
import { getGroupForMember } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Group QR code" };
export const dynamic = "force-dynamic";

export default async function MyGroupQrPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const g = await getGroupForMember(user, id);
	if (!g?.canLead || g.visibility === "private") notFound();
	return (
		<main className="flex flex-col gap-6">
			<Link
				href={`/my/groups/${g.id}`}
				className="font-semibold text-hc-teal-dark text-sm hover:underline"
			>
				← {g.name}
			</Link>
			<header>
				<h1 className="font-extrabold font-heading text-3xl">QR code</h1>
				<p className="text-muted-foreground text-sm">
					Show it at church or print the poster. People scan it with their
					phone&apos;s camera to join (or ask to join) {g.name}.
				</p>
			</header>
			<section className="hc-card p-5">
				<GroupQrCode
					{...(await groupQr(g.id))}
					groupName={g.name}
					scheduleText={g.scheduleText}
				/>
			</section>
		</main>
	);
}
