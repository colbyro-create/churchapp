// Congregation app — Media: sermons, podcast and livestream (Publishing,
// PROJECT_ROADMAP). Placeholder until we connect where the church posts them.

import { CirclePlay, MonitorPlay, Podcast } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Media" };

export default function MyMediaPage() {
	return (
		<main className="flex flex-col gap-5">
			<section className="hc-hero relative overflow-hidden rounded-3xl px-5 py-7 text-white shadow-lg sm:px-8">
				<h2 className="font-extrabold font-heading text-3xl">
					Watch &amp; listen
				</h2>
				<p className="mt-1 max-w-md text-sm text-white/80">
					Catch up on Sunday&rsquo;s message, listen to the podcast on the go,
					or join us live.
				</p>
			</section>
			<section className="grid gap-3 sm:grid-cols-3">
				{[
					{
						icon: CirclePlay,
						title: "Sermons",
						text: "Past messages and series, newest first.",
					},
					{
						icon: Podcast,
						title: "Podcast",
						text: "Listen to every episode right here.",
					},
					{
						icon: MonitorPlay,
						title: "Watch live",
						text: "Join Sunday's service from anywhere.",
					},
				].map((c) => (
					<div
						key={c.title}
						className="flex flex-col gap-2 rounded-3xl border border-border border-dashed p-4"
					>
						<c.icon className="size-6 text-hc-coral" aria-hidden="true" />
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
