// Sunday run sheet (docs/07 § 101): everything the person running a
// service needs on one iPad screen. Refreshes itself every 30 seconds.

import {
	Baby,
	CircleCheck,
	CircleHelp,
	CircleX,
	Phone,
	UserRoundSearch,
	Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { BackLink } from "@/components/back-link";
import { pillLink } from "@/components/big-tabs";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { untilText } from "@/modules/service-planning/run-rules";
import { getRunSheet } from "@/modules/service-planning/run-sheet";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Run sheet" };

const STATUS = {
	confirmed: {
		label: "Accepted",
		icon: CircleCheck,
		cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
	},
	unconfirmed: {
		label: "Waiting",
		icon: CircleHelp,
		cls: "bg-hc-sun/25 text-amber-700 dark:text-hc-sun",
	},
	declined: {
		label: "Said no",
		icon: CircleX,
		cls: "bg-hc-coral/15 text-red-700 dark:text-hc-coral",
	},
} as const;

function mins(s: number | null) {
	if (!s) return "";
	const m = Math.round(s / 60);
	return `${m} min`;
}

export default async function RunSheetPage({
	searchParams,
}: {
	searchParams: Promise<{ plan?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.assign")) notFound();
	const { plan: planId } = await searchParams;
	const now = new Date();
	const sheet = await getRunSheet(user, { planId: planId ?? null, now });

	if (!sheet) {
		return (
			<div className="flex flex-col gap-5">
				<PageHeader
					back={{ href: "/services", label: "Services" }}
					title="Run sheet"
				/>
				<p className="rounded-3xl border bg-card p-6 text-lg">
					No services coming up.{" "}
					<Link href="/services/new" className="font-semibold underline">
						Add a plan
					</Link>
				</p>
			</div>
		);
	}

	const { plan, items, current, teams, attendance, timezone: tz } = sheet;
	const all = teams.flatMap((t) => t.people);
	const waiting = all.filter((p) => p.status === "unconfirmed").length;
	const declined = all.filter((p) => p.status === "declined").length;
	const confirmed = all.length - waiting - declined;
	const nowItem = items[current];
	const nextItem = items
		.slice(Math.max(0, current + 1))
		.find((i) => i.itemType !== "header");

	return (
		<div className="flex flex-col gap-6">
			<AutoRefresh seconds={30} />
			<BackLink href={`/services/${plan.id}`}>Plan</BackLink>

			<header className="flex flex-col gap-4 rounded-3xl bg-hc-teal-dark p-5 text-white sm:p-7">
				<div className="flex flex-wrap items-end justify-between gap-4">
					<div className="min-w-0">
						<p className="font-semibold text-white/80">
							Run sheet · {formatInCampusTz(plan.startsAt, tz, "datetime")}
						</p>
						<h1 className="font-extrabold font-heading text-3xl tracking-tight sm:text-4xl">
							{plan.title}
						</h1>
						{plan.seriesTitle || plan.topic ? (
							<p className="text-white/85">
								{[plan.seriesTitle, plan.topic].filter(Boolean).join(" · ")}
							</p>
						) : null}
					</div>
					<p className="rounded-full bg-white/15 px-4 py-2 font-bold font-heading text-lg">
						{untilText(plan.startsAt, now)}
					</p>
				</div>
				{nowItem || nextItem ? (
					<div className="grid gap-3 sm:grid-cols-2">
						{nowItem && current >= 0 && current < items.length ? (
							<div className="rounded-2xl bg-white/15 p-4">
								<p className="font-semibold text-hc-sun text-sm">Now</p>
								<p className="font-bold font-heading text-xl">
									{nowItem.title}
								</p>
							</div>
						) : null}
						{nextItem ? (
							<div className="rounded-2xl bg-black/15 p-4">
								<p className="font-semibold text-sm text-white/75">
									Up next · {formatInCampusTz(nextItem.startsAt, tz, "time")}
								</p>
								<p className="font-bold font-heading text-xl">
									{nextItem.title}
								</p>
							</div>
						) : null}
					</div>
				) : null}
			</header>

			{sheet.others.length ? (
				<nav aria-label="Other services" className="flex flex-wrap gap-2">
					{sheet.others.map((o) => (
						<Link
							key={o.id}
							href={`/services/run?plan=${o.id}`}
							className={pillLink}
						>
							{o.title} · {formatInCampusTz(o.startsAt, tz, "date")}
						</Link>
					))}
				</nav>
			) : null}

			<div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
				<section
					aria-labelledby="run-order"
					className="flex flex-col gap-3 rounded-3xl border bg-card p-4 sm:p-5"
				>
					<h2 id="run-order" className="font-bold font-heading text-2xl">
						Order of service
					</h2>
					{items.length === 0 ? (
						<p className="text-muted-foreground">No order of service yet.</p>
					) : (
						<ol className="flex flex-col gap-1.5">
							{items.map((it, i) =>
								it.itemType === "header" ? (
									<li
										key={it.id}
										className="px-2 pt-3 font-bold text-hc-accent text-sm uppercase tracking-wider"
									>
										{it.title}
									</li>
								) : (
									<li
										key={it.id}
										aria-current={i === current ? "step" : undefined}
										className={`flex gap-3 rounded-2xl px-3 py-3 ${
											i === current
												? "bg-hc-teal text-hc-deep"
												: i < current
													? "opacity-55"
													: "bg-muted/50"
										}`}
									>
										<span className="w-20 shrink-0 font-semibold tabular-nums">
											{formatInCampusTz(it.startsAt, tz, "time").replace(
												/ ([AP]M)$/,
												"$1",
											)}
										</span>
										<span className="min-w-0 flex-1">
											<span className="block font-semibold text-lg leading-snug">
												{it.title}
											</span>
											{it.notes ? (
												<span className="block whitespace-pre-line text-sm opacity-80">
													{it.notes}
												</span>
											) : null}
										</span>
										<span className="shrink-0 text-sm opacity-80">
											{mins(it.durationSeconds)}
										</span>
									</li>
								),
							)}
						</ol>
					)}
				</section>

				<div className="flex flex-col gap-6">
					<section aria-label="Numbers" className="grid grid-cols-2 gap-3">
						<Tile
							icon={Users}
							value={`${confirmed}/${all.length}`}
							label="Team accepted"
						/>
						<Tile
							icon={UserRoundSearch}
							value={String(sheet.openSpots ?? 0)}
							label="Open spots"
							warn={(sheet.openSpots ?? 0) > 0}
							href={`/services/${plan.id}?tab=teams`}
						/>
						{attendance ? (
							<>
								<Tile
									icon={Baby}
									value={String(attendance.kidsIn)}
									label="Kids checked in"
									note={
										attendance.prechecked
											? `${attendance.prechecked} pre-checked, not at the desk yet`
											: undefined
									}
								/>
								<Tile
									icon={Users}
									value={String(attendance.headcountTotal)}
									label="Headcount so far"
									note={
										attendance.headcounts.length
											? attendance.headcounts
													.map((h) => `${h.name} ${h.total}`)
													.join(" · ")
											: "Not entered yet"
									}
								/>
							</>
						) : null}
					</section>
					{attendance?.rooms.length ? (
						<section className="rounded-3xl border bg-card p-4">
							<h2 className="mb-2 font-bold font-heading text-lg">
								Kids rooms
							</h2>
							<ul className="flex flex-wrap gap-2">
								{attendance.rooms.map((r) => (
									<li
										key={r.name}
										className="rounded-full bg-muted px-4 py-2 font-semibold"
									>
										{r.name}{" "}
										<span className="tabular-nums text-hc-accent">
											{r.count}
										</span>
									</li>
								))}
							</ul>
						</section>
					) : null}

					<section
						aria-labelledby="run-team"
						className="flex flex-col gap-4 rounded-3xl border bg-card p-4 sm:p-5"
					>
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<h2 id="run-team" className="font-bold font-heading text-2xl">
								Team
							</h2>
							<p className="text-muted-foreground">
								{waiting} waiting · {declined} said no
							</p>
						</div>
						{teams.length === 0 ? (
							<p className="text-muted-foreground">Nobody scheduled yet.</p>
						) : (
							teams.map((t) => (
								<div key={t.name} className="flex flex-col gap-1">
									<h3 className="font-bold text-hc-accent">{t.name}</h3>
									<ul className="flex flex-col">
										{t.people.map((p) => {
											const s = STATUS[p.status];
											return (
												<li
													key={p.assignmentId}
													className="flex min-h-12 items-center gap-3 border-border border-b py-1.5 last:border-b-0"
												>
													<span className="min-w-0 flex-1">
														<span className="block truncate font-semibold">
															{p.name}
														</span>
														<span className="block truncate text-muted-foreground text-sm">
															{p.position}
														</span>
													</span>
													<span
														className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 font-semibold text-sm ${s.cls}`}
													>
														<s.icon className="size-4" aria-hidden="true" />
														{s.label}
													</span>
													{p.phone && p.status !== "confirmed" ? (
														<a
															href={`tel:${p.phone}`}
															aria-label={`Call ${p.name}`}
															className="flex size-11 shrink-0 items-center justify-center rounded-full border hover:bg-muted"
														>
															<Phone className="size-5" aria-hidden="true" />
														</a>
													) : null}
												</li>
											);
										})}
									</ul>
								</div>
							))
						)}
					</section>
				</div>
			</div>
		</div>
	);
}

function Tile({
	icon: Icon,
	value,
	label,
	note,
	warn,
	href,
}: {
	icon: typeof Users;
	value: string;
	label: string;
	note?: string;
	warn?: boolean;
	href?: string;
}) {
	const body = (
		<>
			<span className="flex items-center justify-between gap-2">
				<Icon
					className={`size-6 ${warn ? "text-hc-coral" : "text-hc-accent"}`}
					aria-hidden="true"
				/>
				<span className="font-extrabold font-heading text-4xl tabular-nums">
					{value}
				</span>
			</span>
			<span className="font-semibold">{label}</span>
			{note ? (
				<span className="text-muted-foreground text-sm">{note}</span>
			) : null}
		</>
	);
	const cls = `flex flex-col gap-1 rounded-3xl border p-4 ${warn ? "border-hc-coral/60 bg-hc-coral/10" : "bg-card"}`;
	return href ? (
		<Link href={href} className={`${cls} hover:bg-muted/40`}>
			{body}
		</Link>
	) : (
		<div className={cls}>{body}</div>
	);
}
