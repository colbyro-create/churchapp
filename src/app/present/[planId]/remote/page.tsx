import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { RemoteView } from "@/modules/present/components/remote-view";
import { getDeck } from "@/modules/present/queries";

export const metadata: Metadata = { title: "Remote" };

export default async function RemotePage({
	params,
}: {
	params: Promise<{ planId: string }>;
}) {
	const user = await getCurrentUser();
	requirePermission(user, "present.view");
	const { planId } = await params;
	const deck = await getDeck(user, planId);
	if (!deck) notFound();
	return <RemoteView planId={deck.planId} title={deck.title} />;
}
