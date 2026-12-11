// Members app — kids check-in (docs/07 § 50). Placeholder until check-in
// is built (PROJECT_ROADMAP: kids check-in): the button is on Home now so people
// know where it will be.

import { Baby, ShieldCheck, Sticker } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Check-in" };

const STEPS = [
	{
		icon: Baby,
		text: "Pick which of your kids are here this Sunday, right from your phone.",
	},
	{
		icon: Sticker,
		text: "Get their name tags and your pickup tag printed at the kids check-in station.",
	},
	{
		icon: ShieldCheck,
		text: "Only the grown-up with the matching pickup tag can pick them up.",
	},
];

export default function CheckInPage() {
	return (
		<main className="flex flex-col gap-6">
			<Link
				href="/my"
				className="font-semibold text-hc-accent text-sm hover:underline"
			>
				← Home
			</Link>
			<header className="flex flex-col gap-2">
				<h1 className="font-extrabold font-heading text-4xl tracking-tight">
					Kids <span className="text-hc-coral">check-in</span>
				</h1>
				<p className="text-lg text-muted-foreground">
					Coming soon. Until then, please check your kids in at the kids area on
					Sunday.
				</p>
			</header>
			<section className="hc-card flex flex-col gap-4 p-5">
				<p className="font-extrabold font-heading text-xl">What’s coming</p>
				<ul className="flex flex-col gap-4">
					{STEPS.map(({ icon: Icon, text }) => (
						<li key={text} className="flex items-start gap-3.5">
							<span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-hc-sun text-hc-deep">
								<Icon className="size-5" aria-hidden="true" />
							</span>
							<span className="pt-2.5">{text}</span>
						</li>
					))}
				</ul>
			</section>
		</main>
	);
}
