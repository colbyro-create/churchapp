// Congregation app — Giving (docs/07 § 33–35). "Give now" opens the
// church's secure Planning Center giving page (GIVING_URL); we never see or
// store card details. Giving history and statements come once Planning
// Center Giving is connected (needs a Planning Center key in Vercel).

import {
	ArrowRight,
	FileText,
	HandCoins,
	History,
	Lock,
	Repeat,
} from "lucide-react";
import type { Metadata } from "next";
import { givingUrl } from "@/lib/giving";
import { Badge } from "@/modules/congregation/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Giving" };

export default function MyGivingPage() {
	const url = givingUrl();
	return (
		<main className="flex flex-col gap-7">
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Giving
				</h1>
				<p className="text-muted-foreground text-sm">
					Thank you for your generosity.
				</p>
			</header>

			<section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-hc-coral to-hc-sun p-6 text-hc-deep shadow-xl">
				<HandCoins
					aria-hidden="true"
					className="-right-6 -bottom-6 absolute size-40 text-white/25"
				/>
				<p className="font-serif text-lg italic">
					&ldquo;God loves a cheerful giver.&rdquo;
				</p>
				<p className="font-semibold text-hc-deep/70 text-xs">
					2 Corinthians 9:7
				</p>
				<h2 className="mt-5 max-w-xs font-extrabold font-heading text-2xl leading-tight">
					Your gift goes to work right here in Angleton and beyond.
				</h2>
				{url ? (
					<a
						href={url}
						target="_blank"
						rel="noopener noreferrer"
						className="relative mt-5 flex h-14 items-center justify-center gap-2 rounded-2xl bg-hc-deep font-bold font-heading text-lg text-white shadow-lg transition hover:bg-hc-deep/90"
					>
						Give now
						<ArrowRight className="size-5" aria-hidden="true" />
					</a>
				) : (
					<p className="relative mt-5 flex h-14 items-center justify-center rounded-2xl bg-white/50 font-bold font-heading">
						Online giving is coming soon
					</p>
				)}
			</section>

			{url ? (
				<p className="-mt-3 flex items-center gap-2 text-muted-foreground text-xs">
					<Lock className="size-3.5 shrink-0" aria-hidden="true" />
					Opens our secure Planning Center giving page. Card and bank details
					are never stored in this app.
				</p>
			) : null}

			<section className="flex flex-col gap-3">
				<h2 className="font-extrabold font-heading text-lg tracking-tight">
					Your giving
				</h2>
				<ul className="hc-card divide-y divide-border overflow-hidden">
					{[
						{
							icon: History,
							title: "Giving history",
							text: "Every gift you've made",
							chip: "bg-hc-teal text-white",
						},
						{
							icon: FileText,
							title: "Year-end statements",
							text: "Your records for taxes",
							chip: "bg-hc-deep text-white",
						},
						{
							icon: Repeat,
							title: "Recurring gifts",
							text: "Set up regular giving",
							chip: "bg-hc-coral text-white",
						},
					].map((c) => (
						<li key={c.title} className="flex items-center gap-3 p-4">
							<span
								className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${c.chip}`}
							>
								<c.icon className="size-5" aria-hidden="true" />
							</span>
							<span className="min-w-0 flex-1">
								<span className="block font-bold font-heading">{c.title}</span>
								<span className="text-muted-foreground text-sm">{c.text}</span>
							</span>
							<Badge tone="muted">Soon</Badge>
						</li>
					))}
				</ul>
			</section>
		</main>
	);
}
