// Services Overview (docs/07 § 93), the "This Sunday first" layout the
// pastor picked: a teal card for the next service with a "spots filled"
// ring and its order of service; open spots with Find someone / Fill all;
// people who haven't answered (Remind); then the next few weeks.

import { Plus } from "lucide-react";
import Link from "next/link";
import { pillLink } from "@/components/big-tabs";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { dayOf } from "@/modules/calendar/grid";
import { serviceDayLabel } from "@/modules/congregation/home-rules";
import { matrixQuery } from "@/modules/scheduling/matrix-params";
import { remindWaitingFormAction } from "../overview-actions";
import type { ServicesOverview } from "../overview-queries";
import { percentFilled, spotNote } from "../overview-rules";
import { formatLength } from "../plan-rules";

const card = "rounded-[28px] bg-card border";
const row = "flex items-center gap-3 rounded-2xl bg-muted/70 px-4 py-3";
const ghost =
	"inline-flex h-11 shrink-0 items-center rounded-full border px-4 font-semibold text-sm hover:bg-muted";

function daysUntil(startsAt: Date, now: Date, tz: string): string {
	const gap = Math.round(
		(Date.parse(dayOf(startsAt, tz)) - Date.parse(dayOf(now, tz))) / 86400000,
	);
	if (gap <= 0) return "Today";
	if (gap === 1) return "Tomorrow";
	return `${gap} days to go`;
}

const minutes = (s: number) => `${Math.round(s / 60)} min`;

function barColor(pct: number) {
	return pct >= 80 ? "bg-hc-teal" : pct >= 50 ? "bg-hc-sun" : "bg-hc-coral";
}

function Ring({ filled, needed }: { filled: number; needed: number }) {
	const r = 50;
	const len = 2 * Math.PI * r;
	const pct = needed > 0 ? Math.min(filled, needed) / needed : 1;
	return (
		<div className="relative size-24 shrink-0 sm:size-32">
			<svg viewBox="0 0 120 120" className="size-full" aria-hidden="true">
				<circle
					cx="60"
					cy="60"
					r={r}
					fill="none"
					stroke="rgb(11 46 54 / 0.55)"
					strokeWidth="12"
				/>
				<circle
					cx="60"
					cy="60"
					r={r}
					fill="none"
					stroke="#F5B841"
					strokeWidth="12"
					strokeLinecap="round"
					strokeDasharray={`${(len * pct).toFixed(1)} ${len.toFixed(1)}`}
					transform="rotate(-90 60 60)"
				/>
			</svg>
			<div className="absolute inset-0 flex flex-col items-center justify-center">
				<span className="font-extrabold font-heading text-2xl tabular-nums sm:text-3xl">
					{filled}/{needed}
				</span>
				<span className="text-white/85 text-xs">spots filled</span>
			</div>
		</div>
	);
}

