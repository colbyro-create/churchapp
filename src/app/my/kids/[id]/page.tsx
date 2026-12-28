// Members app — one week's kids lesson (docs/07 § 139).
import { BookOpen, Lightbulb } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { KidsStatusPill } from "@/modules/kids/components/status-pill";
import { KidsWeekItems } from "@/modules/kids/components/week-items";
import { getKidsWeek } from "@/modules/kids/queries";
import { paragraphs, weekRangeLabel } from "@/modules/kids/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Kids" };

export default async function MyKidsWeekPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const w = await getKidsWeek(user, id);
	if (!w) notFound();
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my/kids">Kids</BackLink>
			{w.status !== "showing" ? (
				<p className="flex flex-wrap items-center gap-2 rounded-xl bg-hc-sun/25 p-3 text-sm">
					<KidsStatusPill status={w.status} />
					Only leaders can see this right now.
				</p>
			) : null}
			<header className="flex flex-col gap-1">
				<p className="font-semibold text-muted-foreground text-sm">
					Week of {weekRangeLabel(w.weekOf)}
				</p>
				<h1 className="font-extrabold font-heading text-3xl leading-tight tracking-tight">
					{w.title}
				</h1>
			</header>
			{w.bigIdea ? (
				<section className="flex items-start gap-3 rounded-3xl bg-hc-sun/25 p-5">
					<Lightbulb
						className="mt-0.5 size-6 shrink-0 text-hc-deep dark:text-hc-sun"
						aria-hidden="true"
					/>
					<div>
						<h2 className="font-bold text-sm">Big idea</h2>
						<p className="font-bold font-heading text-xl leading-snug">
							{w.bigIdea}
						</p>
					</div>
				</section>
			) : null}
			{w.memoryVerse ? (
				<section className="flex items-start gap-3 rounded-3xl bg-hc-deep p-5 text-white">
					<BookOpen
						className="mt-1 size-6 shrink-0 text-hc-teal"
						aria-hidden="true"
					/>
					<div>
						<h2 className="font-bold text-sm text-white/80">Memory verse</h2>
						<p className="font-serif text-xl italic leading-snug">
							&ldquo;{w.memoryVerse}&rdquo;
						</p>
						{w.verseRef ? (
							<p className="mt-1 font-semibold text-hc-teal">{w.verseRef}</p>
						) : null}
					</div>
				</section>
			) : null}
			{w.body ? (
				<section className="hc-card flex flex-col gap-3 p-5">
					<h2 className="font-bold font-heading text-lg">This week at home</h2>
					{paragraphs(w.body).map((p) => (
						<p key={p} className="whitespace-pre-wrap">
							{p}
						</p>
					))}
				</section>
			) : null}
			<KidsWeekItems items={w.items} />
		</main>
	);
}
