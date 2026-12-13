// Congregation app — Giving (docs/07 § 33–35, § 82). One big "Give now"
// button (pastor, Dec 13 2026: no verse banner, no fund list). It opens the
// church's Planning Center (Church Center) giving form in a window over the
// app — Church Center's own modal script — so givers never leave. Card and
// bank details go straight to Planning Center; we never see or store them.

import { HandCoins, Lock } from "lucide-react";
import type { Metadata } from "next";
import Script from "next/script";
import {
	CHURCH_CENTER_MODAL_SCRIPT,
	churchGivingUrl,
	isChurchCenter,
} from "@/lib/giving";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Giving" };

export default function MyGivingPage() {
	const url = churchGivingUrl();
	const modal = isChurchCenter(url);
	return (
		<main className="flex min-h-[60dvh] flex-col justify-center gap-6">
			{modal ? (
				<Script src={CHURCH_CENTER_MODAL_SCRIPT} strategy="afterInteractive" />
			) : null}
			<h1 className="text-center font-extrabold font-heading text-3xl tracking-tight">
				Giving
			</h1>
			<a
				href={url}
				target="_blank"
				rel="noopener noreferrer"
				data-open-in-church-center-modal={modal ? "true" : undefined}
				className="flex h-20 items-center justify-center gap-3 rounded-3xl bg-hc-teal font-extrabold font-heading text-2xl text-white shadow-xl transition hover:bg-hc-teal/90 active:scale-[0.99]"
			>
				<HandCoins className="size-8" aria-hidden="true" />
				Give now
			</a>
			<p className="flex items-center justify-center gap-2 text-center text-muted-foreground text-xs">
				<Lock className="size-3.5 shrink-0" aria-hidden="true" />
				Secure giving through Planning Center.
			</p>
		</main>
	);
}
