import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { Operator } from "@/modules/present/components/operator";
import { getDeck } from "@/modules/present/queries";

export const metadata: Metadata = { title: "Run" };

export default async function OperatorPage({
	params,
}: {
	params: Promise<{ planId: string }>;
}) {
	const user = await getCurrentUser();
	const { planId } = await params;
	const deck = await getDeck(user, planId);
	if (!deck) notFound();
	return (
		<Operator
			planId={deck.planId}
			title={deck.title}
			when={deck.when}
			cues={deck.cues}
			backdrops={deck.backdrops}
			library={deck.library}
			announcements={deck.announcements}
			loopSeconds={deck.loopSeconds}
			startsAt={deck.startsAt}
			themes={deck.themes}
		/>
	);
}
