// Congregation app — Giving (docs/07 § 33–35, § 82). One big "Give now"
// button (pastor, Dec 13 2026: no verse banner, no fund list). It opens the
// church's Planning Center (Church Center) giving form in a window over the
// app — Church Center's own modal script — so givers never leave. Card and
// bank details go straight to Planning Center; we never see or store them.

import { ChevronRight, FileText, HandCoins, History, Lock } from "lucide-react";
import type { Metadata } from "next";
import Script from "next/script";
import {
	CHURCH_CENTER_GIVING_HISTORY,
	CHURCH_CENTER_MODAL_SCRIPT,
	CHURCH_CENTER_STATEMENTS,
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
			<Script src={CHURCH_CENTER_MODAL_SCRIPT} strategy="afterInteractive" />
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
			<nav aria-label="My giving" className="flex flex-col gap-3 pt-4">
				<GivingLink
					href={CHURCH_CENTER_GIVING_HISTORY}
					icon={<History className="size-5" aria-hidden="true" />}
					label="Giving history"
				/>
				<GivingLink
					href={CHURCH_CENTER_STATEMENTS}
					icon={<FileText className="size-5" aria-hidden="true" />}
					label="Tax statements"
				/>
			</nav>
		</main>
	);
}

// A plain row link to one of the giver's own Church Center pages.
function GivingLink({
	href,
	icon,
	label,
}: {
	href: string;
	icon: React.ReactNode;
	label: string;
}) {
	return (
		<a
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			data-open-in-church-center-modal="true"
			className="flex min-h-14 items-center gap-3 rounded-2xl border border-border bg-card px-4 font-semibold text-base transition hover:bg-muted"
		>
			<span className="text-hc-accent">{icon}</span>
			<span className="flex-1">{label}</span>
			<ChevronRight
				className="size-5 text-muted-foreground"
				aria-hidden="true"
			/>
		</a>
	);
}
