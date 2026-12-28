// Congregation app — Giving (docs/07 § 33–35, § 82). Just one big "Give now"
// button (pastor, Dec 13 2026: no verse banner, no fund list, no history /
// statement links for now) on a lively brand card: Deep Water → Teal, with
// soft Coral and Sunshine glows and the HC mark. The button opens the
// church's Planning Center (Church Center) giving form in a window over the
// app — Church Center's own modal script — so givers never leave. Card and
// bank details go straight to Planning Center; we never see or store them.
// Inside the phone app (docs/07 § 140) the button opens Safari / the phone's
// browser instead: app stores want donations made outside the app.

import { ExternalLink, Heart, Lock } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Script from "next/script";
import { HcMark } from "@/components/brand/hc-mark";
import {
	CHURCH_CENTER_MODAL_SCRIPT,
	churchGivingUrl,
	isChurchCenter,
} from "@/lib/giving";
import { isNativeApp } from "@/lib/native-app";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Giving" };

export default async function MyGivingPage() {
	const url = churchGivingUrl();
	const inApp = isNativeApp((await headers()).get("user-agent"));
	// The in-app Planning Center window is for the website only.
	const modal = !inApp && isChurchCenter(url);
	return (
		<main className="mx-auto flex min-h-[70dvh] w-full max-w-2xl flex-col justify-center gap-5 py-4">
			{modal ? (
				<Script src={CHURCH_CENTER_MODAL_SCRIPT} strategy="afterInteractive" />
			) : null}
			<section className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-hc-deep via-[#07505e] to-hc-teal px-6 pt-10 pb-8 text-white shadow-2xl">
				{/* Soft brand glows (decoration only). */}
				<div
					aria-hidden="true"
					className="-top-16 -right-16 motion-safe:animate-hc-float absolute -z-10 size-56 rounded-full bg-hc-coral/70 blur-2xl"
				/>
				<div
					aria-hidden="true"
					className="-bottom-20 -left-12 motion-safe:animate-hc-float absolute -z-10 size-60 rounded-full bg-hc-sun/55 blur-2xl [animation-delay:-4s]"
				/>
				<HcMark
					title=""
					className="-right-10 -bottom-6 absolute -z-10 h-40 w-auto rotate-[-8deg] text-white/10"
				/>

				<div className="flex flex-col items-center gap-3 text-center">
					<span className="grid size-16 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
						<HcMark title="" className="h-7 w-auto text-white" />
					</span>
					<h1 className="font-extrabold font-heading text-4xl tracking-tight">
						Giving
					</h1>
					<p className="max-w-xs text-base text-white/85">
						Thank you for being part of what God is doing in Heart City.
					</p>
				</div>

				<div className="relative mt-8">
					<span
						aria-hidden="true"
						className="motion-safe:animate-hc-glow absolute inset-0 rounded-full bg-white/40"
					/>
					<a
						href={url}
						target="_blank"
						rel="noopener noreferrer"
						data-open-in-church-center-modal={modal ? "true" : undefined}
						className="relative flex h-24 items-center justify-center gap-3 rounded-full bg-white font-extrabold font-heading text-3xl text-hc-teal-dark shadow-xl transition hover:bg-hc-sand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-hc-sun active:scale-[0.98]"
					>
						<Heart
							className="size-9 fill-hc-coral text-hc-coral"
							aria-hidden="true"
						/>
						Give now
						{inApp ? (
							<ExternalLink
								className="size-6 text-hc-teal-dark/70"
								aria-hidden="true"
							/>
						) : null}
					</a>
				</div>

				<div className="mt-7 flex justify-center gap-2" aria-hidden="true">
					<span className="h-1.5 w-8 rounded-full bg-hc-coral" />
					<span className="h-1.5 w-8 rounded-full bg-hc-sun" />
					<span className="h-1.5 w-8 rounded-full bg-white/70" />
				</div>
			</section>
			<p className="flex items-center justify-center gap-2 text-center text-muted-foreground text-sm">
				<Lock className="size-4 shrink-0" aria-hidden="true" />
				{inApp
					? "Opens Planning Center's secure giving page in your browser."
					: "Secure giving through Planning Center."}
			</p>
		</main>
	);
}
