import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SCREEN_KINDS, type ScreenKind } from "@/modules/present/channel";
import { ScreenWindow } from "@/modules/present/components/screen-window";
import { STAGE_LAYOUTS, type StageLayout } from "@/modules/present/screens";

export const metadata: Metadata = { title: "Screen" };

export default async function ScreenPage({
	params,
	searchParams,
}: {
	params: Promise<{ planId: string; kind: string }>;
	searchParams: Promise<{
		bg?: string;
		s?: string;
		layout?: string;
		name?: string;
	}>;
}) {
	const [{ planId, kind }, sp] = await Promise.all([params, searchParams]);
	if (!SCREEN_KINDS.includes(kind as ScreenKind)) notFound();
	if (!/^[\w-]{1,64}$/.test(planId)) notFound();
	return (
		<ScreenWindow
			planId={planId}
			kind={kind as ScreenKind}
			bg={sp.bg === "black" ? "black" : "green"}
			screenId={sp.s && /^[a-z0-9-]{1,40}$/.test(sp.s) ? sp.s : null}
			layout={
				STAGE_LAYOUTS.includes(sp.layout as StageLayout)
					? (sp.layout as StageLayout)
					: "singers"
			}
			name={sp.name ? sp.name.slice(0, 40) : undefined}
		/>
	);
}