export function ServicesOverviewView({
	data,
	now,
	canCreate,
}: {
	data: ServicesOverview;
	now: Date;
	canCreate: boolean;
}) {
	const tz = data.timezone;
	const next = data.next;
	if (!next)
		return (
			<section
				className={`${card} flex flex-col items-center gap-3 p-10 text-center`}
			>
				<h2 className="font-bold font-heading text-xl">No services planned</h2>
				<p className="text-muted-foreground">
					Make a plan for Sunday and it shows up here.
				</p>
				{canCreate ? (
					<Link
						href="/services/new"
						className="inline-flex h-11 items-center gap-2 rounded-full bg-hc-teal-dark px-5 font-semibold text-white hover:brightness-110"
					>
						<Plus className="size-5" aria-hidden="true" />
						New plan
					</Link>
				) : null}
			</section>
		);

	const cov = next.coverage;
	const planHref = `/services/${next.id}`;
	const series = [
		next.seriesTitle ? next.typeName : null,
		next.seriesWeek ? `Week ${next.seriesWeek}` : null,
		next.topic ? `“${next.topic}”` : null,
	]
		.filter(Boolean)
		.join(" · ");
	const fillHref = `/services/schedule/fill?${matrixQuery({
		typeId: null,
		month: dayOf(next.startsAt, tz).slice(0, 7),
		planIds: [next.id],
	})}`;
	const waiting = cov?.waiting ?? 0;

	return (
		<div className="flex flex-col gap-6">
			<div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
				<section
					aria-label="Next service"
					className={`${card} flex flex-col overflow-hidden`}
				>
					<div className="flex flex-wrap items-center gap-6 bg-hc-teal-dark px-6 py-6 text-white sm:px-8">
						<div className="flex min-w-0 flex-1 basis-64 flex-col gap-1.5">
							<p className="font-semibold text-sm text-white/85 uppercase tracking-[0.12em]">
								{serviceDayLabel(next.startsAt, now, tz)} ·{" "}
								{formatInCampusTz(next.startsAt, tz, "time")}
							</p>
							<h2 className="font-extrabold font-heading text-3xl leading-tight sm:text-4xl">
								{next.seriesTitle ?? next.title}
							</h2>
							{series ? <p className="text-white/90">{series}</p> : null}
							<div className="mt-2 flex flex-wrap gap-2">
								<span className="rounded-full bg-hc-deep px-3 py-1.5 font-semibold text-sm">
									{daysUntil(next.startsAt, now, tz)}
								</span>
								{data.canAssign ? (
									<Link
										href={`/services/run?plan=${next.id}`}
										className="inline-flex h-9 items-center rounded-full bg-white px-4 font-semibold text-hc-deep text-sm hover:bg-white/90"
									>
										Run sheet
									</Link>
								) : null}
								{next.totalSeconds > 0 ? (
									<span className="rounded-full bg-hc-deep px-3 py-1.5 font-semibold text-sm">
										Order: {minutes(next.totalSeconds)}
									</span>
								) : null}
							</div>
						</div>
						{cov && cov.needed > 0 ? (
							<Ring filled={cov.filled} needed={cov.needed} />
						) : null}
					</div>
					<div className="flex flex-1 flex-col gap-2.5 px-6 py-5 sm:px-8">
						<div className="flex items-center gap-3">
							<h3 className="flex-1 font-bold font-heading text-lg">
								Order of service
							</h3>
							<Link href={planHref} className={pillLink}>
								Open plan
							</Link>
						</div>
						{next.items.length === 0 ? (
							<p className="rounded-2xl border border-dashed p-5 text-center text-muted-foreground">
								No order of service yet.{" "}
								<Link
									href={planHref}
									className="inline-flex min-h-11 items-center font-semibold underline"
								>
									Build it
								</Link>
							</p>
						) : (
							<ol className="flex flex-col gap-2">
								{next.items.map((it) =>
									it.itemType === "header" ? (
										<li
											key={it.id}
											className="px-1 pt-1 font-bold text-hc-accent text-xs uppercase tracking-wider"
										>
											{it.title}
										</li>
									) : (
										<li key={it.id} className={row}>
											<span className="w-14 shrink-0 text-muted-foreground text-sm tabular-nums">
												{formatInCampusTz(it.startsAt, tz, "time").replace(
													/ [AP]M$/,
													"",
												)}
											</span>
											<span className="min-w-0 flex-1 truncate font-semibold">
												{it.title}
											</span>
											{it.durationSeconds ? (
												<span className="shrink-0 text-muted-foreground text-sm">
													{minutes(it.durationSeconds)}
												</span>
											) : null}
										</li>
									),
								)}
							</ol>
						)}
						{next.itemCount > next.items.length ? (
							<Link
								href={planHref}
								className="flex min-h-11 items-center justify-center rounded-2xl text-center text-muted-foreground text-sm hover:bg-muted/60"
							>
								+ {next.itemCount - next.items.length} more ·{" "}
								{formatLength(next.totalSeconds)} total
							</Link>
						) : null}
					</div>
				</section>

				<div className="flex min-w-0 flex-col gap-5">
					{cov ? (
						<section
							aria-label="Open spots"
							className={`${card} flex flex-col gap-3 p-5`}
						>
							<div className="flex items-center gap-3">
								<span
									className={`size-2.5 shrink-0 rounded-full ${cov.open ? "bg-hc-coral" : "bg-hc-teal"}`}
									aria-hidden="true"
								/>
								<h3 className="flex-1 font-bold font-heading text-lg">
									{cov.open === 0
										? "Every spot is filled"
										: `${cov.open} open ${cov.open === 1 ? "spot" : "spots"}`}
								</h3>
								{cov.open && data.canAssign ? (
									<Link
										href={fillHref}
										className="inline-flex h-11 items-center rounded-full bg-hc-teal px-5 font-semibold text-sm text-white"
									>
										Fill all
									</Link>
								) : null}
							</div>
							{cov.spots.map((s) => (
								<div key={s.positionId} className={row}>
									<div className="min-w-0 flex-1">
										<p className="truncate font-semibold">
											{s.positionName}
											{s.open > 1 ? ` ×${s.open}` : ""}
										</p>
										<p className="truncate text-muted-foreground text-sm">
											{s.teamName} · {spotNote(s)}
										</p>
									</div>
									<Link
										href={`${planHref}?tab=teams#need-${s.positionId}`}
										className="inline-flex h-11 shrink-0 items-center rounded-full border border-hc-coral px-4 font-semibold text-rose-700 text-sm hover:bg-hc-coral/10 dark:text-[#FFB4A3]"
									>
										Find someone
									</Link>
								</div>
							))}
						</section>
					) : null}

					{cov && (waiting > 0 || data.serveRequests > 0) ? (
						<section
							aria-label="Waiting"
							className={`${card} flex items-center gap-3 p-5`}
						>
							<span
								className="size-2.5 shrink-0 rounded-full bg-hc-sun"
								aria-hidden="true"
							/>
							<div className="min-w-0 flex-1">
								<p className="font-semibold">
									{waiting === 0
										? "Everyone has answered"
										: `${waiting} haven't answered`}
								</p>
								{data.serveRequests ? (
									<Link
										href="/services/teams/requests"
										className="text-muted-foreground text-sm hover:underline"
									>
										{data.serveRequests}{" "}
										{data.serveRequests === 1 ? "person" : "people"} asked to
										join a team
									</Link>
								) : null}
							</div>
							{waiting > 0 && data.canAssign ? (
								<form action={remindWaitingFormAction}>
									<input type="hidden" name="planId" value={next.id} />
									<button type="submit" className={ghost}>
										Remind
									</button>
								</form>
							) : data.serveRequests ? (
								<Link href="/services/teams/requests" className={ghost}>
									Review
								</Link>
							) : null}
						</section>
					) : null}
				</div>
			</div>

			<section aria-label="Coming up" className="flex flex-col gap-3">
				<div className="flex items-center gap-3">
					<h3 className="flex-1 font-bold font-heading text-lg">Coming up</h3>
					<Link href="/services?view=plans" className={pillLink}>
						See all plans
					</Link>
				</div>
				<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
					{data.coming.map((p) => {
						const pct = p.coverage ? percentFilled(p.coverage) : null;
						return (
							<Link
								key={p.id}
								href={`/services/${p.id}`}
								className="flex flex-col gap-2 rounded-[20px] border bg-card px-4 py-3.5 hover:bg-muted/50"
							>
								<span className="truncate font-semibold">
									{formatInCampusTz(p.startsAt, tz, "date").replace(
										/, \d{4}$/,
										"",
									)}{" "}
									· {p.typeName ?? p.title}
								</span>
								{p.coverage && pct !== null ? (
									<>
										<span className="h-2 overflow-hidden rounded-full bg-muted">
											<span
												className={`block h-full rounded-full ${barColor(pct)}`}
												style={{ width: `${pct}%` }}
											/>
										</span>
										<span className="text-muted-foreground text-sm">
											{p.coverage.filled} of {p.coverage.needed} filled
										</span>
									</>
								) : (
									<span className="text-muted-foreground text-sm">
										{p.seriesTitle ?? p.topic ?? "Open plan"}
									</span>
								)}
							</Link>
						);
					})}
					{canCreate ? (
						<Link
							href="/services/new"
							className="flex min-h-24 items-center justify-center rounded-[20px] border-2 border-dashed font-semibold text-muted-foreground hover:bg-muted/50"
						>
							+ Add weeks
						</Link>
					) : null}
				</div>
			</section>
		</div>
	);
}
