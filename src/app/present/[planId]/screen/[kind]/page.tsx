import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SCREEN_KINDS, type ScreenKind } from "@/modules/present/channel";
import { ScreenWindow } from "@/modules/present/components/screen-window";

export const metadata: Metadata = { title: "Screen" };

export default async function ScreenPage({
	params,
	searchParams,
}: {
	params: Promise<{ planId: string; kind: string }>;
	searchParams: Promise<{ bg?: string }>;
}) {
	const [{ planId, kind }, sp] = await Promise.all([params, searchParams]);
	if (!SCREEN_KINDS.includes(kind as ScreenKind)) notFound();
	if (!/^[\w-]{1,64}$/.test(planId)) notFound();
	return (
		<ScreenWindow
			planId={planId}
			kind={kind as ScreenKind}
			bg={sp.bg === "black" ? "black" : "green"}
		/>
	);
}
