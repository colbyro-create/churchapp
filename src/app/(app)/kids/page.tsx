// Leader app — Kids take-home lessons (docs/07 § 139): one lesson per week
// (Sunday – Saturday). Parents see Ready weeks in the members app once the
// week's Sunday comes.
import { ChevronRight, Paperclip, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { KidsIcon } from "@/components/brand/tab-icons";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { KidsStatusPill } from "@/modules/kids/components/status-pill";
import { listKidsWeeksForLeaders } from "@/modules/kids/queries";
import { isThisWeek, weekRangeLabel } from "@/modules/kids/rules";

export const metadata: Metadata = { title: "Kids" };
export const dynamic = "force-dynamic";

export default async function KidsLessonsPage({
	searchParams,
}: {
	searchParams: Promise<{ done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "kids.manage")) notFound();
	const { done } = await searchParams;
	const { today, weeks } = await listKidsWeeksForLeaders(user);
	const year = Number(today.slice(0, 4));
	const addButton = (
		<Link
			href="/kids/new"
			className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 font-semibold text-primary-foreground"
		>
			<Plus className="size-5" aria-hidden="true" />
			Add a week
		</Link>
	);
	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				title="Kids lessons"
				description="Each week's lesson for parents to do at home, Sunday to Saturday. Mark a week Ready and it shows in the members app under Kids when its Sunday comes."
				actions={addButton}
			/>
			{done ? (
				<p role="status" className="rounded-xl bg-hc-teal/15 p-3 text-sm">
					{done}
				</p>
			) : null}
			{weeks.length === 0 ? (
				<div className="flex flex-col items-start gap-3 rounded-3xl border border-border bg-card p-6">
					<KidsIcon className="size-8 text-hc-accent" />
					<p className="font-semibold">No lessons yet.</p>
					<p className="text-muted-foreground text-sm">
						Add this Sunday&rsquo;s lesson: the big idea, memory verse, notes
						for parents, and any files or videos from your curriculum.
					</p>
					<Link href="/kids/new" className={pillLink}>
						<Plus aria-hidden="true" />
						Add the first week
					</Link>
				</div>
			) : (
				<ul className="flex flex-col divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card">
					{weeks.map((w) => (
						<li key={w.id}>
							<Link
								href={`/kids/${w.id}`}
								className="flex items-center gap-4 p-4 transition hover:bg-muted"
							>
								<span className="flex w-32 shrink-0 flex-col sm:w-44">
									<span className="font-semibold text-muted-foreground text-xs">
										{isThisWeek(w.weekOf, today) ? "This week" : "Week of"}
									</span>
									<span className="font-bold font-heading">
										{weekRangeLabel(w.weekOf, year)}
									</span>
								</span>
								<span className="flex min-w-0 flex-1 flex-col gap-1">
									<span className="truncate font-semibold text-lg">
										{w.title}
									</span>
									<span className="flex flex-wrap items-center gap-2">
										<KidsStatusPill status={w.status} />
										<span className="inline-flex items-center gap-1 text-muted-foreground text-xs">
											<Paperclip className="size-3.5" aria-hidden="true" />
											{w.itemCount} {w.itemCount === 1 ? "item" : "items"}
										</span>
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
			)}
		</main>
	);
}
