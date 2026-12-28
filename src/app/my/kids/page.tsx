// Members app — Kids (docs/07 § 139): each week's lesson for parents to do
// at home, newest first. A week runs Sunday to the next Saturday.
import { Baby, ChevronRight, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { listKidsWeeksForParents } from "@/modules/kids/queries";
import { isThisWeek, weekRangeLabel } from "@/modules/kids/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Kids" };

export default async function MyKidsPage() {
	const user = await getCurrentUser();
	const { today, weeks } = await listKidsWeeksForParents(user);
	const year = Number(today.slice(0, 4));
	const [first, ...rest] = weeks;
	const current = first && isThisWeek(first.weekOf, today) ? first : null;
	const older = current ? rest : weeks;
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my">Home</BackLink>
			<header className="flex items-start gap-4">
				<span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-hc-coral text-white">
					<Baby className="size-7" aria-hidden="true" />
				</span>
				<div>
					<h1 className="font-extrabold font-heading text-3xl tracking-tight">
						Kids
					</h1>
					<p className="text-muted-foreground text-sm">
						What your kids learned on Sunday, and something to do together at
						home through the week.
					</p>
				</div>
			</header>
			{weeks.length === 0 ? (
				<p className="hc-card p-5 text-muted-foreground">
					This week&rsquo;s lesson isn&rsquo;t up yet. Check back after Sunday!
				</p>
			) : null}
			{current ? (
				<Link
					href={`/my/kids/${current.id}`}
					className="flex flex-col gap-2 rounded-3xl bg-gradient-to-br from-hc-deep to-hc-teal-dark p-5 text-white shadow-sm"
				>
					<span className="inline-flex w-fit items-center gap-1 rounded-full bg-hc-sun px-3 py-1 font-bold text-hc-deep text-xs">
						<Sparkles className="size-3.5" aria-hidden="true" />
						This week · {weekRangeLabel(current.weekOf, year)}
					</span>
					<span className="font-extrabold font-heading text-2xl leading-tight">
						{current.title}
					</span>
					{current.bigIdea ? (
						<span className="text-white/85">{current.bigIdea}</span>
					) : null}
					<span className="mt-1 inline-flex items-center gap-1 font-semibold">
						Open this week
						<ChevronRight className="size-5" aria-hidden="true" />
					</span>
				</Link>
			) : null}
			{older.length ? (
				<section className="flex flex-col gap-2">
					<h2 className="font-bold font-heading text-lg">
						{current ? "Earlier weeks" : "Weeks"}
					</h2>
					<ul className="hc-card flex flex-col divide-y p-0">
						{older.map((w) => (
							<li key={w.id}>
								<Link
									href={`/my/kids/${w.id}`}
									className="flex items-center gap-3 p-4"
								>
									<span className="min-w-0 flex-1">
										<span className="block font-semibold text-muted-foreground text-xs">
											Week of {weekRangeLabel(w.weekOf, year)}
										</span>
										<span className="block truncate font-bold font-heading text-lg">
											{w.title}
										</span>
									</span>
									<ChevronRight
										className="size-5 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>
								</Link>
							</li>
						))}
					</ul>
				</section>
			) : null}
		</main>
	);
}
