// Printable order of service (docs/07 § 59). One clean sheet: church, plan,
// date and time, every item with its start time and length, and (for
// schedulers, when ticked) who's serving. Use the browser's Print.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HcLogo } from "@/components/brand/hc-mark";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { PrintButton } from "@/modules/service-planning/components/print-button";
import {
	formatLength,
	itemStarts,
	totalLength,
} from "@/modules/service-planning/plan-rules";
import {
	getPlanHeader,
	getPrintTeams,
} from "@/modules/service-planning/plans-queries";
import { getServicePlan } from "@/modules/service-planning/queries";

export const metadata: Metadata = { title: "Print plan" };
export const dynamic = "force-dynamic";

export default async function PrintPlanPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ team?: string; notes?: string; times?: string }>;
}) {
	const [{ id }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const plan = await getServicePlan(user, id);
	if (!plan) notFound();
	const canTeam = can(user, "serviceplan.assign");
	const showTeam = canTeam && sp.team !== "0";
	const showNotes = sp.notes !== "0";
	const showTimes = sp.times !== "0";
	const [header, teams] = await Promise.all([
		getPlanHeader(plan.id),
		showTeam ? getPrintTeams(user, plan.id) : [],
	]);
	const tz = plan.event.campus.timezone;
	const starts = itemStarts(plan.items, plan.event.startsAt);
	const q = (k: string, on: boolean) => {
		const p = new URLSearchParams({
			team: showTeam ? "1" : "0",
			notes: showNotes ? "1" : "0",
			times: showTimes ? "1" : "0",
		});
		p.set(k, on ? "1" : "0");
		return `?${p.toString()}`;
	};

	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-4">
			<div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3 text-sm print:hidden">
				<Link
					href={`/services/${plan.id}`}
					className="text-muted-foreground hover:underline"
				>
					← Back to plan
				</Link>
				<span className="ml-auto flex flex-wrap items-center gap-3">
					<Link
						href={q("times", !showTimes)}
						className="underline-offset-2 hover:underline"
					>
						{showTimes ? "☑" : "☐"} Start times
					</Link>
					<Link
						href={q("notes", !showNotes)}
						className="underline-offset-2 hover:underline"
					>
						{showNotes ? "☑" : "☐"} Item notes
					</Link>
					{canTeam ? (
						<Link
							href={q("team", !showTeam)}
							className="underline-offset-2 hover:underline"
						>
							{showTeam ? "☑" : "☐"} Who's serving
						</Link>
					) : null}
					<PrintButton />
				</span>
			</div>

			<article className="hc-print-sheet rounded-2xl border bg-white p-6 text-black shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
				<header className="flex items-start gap-4 border-black border-b-2 pb-3">
					<div className="min-w-0 flex-1">
						<p className="text-neutral-600 text-xs uppercase tracking-widest">
							{header?.serviceType?.name ?? "Service"}
						</p>
						<h1 className="font-bold font-heading text-2xl">{plan.title}</h1>
						{header?.seriesTitle ? (
							<p className="text-neutral-700 text-sm">
								Series: {header.seriesTitle}
							</p>
						) : null}
						<p className="mt-1 font-medium text-sm">
							{formatInCampusTz(plan.event.startsAt, tz, "weekdayDate")} ·{" "}
							{formatInCampusTz(plan.event.startsAt, tz, "time")}
							{plan.event.endsAt
								? `–${formatInCampusTz(plan.event.endsAt, tz, "time")}`
								: ""}
							{plan.event.location ? ` · ${plan.event.location}` : ""}
						</p>
					</div>
					<HcLogo className="shrink-0" />
				</header>

				<table className="mt-3 w-full border-collapse text-sm">
					<thead>
						<tr className="border-neutral-400 border-b text-left text-neutral-600 text-xs uppercase tracking-wider">
							{showTimes ? (
								<th className="w-16 py-1 pr-2 font-semibold">Time</th>
							) : null}
							<th className="w-14 py-1 pr-2 font-semibold">Length</th>
							<th className="py-1 font-semibold">Item</th>
						</tr>
					</thead>
					<tbody>
						{plan.items.map((item, idx) =>
							item.itemType === "header" ? (
								<tr key={item.id} className="break-inside-avoid">
									<td
										colSpan={showTimes ? 3 : 2}
										className="bg-neutral-100 px-1 pt-3 pb-1 font-bold text-xs uppercase tracking-wider print:bg-neutral-100"
									>
										{item.title}
									</td>
								</tr>
							) : (
								<tr
									key={item.id}
									className="break-inside-avoid border-neutral-200 border-b align-top"
								>
									{showTimes ? (
										<td className="py-1.5 pr-2 font-mono text-xs">
											{formatInCampusTz(
												starts[idx] ?? plan.event.startsAt,
												tz,
												"time",
											).replace(" ", "")}
										</td>
									) : null}
									<td className="py-1.5 pr-2 font-mono text-xs">
										{formatLength(item.durationSeconds)}
									</td>
									<td className="py-1.5">
										<span
											className={
												item.itemType === "media" ? "italic" : "font-medium"
											}
										>
											{item.title}
										</span>
										{showNotes && (item.refScripture || item.notes) ? (
											<span className="block whitespace-pre-wrap text-neutral-600 text-xs">
												{[item.refScripture, item.notes]
													.filter(Boolean)
													.join(" — ")}
											</span>
										) : null}
									</td>
								</tr>
							),
						)}
					</tbody>
					<tfoot>
						<tr>
							<td
								colSpan={showTimes ? 3 : 2}
								className="pt-2 text-right font-semibold"
							>
								Total: {formatLength(totalLength(plan.items)) || "0:00"}
							</td>
						</tr>
					</tfoot>
				</table>

				{showNotes && plan.notes ? (
					<section className="mt-4 break-inside-avoid">
						<h2 className="font-bold text-xs uppercase tracking-wider">
							Notes
						</h2>
						<p className="whitespace-pre-wrap text-sm">{plan.notes}</p>
					</section>
				) : null}

				{showTeam && teams.length ? (
					<section className="mt-5 break-inside-avoid">
						<h2 className="border-black border-b pb-1 font-bold text-xs uppercase tracking-wider">
							Serving
						</h2>
						<div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3 print:grid-cols-3">
							{teams.map((t) => (
								<div key={t.name} className="break-inside-avoid">
									<p className="font-semibold">{t.name}</p>
									<ul>
										{t.positions.map((p) => (
											<li key={p.name}>
												<span className="text-neutral-600">{p.name}:</span>{" "}
												{p.people.join(", ")}
											</li>
										))}
									</ul>
								</div>
							))}
						</div>
						<p className="mt-2 text-neutral-500 text-xs">
							(?) = hasn't replied yet
						</p>
					</section>
				) : null}
			</article>
		</main>
	);
}
