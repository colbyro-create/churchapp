import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { Operator } from "@/modules/present/components/operator";
import {
	getDeck,
	getOperatorEditor,
	getQuickDeck,
} from "@/modules/present/queries";
import { isQuickShow } from "@/modules/present/quick";

export const metadata: Metadata = { title: "Run" };

export default async function OperatorPage({
	params,
}: {
	params: Promise<{ planId: string }>;
}) {
	const user = await getCurrentUser();
	const { planId } = await params;
	// The always-there quick show has no plan: media, tools and Bible only.
	const quick = isQuickShow(planId);
	const [deck, editor] = quick
		? [await getQuickDeck(user), null]
		: await Promise.all([
				getDeck(user, planId),
				getOperatorEditor(user, planId),
			]);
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
			screens={deck.screens}
			macros={deck.macros}
			midi={deck.midi}
			quickShow={quick}
			bible={quick && can(user, "present.edit") && !!process.env.ESV_API_KEY}
			canEdit={!!editor}
			editor={editor ?? undefined}
		/>
	);
}
