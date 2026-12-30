// The matrix (docs/07 § 48, § 60, § 94): every position down the side, the
// next 4 or 8 services (or a month, or the ones you choose) across, each
// week a card with how full it is. Tap a box to schedule someone
// or take them off. "Fill open spots" suggests people for every open box.
import { ChevronLeft, ChevronRight, Mail, Users, Wand2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { pillLink } from "@/components/big-tabs";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { churchTodayKey } from "@/modules/groups/queries";
import {
	matrixAssignFormAction,
	matrixUnassignFormAction,
} from "@/modules/scheduling/actions";
import { NeedStepper } from "@/modules/scheduling/components/need-stepper";
import {
	type ResponseRow,
	ResponsesCard,
} from "@/modules/scheduling/components/responses-card";
import { SpotLegend } from "@/modules/scheduling/components/spot-chip";
import {
	getScheduleMatrix,
	type MatrixCell,
} from "@/modules/scheduling/matrix";
import {
	matrixQuery,
	monthTitle,
	parseMatrixParams,
	type RawMatrixParams,
	shiftMonth,
} from "@/modules/scheduling/matrix-params";
import { sendOneNoticeFormAction } from "@/modules/scheduling/notice-actions";
import { canNudge, needsNotice } from "@/modules/scheduling/notices";
import {
	SPOT_CLASS,
	SPOT_WORD,
	type SpotStatus,
	spotLook,
} from "@/modules/scheduling/status-look";
import { teamLook } from "@/modules/scheduling/team-look";
import {
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import {
	percentFilled,
	planCoverage,
} from "@/modules/service-planning/overview-rules";
import { setPlanSeriesFormAction } from "@/modules/service-planning/series-actions";
import { seriesChoices } from "@/modules/service-planning/series-queries";
import { TOPIC_MAX } from "@/modules/service-planning/series-schema";
import { seriesWeeks } from "@/modules/service-planning/series-weeks";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Scheduler" };

// One colour per answer, same as the members app (docs/07 § 156):
// white = not sent yet, sunshine = waiting, teal = accepted, coral = can't.
const word = (x: { status: SpotStatus; notified: boolean }) =>
	SPOT_WORD[spotLook(x)];

const seg = (on: boolean) =>
	`inline-flex h-10 items-center rounded-full px-4 font-semibold text-sm ${on ? "bg-hc-teal text-white" : "text-muted-foreground hover:text-foreground"}`;
const pill = (on: boolean) =>
	`inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold ${on ? "bg-hc-deep text-white dark:bg-white dark:text-hc-deep" : "border text-muted-foreground hover:text-foreground"}`;

function Cell({
	cell,
	planId,
	positionId,
	label,
	back,
	alignEnd = false,
}: {
	cell: MatrixCell;
	planId: string;
	positionId: string;
	label: string;
	back: string;
	/** Last columns open their box toward the left so it stays on screen. */
	alignEnd?: boolean;
}) {
	const empty = cell.needed === 0 && cell.people.length === 0;
	return (
		<details className="group relative">
			<summary
				className="flex min-h-11 cursor-pointer list-none flex-wrap gap-1.5 rounded-xl [&::-webkit-details-marker]:hidden"
				aria-label={`${label}: change who's serving`}
			>
				{cell.people.map((x) => (
					<span
						key={x.assignmentId}
						className={`flex h-11 min-w-0 flex-1 basis-24 items-center justify-between gap-2 truncate rounded-xl px-3 font-semibold text-sm ${SPOT_CLASS[spotLook(x)]}`}
						title={`${x.name} (${word(x)})`}
					>
						<span
							className={`truncate ${x.status === "declined" ? "line-through" : ""}`}
						>
							{x.name}
						</span>
						{spotLook(x) === "notSent" ? (
							<Mail className="size-4 shrink-0 opacity-70" aria-hidden="true" />
						) : spotLook(x) === "waiting" ? (
							<span className="shrink-0" aria-hidden="true">
								?
							</span>
						) : null}
						<span className="sr-only"> ({word(x)})</span>
					</span>
				))}
				{Array.from({ length: Math.min(cell.open, 3) }, (_, k) => (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: open spots have no id
						key={k}
						className="flex h-11 min-w-0 flex-1 basis-20 items-center justify-center rounded-xl border-2 border-hc-deep/25 border-dashed bg-hc-sand font-semibold text-hc-deep text-sm group-hover:brightness-95 dark:border-white/30 dark:bg-white/10 dark:text-white"
					>
						{k === 2 && cell.open > 3 ? `+ ${cell.open - 2} open` : "+ Add"}
					</span>
				))}
				{empty ? (
					<span className="flex h-11 items-center px-3 text-muted-foreground/50 text-sm">
						—
					</span>
				) : null}
			</summary>
			<div
				className={`absolute top-full ${alignEnd ? "right-0" : "left-0"} z-30 mt-1 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-3xl border bg-popover p-4 text-popover-foreground shadow-lg`}
			>
				<p className="font-bold font-heading">{label}</p>
				{cell.people.length ? (
					<ul className="flex flex-col gap-1">
						{cell.people.map((x) => (
							<li
								key={x.assignmentId}
								className="flex items-center gap-2 text-sm"
							>
								<span className="min-w-0 flex-1 truncate">
									{x.name}{" "}
									<span className="text-muted-foreground text-xs">
										({word(x)})
									</span>
								</span>
								{x.status !== "declined" ? (
									<form action={sendOneNoticeFormAction}>
										<input
											type="hidden"
											name="assignmentId"
											value={x.assignmentId}
										/>
										<input type="hidden" name="back" value={back} />
										<Button
											type="submit"
											size="sm"
											variant="ghost"
											className="h-9 px-3"
											aria-label={`${x.notified ? "Send again to" : "Send to"} ${x.name}`}
											title={x.notified ? "Send again" : "Send"}
										>
											<Mail className="size-4" aria-hidden="true" />
										</Button>
									</form>
								) : null}
								{x.visible ? (
									<form action={matrixUnassignFormAction}>
										<input type="hidden" name="id" value={x.assignmentId} />
										<input type="hidden" name="back" value={back} />
										<Button
											type="submit"
											size="sm"
											variant="ghost"
											className="h-9 px-3"
											aria-label={`Take ${x.name} off`}
										>
											×
										</Button>
									</form>
								) : null}
							</li>
						))}
					</ul>
				) : null}
				{cell.options.length ? (
					<form action={matrixAssignFormAction} className="flex flex-col gap-2">
						<input type="hidden" name="planId" value={planId} />
						<input type="hidden" name="positionId" value={positionId} />
						<input type="hidden" name="back" value={back} />
						<select
							name="personId"
							required
							defaultValue=""
							aria-label={`Who serves: ${label}`}
							className={fieldCls}
						>
							<option value="" disabled>
								Pick someone…
							</option>
							{cell.options.map((o) => (
								<option key={o.id} value={o.id}>
									{o.warned ? "⚠ " : ""}
									{o.label}
								</option>
							))}
						</select>
						<Button type="submit">Schedule</Button>
					</form>
				) : (
					<p className="text-muted-foreground text-sm">
						No one else on this position's team.{" "}
						<Link
							href={`/services/${planId}?tab=teams`}
							className="inline-flex min-h-11 items-center font-semibold underline"
						>
							Open the plan
						</Link>{" "}
						to pick anyone.
					</p>
				)}
			</div>
		</details>
	);
}

type MatrixPlan = Awaited<
	ReturnType<typeof getScheduleMatrix>
>["plans"][number];

/** Series + topic for one week, editable in place (docs/07 § 62). */
function SeriesCell({
	plan,
	week,
	choices,
	back,
	alignEnd = false,
}: {
	plan: MatrixPlan;
	week: number | null;
	choices: { id: string; title: string }[] | null;
	back: string;
	alignEnd?: boolean;
}) {
	const face = (
		<span className="flex min-w-0 flex-col">
			<span
				className={`block truncate text-xs ${plan.seriesTitle ? "opacity-90" : "font-semibold text-hc-accent"}`}
			>
				{plan.seriesTitle ?? (choices ? "+ Add series" : "")}
				{plan.seriesTitle && week ? ` · Wk ${week}` : ""}
			</span>
			{plan.topic ? (
				<span className="block truncate text-xs opacity-75">{plan.topic}</span>
			) : null}
		</span>
	);
	if (!choices) return face;
	return (
		<details className="group relative">
			<summary
				className="cursor-pointer list-none rounded-md hover:underline [&::-webkit-details-marker]:hidden"
				aria-label={`Series and topic for ${plan.title}`}
			>
				{face}
			</summary>
			<form
				action={setPlanSeriesFormAction}
				className={`absolute top-full ${alignEnd ? "right-0" : "left-0"} z-30 mt-2 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-3xl border bg-popover p-4 text-left font-normal text-popover-foreground shadow-lg`}
			>
				<input type="hidden" name="planId" value={plan.id} />
				<input type="hidden" name="back" value={back} />
				<label className="flex flex-col gap-1 text-sm">
					<span className="font-medium">Sermon series</span>
					<select
						name="seriesId"
						defaultValue={plan.seriesId ?? ""}
						className={fieldCls}
					>
						<option value="">No series</option>
						{choices.map((c) => (
							<option key={c.id} value={c.id}>
								{c.title}
							</option>
						))}
					</select>
				</label>
				<label className="flex flex-col gap-1 text-sm">
					<span className="font-medium">This week's topic</span>
					<input
						name="topic"
						defaultValue={plan.topic ?? ""}
						maxLength={TOPIC_MAX}
						className={fieldCls}
					/>
				</label>
				<Button type="submit" size="sm">
					Save
				</Button>
				<Link href="/services/series" className={`${pillLink}`}>
					Series library (art, new series)
				</Link>
			</form>
		</details>
	);
}

/** "SUN", "Dec 20" in the church's time zone. */
function dayParts(d: Date, tz: string) {
	return {
		weekday: d.toLocaleDateString("en-US", { timeZone: tz, weekday: "long" }),
		date: d.toLocaleDateString("en-US", {
			timeZone: tz,
			month: "short",
			day: "numeric",
		}),
		time: d.toLocaleTimeString("en-US", {
			timeZone: tz,
			hour: "numeric",
			minute: "2-digit",
		}),
	};
}

function barColor(pct: number) {
	return pct >= 80 ? "bg-hc-teal" : pct >= 50 ? "bg-hc-sun" : "bg-hc-coral";
}

export default async function SchedulePage({
	searchParams,
}: {
	searchParams: Promise<
		RawMatrixParams & { msg?: string; done?: string; needs?: string }
	>;
}) {
	const user = await getCurrentUser();
	const canAssign = can(user, "serviceplan.assign");
	// Team leaders see their own teams here (docs/07 § 95).
	if (!canAssign && (user.ledTeamIds?.length ?? 0) === 0) notFound();
	const sp = await searchParams;
	const params = parseMatrixParams(sp, await churchTodayKey());
	const m = await getScheduleMatrix(user, params);
	const query = matrixQuery({ ...params, typeId: m.typeId });
	// "Needed" mode: − N + on every box, like the members app (§ 156).
	const needs = sp.needs === "1";
	const backBase = `/services/schedule${query ? `?${query}` : ""}`;
	const back = needs ? `${backBase}${query ? "&" : "?"}needs=1` : backBase;
	const count = m.count;
	const href = (p: Parameters<typeof matrixQuery>[0]) =>
		`/services/schedule?${matrixQuery({ typeId: m.typeId, ...p })}`;
	const monthLink = (month: string) => href({ month });
	const typeLink = (typeId: string | null) =>
		`/services/schedule?${matrixQuery(count ? { typeId, count } : { typeId, month: params.month })}`;
	const canSeries = can(user, "serviceplan.update");
	const [choices, weeks] = await Promise.all([
		canSeries ? seriesChoices(user) : null,
		seriesWeeks(m.plans.map((p) => p.seriesId)),
	]);
	const now = Date.now();
	const nextIndex = m.plans.findIndex(
		(p) => p.startsAt.getTime() > now - 12 * 3600000,
	);
	const mode = m.picked
		? "picked"
		: count
			? count.next >= 8
				? "8"
				: count.next === 4
					? "4"
					: "count"
			: "month";
	// Not sent yet, or sent but not answered, in these weeks (§ 146).
	const soon = new Set(
		m.plans
			.filter((p) => p.startsAt.getTime() > now - 3 * 3600000)
			.map((p) => p.id),
	);
	let toSend = 0;
	for (const t of m.teams)
		for (const pos of t.positions)
			pos.cells.forEach((c, i) => {
				if (!soon.has(m.plans[i]?.id ?? "")) return;
				for (const x of c.people)
					if (
						needsNotice({
							status: x.status,
							notifiedAt: x.notified ? new Date(0) : null,
						})
					)
						toSend += 1;
			});
	// Sent spots in these weeks, for the Responses card (§ 156).
	const responses: ResponseRow[] = [];
	for (const t of m.teams)
		for (const pos of t.positions)
			pos.cells.forEach((c, i) => {
				const plan = m.plans[i];
				if (!plan || !soon.has(plan.id)) return;
				for (const x of c.people) {
					const look = spotLook(x);
					if (look === "notSent") continue;
					responses.push({
						assignmentId: x.assignmentId,
						name: x.name,
						position: pos.name,
						when: formatInCampusTz(plan.startsAt, plan.timezone, "date"),
						look,
						canNudge: x.visible && canNudge(x, new Date(now)),
						replaceHref:
							look === "declined"
								? `/services/${plan.id}?tab=teams`
								: undefined,
					});
				}
			});
	const cols = `minmax(7rem,11rem) repeat(${Math.max(m.plans.length, 1)}, minmax(10.5rem, 1fr))`;

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/services", label: "Services" }}
				title="Scheduler"
				actions={
					<>
						<nav
							aria-label="How many weeks"
							className="flex rounded-full bg-muted p-1"
						>
							<Link
								href={href({ count: { prev: 0, next: 4 } })}
								aria-current={mode === "4" ? "page" : undefined}
								className={seg(mode === "4")}
							>
								4 weeks
							</Link>
							<Link
								href={href({ count: { prev: 0, next: 8 } })}
								aria-current={mode === "8" ? "page" : undefined}
								className={seg(mode === "8")}
							>
								8 weeks
							</Link>
							<Link
								href={monthLink(params.month)}
								aria-current={mode === "month" ? "page" : undefined}
								className={seg(mode === "month")}
							>
								Month
							</Link>
						</nav>
						{mode === "month" ? (
							<div className="flex items-center gap-2">
								<Link
									href={monthLink(shiftMonth(params.month, -1))}
									aria-label="Previous month"
									className="grid size-11 place-items-center rounded-full border hover:bg-muted"
								>
									<ChevronLeft className="size-5" />
								</Link>
								<span className="min-w-32 text-center font-semibold">
									{monthTitle(params.month)}
								</span>
								<Link
									href={monthLink(shiftMonth(params.month, 1))}
									aria-label="Next month"
									className="grid size-11 place-items-center rounded-full border hover:bg-muted"
								>
									<ChevronRight className="size-5" />
								</Link>
							</div>
						) : count && count.prev === 0 ? (
							<Link
								href={href({ count: { prev: 1, next: count.next } })}
								className="inline-flex h-11 items-center rounded-full border px-4 font-semibold text-sm hover:bg-muted"
							>
								Show last week
							</Link>
						) : null}
						<Link
							href={needs ? backBase : `${backBase}${query ? "&" : "?"}needs=1`}
							aria-current={needs ? "true" : undefined}
							className={`inline-flex h-11 items-center gap-2 rounded-full px-5 font-semibold text-sm ${needs ? "bg-hc-deep text-white dark:bg-white dark:text-hc-deep" : "border hover:bg-muted"}`}
						>
							<Users className="size-4" aria-hidden="true" />
							{needs ? "Done" : "Needed"}
						</Link>
						{toSend > 0 ? (
							<Link
								href={`/services/schedule/send${query ? `?${query}` : ""}`}
								className="inline-flex h-11 items-center gap-2 rounded-full border-2 border-hc-teal px-5 font-semibold text-hc-teal hover:bg-hc-teal/10"
							>
								<Mail className="size-4" aria-hidden="true" />
								Send ({toSend})
							</Link>
						) : null}
						{canAssign && m.plans.length && m.openCount ? (
							<Link
								href={`/services/schedule/fill?${query}`}
								className="inline-flex h-11 items-center gap-2 rounded-full bg-hc-teal px-5 font-semibold text-white hover:bg-hc-teal-dark"
							>
								<Wand2 className="size-4" aria-hidden="true" />
								Fill all open ({m.openCount})
							</Link>
						) : null}
					</>
				}
			/>

			<Msg msg={sp.msg} />
			<Done msg={sp.done} />

			{m.types.length > 1 ? (
				<nav className="flex flex-wrap gap-2" aria-label="Service type">
					<Link
						href={typeLink(null)}
						aria-current={m.typeId === null ? "page" : undefined}
						className={pill(m.typeId === null)}
					>
						All services
					</Link>
					{m.types.map((t) => (
						<Link
							key={t.id}
							href={typeLink(t.id)}
							aria-current={m.typeId === t.id ? "page" : undefined}
							className={pill(m.typeId === t.id)}
						>
							{t.name}
						</Link>
					))}
				</nav>
			) : null}

			{m.plans.length === 0 ? (
				<p className="rounded-[28px] border border-dashed p-10 text-center text-muted-foreground">
					No services {count ? "coming up" : `in ${monthTitle(params.month)}`}.{" "}
					<Link href="/services/new" className="font-semibold underline">
						Add a plan
					</Link>
				</p>
			) : (
				<div className="overflow-x-auto rounded-[28px] border bg-card p-4 pb-48 sm:p-5 sm:pb-48">
					<div
						className="grid min-w-max gap-x-2 gap-y-2 lg:min-w-0"
						style={{ gridTemplateColumns: cols }}
					>
						<div className="sticky left-0 z-20 flex items-end bg-card px-1 pb-2 font-semibold text-muted-foreground text-sm">
							Position
						</div>
						{m.plans.map((p, i) => {
							const d = dayParts(p.startsAt, p.timezone);
							const cov = planCoverage(m.teams, i);
							const pct = percentFilled(cov);
							const isNext = i === nextIndex;
							const past = nextIndex < 0 || i < nextIndex;
							return (
								<div
									key={p.id}
									className={`flex min-w-0 flex-col gap-1 rounded-2xl p-3 ${isNext ? "bg-hc-teal-dark text-white" : "bg-muted"} ${past ? "opacity-70" : ""}`}
								>
									<Link
										href={`/services/${p.id}`}
										className="flex min-w-0 flex-col hover:underline"
									>
										<span
											className={`font-semibold text-xs uppercase tracking-wide ${isNext ? "text-white/80" : "text-muted-foreground"}`}
										>
											{isNext ? `This ${d.weekday}` : d.weekday}
										</span>
										<span className="font-extrabold font-heading text-lg leading-tight">
											{d.date}{" "}
											<span className="font-semibold text-sm opacity-80">
												{d.time}
											</span>
										</span>
										{p.seriesTitle ? null : (
											<span className="truncate text-xs opacity-80">
												{p.title}
											</span>
										)}
									</Link>
									<SeriesCell
										plan={p}
										week={weeks.week.get(p.id) ?? null}
										choices={choices}
										back={back}
										alignEnd={i >= m.plans.length - 2}
									/>
									<span
										className={`mt-1 h-1.5 overflow-hidden rounded-full ${isNext ? "bg-hc-deep" : "bg-background"}`}
										role="img"
										aria-label={`${cov.filled} of ${cov.needed} spots filled`}
									>
										<span
											className={`block h-full rounded-full ${barColor(pct)}`}
											style={{ width: `${pct}%` }}
										/>
									</span>
								</div>
							);
						})}

						{m.teams.map((team) => {
							const look = teamLook(team);
							return (
								<Fragment key={team.name}>
									<div
										className="sticky left-0 z-10 flex items-center gap-2 bg-card px-1 pt-3"
										style={{ gridColumn: "1 / -1" }}
									>
										<span
											className="size-3 shrink-0 rounded-full"
											style={{ background: look.color.bg }}
											aria-hidden="true"
										/>
										<h2 className="font-bold font-heading">{team.name}</h2>
									</div>
									{team.positions.map((pos) => (
										<Fragment key={pos.id}>
											<div className="sticky left-0 z-10 flex min-h-11 items-center bg-card px-1 font-semibold">
												{pos.name}
											</div>
											{pos.cells.map((c, i) => {
												const plan = m.plans[i];
												if (!plan) return null;
												return (
													<div
														key={plan.id}
														className="flex min-w-0 flex-col gap-1"
													>
														{needs ? (
															<div className="flex items-center justify-between rounded-xl bg-muted px-2">
																<span className="font-semibold text-muted-foreground text-xs">
																	Needed
																</span>
																<NeedStepper
																	planId={plan.id}
																	positionId={pos.id}
																	position={pos.name}
																	day={formatInCampusTz(
																		plan.startsAt,
																		plan.timezone,
																		"date",
																	)}
																	needed={c.needed}
																	here={back}
																	compact
																/>
															</div>
														) : null}
														<Cell
															cell={c}
															planId={plan.id}
															positionId={pos.id}
															label={`${pos.name}, ${formatInCampusTz(plan.startsAt, plan.timezone, "date")}`}
															back={back}
															alignEnd={i >= m.plans.length - 2}
														/>
													</div>
												);
											})}
										</Fragment>
									))}
								</Fragment>
							);
						})}
					</div>
					<div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-muted-foreground text-sm">
						<SpotLegend />
						<span className="flex items-center gap-2">
							<span className="h-3.5 w-6 rounded border-2 border-hc-deep/25 border-dashed bg-hc-sand" />
							Open — tap to add
						</span>
					</div>
				</div>
			)}

			{m.plans.length ? (
				<ResponsesCard
					rows={responses}
					back={back}
					cardClass="rounded-[28px] border bg-card"
				/>
			) : null}

			<details className="rounded-[28px] border bg-card" open={m.picked}>
				<summary className="cursor-pointer px-5 py-4 font-semibold">
					Pick exact weeks{m.picked ? ` (${m.plans.length} picked)` : ""}
				</summary>
				<form
					action="/services/schedule"
					method="get"
					className="flex flex-col gap-3 border-t p-5"
				>
					{m.typeId ? (
						<input type="hidden" name="type" value={m.typeId} />
					) : null}
					<input type="hidden" name="month" value={params.month} />
					{m.choices.length === 0 ? (
						<p className="text-muted-foreground text-sm">
							No services in the next three months.
						</p>
					) : (
						<ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
							{m.choices.map((c) => (
								<li key={c.id}>
									<label className="flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm hover:bg-muted/60">
										<input
											type="checkbox"
											name="plan"
											value={c.id}
											defaultChecked={m.plans.some((p) => p.id === c.id)}
											className="size-5 accent-primary"
										/>
										<span className="tabular-nums">
											{new Date(`${c.day}T12:00:00Z`).toLocaleDateString(
												"en-US",
												{
													timeZone: "UTC",
													weekday: "short",
													month: "short",
													day: "numeric",
												},
											)}
										</span>
										<span className="truncate text-muted-foreground">
											{c.title}
										</span>
									</label>
								</li>
							))}
						</ul>
					)}
					<div className="flex flex-wrap gap-2">
						<Button type="submit">Show these</Button>
						{m.picked ? (
							<Button asChild variant="outline">
								<Link href={href({ count: { prev: 0, next: 4 } })}>
									Back to 4 weeks
								</Link>
							</Button>
						) : null}
					</div>
					<p className="text-muted-foreground text-xs">Up to 16 at once.</p>
				</form>
			</details>
		</main>
	);
}
