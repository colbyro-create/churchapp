// Sermon series library (docs/07 § 62): every series with its art. Open one
// to change the art and title, or add it to more weeks.
import { MonitorPlay, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrls } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { Msg } from "@/modules/service-planning/components/plan-ui";
import { SeriesArt } from "@/modules/service-planning/components/series-art";
import {
	listSeries,
	type SeriesListRow,
} from "@/modules/service-planning/series-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sermon series" };

function Card({
	s,
	url,
	tz,
}: {
	s: SeriesListRow;
	url: string | undefined;
	tz: string;
}) {
	return (
		<li>
			<Link
				href={`/services/series/${s.id}`}
				className="flex flex-col gap-2 rounded-2xl border bg-card p-2 hover:bg-muted/50"
			>
				<SeriesArt url={url} title={s.title} />
				<span className="px-1 pb-1">
					<span className="block break-words font-semibold">{s.title}</span>
					<span className="block text-muted-foreground text-xs">
						{s.weeks
							? `${s.weeks} ${s.weeks === 1 ? "week" : "weeks"} · ${formatInCampusTz(s.firstAt as Date, tz, "date")}${s.weeks > 1 ? ` – ${formatInCampusTz(s.lastAt as Date, tz, "date")}` : ""}`
							: "No weeks yet"}
					</span>
				</span>
			</Link>
		</li>
	);
}

export default async function SeriesListPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.update")) notFound();
	const { msg } = await searchParams;
	const [rows, { timezone }] = await Promise.all([
		listSeries(user),
		getChurchPlace(),
	]);
	const urls = await signedImageUrls(rows.map((r) => r.imageKey));
	const active = rows.filter((r) => r.isActive);
	const archived = rows.filter((r) => !r.isActive);
	const grid = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4";
	return (
		<main className="flex w-full flex-col gap-5">
			<BackLink href="/services">Services</BackLink>
			<div className="flex flex-wrap items-end gap-3">
				<div className="min-w-0 flex-1">
					<h1 className="font-extrabold font-heading text-2xl tracking-tight">
						Sermon series
					</h1>
					<p className="text-muted-foreground text-sm">
						Set a series' art and title once, then add it to every week it runs.
					</p>
				</div>
				<Button asChild variant="outline">
					<Link href="/services/sermons">
						<MonitorPlay className="size-4" aria-hidden="true" />
						Sermons
					</Link>
				</Button>
				<Button asChild>
					<Link href="/services/series/new">
						<Plus className="size-4" aria-hidden="true" />
						New series
					</Link>
				</Button>
			</div>
			<Msg msg={msg} />
			{active.length === 0 ? (
				<p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground text-sm">
					No series yet. Add your first one — for example "The Table".
				</p>
			) : (
				<ul className={grid}>
					{active.map((s) => (
						<Card
							key={s.id}
							s={s}
							url={s.imageKey ? urls.get(s.imageKey) : undefined}
							tz={timezone}
						/>
					))}
				</ul>
			)}
			{archived.length ? (
				<details className="rounded-2xl border bg-card">
					<summary className="cursor-pointer px-4 py-3 font-medium text-muted-foreground text-sm">
						Archived ({archived.length})
					</summary>
					<ul className={`${grid} border-t p-3`}>
						{archived.map((s) => (
							<Card
								key={s.id}
								s={s}
								url={s.imageKey ? urls.get(s.imageKey) : undefined}
								tz={timezone}
							/>
						))}
					</ul>
				</details>
			) : null}
		</main>
	);
}
