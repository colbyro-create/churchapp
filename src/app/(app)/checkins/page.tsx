// Check-ins home (docs/07 §§ 68, 72, 73): big choices (check kids in, enter
// headcounts, stations, labels, people), then the events the church counts.
// Attendance numbers live on the Attendance tab.

import {
	ChevronRight,
	ClipboardList,
	MonitorSmartphone,
	Plus,
	Settings,
	Sticker,
	Tablet,
	Tag,
	Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { CheckinsTabs } from "@/modules/attendance/components/checkins-tabs";
import { canSeeCheckinPeople } from "@/modules/attendance/people-report";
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

	const run = can(user, "checkin.run");
	const tiles = [
		...(run
			? [
					{
						href: "/station",
						icon: Tablet,
						title: "Check kids in",
						text: "Open the iPad station for the kids desk.",
					},
				]
			: []),
		{
			href: "#events",
			icon: ClipboardList,
			title: "Enter headcounts",
			text: "Pick a service below and type in the numbers.",
		},
		...(run || manage
			? [
					{
						href: "/checkins/stations",
						icon: MonitorSmartphone,
						title: "Stations",
						text: "Set up the iPads and the label printer.",
					},
				]
			: []),
		...(manage
			? [
					{
						href: "/checkins/labels",
						icon: Tag,
						title: "Labels",
						text: "Choose what name tags show, like allergies.",
					},
				]
			: []),
		...(manage
			? [
					{
						href: "/checkins/stickers",
						icon: Sticker,
						title: "Stickers",
						text: "Check in with numbered stickers parents scan. No printer.",
					},
				]
			: []),
		...(canSeeCheckinPeople(user)
			? [
					{
						href: "/checkins/people",
						icon: Users,
						title: "People",
						text: "Who's been checked in, and how often.",
					},
				]
			: []),
	];

	return (
		<main className="flex w-full flex-col gap-5">
			<CheckinsTabs active="checkins" />
			<PageHeader title="Check-ins" description="What would you like to do?" />
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />
			<div
				className={`grid gap-3 sm:grid-cols-2 ${tiles.length > 2 ? "md:grid-cols-3" : ""}`}
			>
				{tiles.map((t) => (
					<Link
						key={t.href}
						href={t.href}
						className="flex items-center gap-4 rounded-2xl border bg-card p-4 transition hover:border-hc-teal hover:bg-muted/40 sm:flex-col sm:items-start sm:p-5"
					>
						<span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-hc-teal/15 text-hc-accent">
							<t.icon className="size-6" aria-hidden="true" />
						</span>
						<span className="min-w-0">
							<span className="block font-bold text-lg">{t.title}</span>
							<span className="block text-muted-foreground text-sm">
								{t.text}
							</span>
						</span>
					</Link>
				))}
			</div>
			<section id="events" className="flex scroll-mt-24 flex-col gap-2">
				<div className="flex items-center justify-between gap-3">
					<h2 className="font-bold font-heading text-lg">What we count</h2>
					{manage ? (
						<Button asChild size="sm" variant="outline">
							<Link href="/checkins/new">
								<Plus className="size-4" aria-hidden="true" />
								Add
							</Link>
						</Button>
					) : null}
				</div>
				{events.length ? (
					<ul className="grid gap-2">
						{events.map((e) => (
							<li
								key={e.id}
								className="flex items-center gap-2 rounded-2xl border bg-card"
							>
								<Link
									href={`/checkins/${e.id}`}
									className="flex min-w-0 flex-1 items-center gap-4 rounded-2xl p-4 hover:bg-muted/40"
								>
									<span className="min-w-0 flex-1">
										<span className="block font-semibold text-base">
											{e.name}
											{e.archived ? (
												<span className="ml-2 rounded-full bg-muted px-2 py-0.5 font-normal text-muted-foreground text-xs">
													Archived
												</span>
											) : null}
										</span>
										<span className="block truncate text-muted-foreground text-sm">
											{e.lastDay
												? `Last count: ${e.lastTotal} on ${periodLabel(e.lastDay, "day")}`
												: "Not counted yet"}
										</span>
									</span>
									<span className="hidden rounded-full bg-hc-teal/15 px-3 py-1 font-semibold text-hc-accent text-sm sm:inline">
										Open
									</span>
									<ChevronRight
										className="size-4 text-muted-foreground sm:hidden"
										aria-hidden="true"
									/>
								</Link>
								{manage ? (
									<Link
										href={`/checkins/${e.id}/settings`}
										aria-label={`${e.name} settings`}
										title="Settings"
										className="mr-2 grid size-10 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
									>
										<Settings className="size-5" aria-hidden="true" />
									</Link>
								) : null}
							</li>
						))}
					</ul>
				) : (
					<p className="rounded-2xl border bg-card p-8 text-center text-muted-foreground text-sm">
						Nothing to count yet.
					</p>
				)}
				<Link
					href={showArchived ? "/checkins" : "/checkins?archived=1"}
					className={`${pillLink}`}
				>
					{showArchived ? "Hide archived" : "Show archived"}
				</Link>
			</section>
		</main>
	);
}
