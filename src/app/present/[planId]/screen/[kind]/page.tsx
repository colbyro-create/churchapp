import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScreenWindow } from "@/modules/present/components/screen-window";

export const metadata: Metadata = { title: "Screen" };

export default async function ScreenPage({
	params,
}: {
	params: Promise<{ planId: string; kind: string }>;
}) {
	const { planId, kind } = await params;
	if (kind !== "projector" && kind !== "stage" && kind !== "lobby") notFound();
	if (!/^[\w-]{1,64}$/.test(planId)) notFound();
	return <ScreenWindow planId={planId} kind={kind} />;
}
