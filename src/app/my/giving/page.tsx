// Congregation app — Giving. "Give" opens the church's secure Planning
// Center giving page (GIVING_URL); we never see or store card details.
// Giving history and statements come once Planning Center Giving is
// connected (needs a Planning Center key in Vercel).

import {
	ExternalLink,
	FileText,
	HandCoins,
	History,
	Repeat,
} from "lucide-react";
import type { Metadata } from "next";
import { givingUrl } from "@/lib/giving";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Giving" };

export default function MyGivingPage() {
	const url = givingUrl();
	return (
		<main className="flex flex-col gap-5">
			<section className="hc-hero relative overflow-hidden rounded-3xl px-5 py-7 text-white shadow-lg sm:px-8">
				<p className="font-serif text-hc-sun text-lg italic">
					&ldquo;God loves a cheerful giver.&rdquo;
				</p>
				<p className="text-sm text-white/70">2 Corinthians 9:7</p>
				<h2 className="mt-4 font-extrabold font-heading text-3xl">
					Give to Heart City
				</h2>
				<p className="mt-1 max-w-md text-sm text-white/80">
					Thank you for your generosity. Your gift goes to work right here in
					Angleton and beyond.
				</p>
				{url ? (
					<a
						href={url}
						target="_blank"
						rel="noopener noreferrer"
						className="mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-hc-sun px-6 font-bold font-heading text-hc-deep shadow-sm hover:brightness-105"
					>
						<HandCoins className="size-5" aria-hidden="true" /> Give now
						<ExternalLink className="size-4" aria-hidden="true" />
					</a>
				) : (
					<p className="mt-5 inline-flex rounded-full bg-white/15 px-4 py-2 font-semibold text-sm">
						Online giving is coming soon
					</p>
				)}
			</section>

			{url ? (
				<p className="text-muted-foreground text-sm">
					Giving opens our secure Planning Center giving page. Card and bank
					details are handled there — never stored in this app.
				</p>
			) : null}

			<section className="grid gap-3 sm:grid-cols-3">
				{[
					{
						icon: History,
						title: "Giving history",
						text: "See every gift you've made.",
					},
					{
						icon: FileText,
						title: "Year-end statements",
						text: "Download your records for taxes.",
					},
					{
						icon: Repeat,
						title: "Recurring gifts",
						text: "Set up and manage regular giving.",
					},
				].map((c) => (
					<div
						key={c.title}
						className="flex flex-col gap-2 rounded-3xl border border-border border-dashed p-4"
					>
						<c.icon className="size-6 text-hc-teal" aria-hidden="true" />
						<h3 className="font-bold font-heading">{c.title}</h3>
						<p className="text-muted-foreground text-sm">{c.text}</p>
						<span className="w-fit rounded-full bg-muted px-2.5 py-0.5 font-medium text-muted-foreground text-xs">
							Coming soon
						</span>
					</div>
				))}
			</section>
		</main>
	);
}
