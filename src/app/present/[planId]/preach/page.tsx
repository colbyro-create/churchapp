import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { PreachView } from "@/modules/present/components/preach-view";
import { getMyAnnotations } from "@/modules/present/live";
import { getDeck } from "@/modules/present/queries";

export const metadata: Metadata = { title: "Preach" };

export default async function PreachPage({
	params,
}: {
	params: Promise<{ planId: string }>;
}) {
	const user = await getCurrentUser();
	const { planId } = await params;
	const deck = await getDeck(user, planId);
	if (!deck) notFound();
	const marks = await getMyAnnotations(user, deck.planId);
	return (
		<PreachView
			planId={deck.planId}
			title={deck.title}
			when={deck.when}
			cues={deck.cues}
			themes={deck.themes}
			initialMarks={marks}
		/>
	);
}
