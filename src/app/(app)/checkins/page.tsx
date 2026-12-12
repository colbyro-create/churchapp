// Check-ins (docs/07 § 68): the events the church counts (Sunday Morning,
// Heart City Youth…). Part 1 is headcounts; kids check-in stations, rooms
// and name tags come next (part 2).

import { Baby, ChevronRight, Plus, Printer, Tablet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { CheckinsTabs } from "@/modules/attendance/components/checkins-tabs";
import { listCheckinEvents } from "@/modules/attendance/queries";
import { periodLabel } from "@/modules/attendance/report";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const metadata: Metadata = { title: "Check-ins" };
export const dynamic = "force-dynamic";

export default async function CheckinsPage({
	searchParams,
}: {
	searchParams: Promise<{ archived?: string; msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "attendance.view")) notFound();
	const sp = await searchParams;
	const showArchived = sp.archived === "1";
	const events = await listCheckinEvents(user, {
		includeArchived: showArchived,
	});
	const manage = can(user, "attendance.manage");

	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<CheckinsTabs active="checkins" />
				{manage ? (
					<Button asChild size="sm">
						<Link href="/checkins/new">
							<Plus className="size-4" aria-hidden="true" />
							Add event
						</Link>
					</Button>
				) : null}
			</div>
			<header>
				<h1 className="font-extrabold font-heading text-2xl tracking-tight sm:text-3xl">
					Check-ins
				</h1>
				<p className="text-muted-foreground text-sm">
					Events you count. Tap one to enter or fix numbers, or to change its
					groups and who can count.
				</p>
			</header>
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />
			<section className="overflow-hidden rounded-2xl border bg-card">
				{events.length ? (
					<ul className="divide-y">
						{events.map((e) => (
							<li key={e.id}>
								<Link
									href={`/checkins/${e.id}`}
									className="flex items-center gap-4 p-4 hover:bg-muted/40"
								>
									<span className="min-w-0 flex-1">
										<span className="block font-semibold">
											{e.name}
											{e.archived ? (
												<span className="ml-2 rounded-full bg-muted px-2 py-0.5 font-normal text-muted-foreground text-xs">
													Archived
												</span>
											) : null}
										</span>
										<span className="block truncate text-muted-foreground text-sm">
											{e.linkText} · {e.groups.join(", ") || "No groups"}
										</span>
										<span className="block truncate text-muted-foreground text-xs">
											{e.counterTeams.length
												? `Counted by: ${e.counterTeams.join(", ")}`
												: "No counting team yet — only staff can count"}
										</span>
									</span>
									<span className="hidden text-right text-sm sm:block">
										{e.lastDay ? (
											<>
												<span className="block font-bold text-lg tabular-nums">
													{e.lastTotal}
												</span>
												<span className="block text-muted-foreground text-xs">
													{periodLabel(e.lastDay, "day")}
												</span>
											</>
										) : (
											<span className="text-muted-foreground text-xs">
												Not counted yet
											</span>
										)}
									</span>
									<ChevronRight
										className="size-4 text-muted-foreground"
										aria-hidden="true"
									/>
								</Link>
							</li>
						))}
					</ul>
				) : (
					<p className="p-8 text-center text-muted-foreground text-sm">
						No events yet.
					</p>
				)}
			</section>
			<Link
				href={showArchived ? "/checkins" : "/checkins?archived=1"}
				className="w-fit text-muted-foreground text-sm hover:underline"
			>
				{showArchived ? "Hide archived events" : "Show archived events"}
			</Link>
			{can(user, "checkin.run") ? (
				<Link
					href="/station"
					className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-muted/50 sm:p-5"
				>
					<Tablet
						className="size-6 shrink-0 text-hc-accent"
						aria-hidden="true"
					/>
					<span className="min-w-0 flex-1">
						<span className="block font-semibold">Open kids check-in</span>
						<span className="block text-muted-foreground text-sm">
							Full-screen station for the iPad at the kids desk: find a family,
							check in, print tags, pick up by code.
						</span>
					</span>
				</Link>
			) : null}
			<section className="rounded-2xl border border-dashed bg-card/50 p-4 sm:p-5">
				<h2 className="font-semibold">Coming next for kids check-in</h2>
				<ul className="mt-2 grid gap-2 text-muted-foreground text-sm sm:grid-cols-3">
					<li className="flex items-start gap-2">
						<Printer className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
						Labels sized for your label printer, and your own label designs
					</li>
					<li className="flex items-start gap-2">
						<Baby className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
						Allergy and medical notes on tags (kept private)
					</li>
					<li className="flex items-start gap-2">
						<Tablet className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
						Parents check in ahead from the members app
					</li>
				</ul>
			</section>
		</main>
	);
}
