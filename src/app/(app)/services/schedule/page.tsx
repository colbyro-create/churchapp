// The matrix (docs/07 § 48, § 60): every position down the side, a month of
// services (or the ones you choose) across. Tap a box to schedule someone
// or take them off. "Fill open spots" suggests people for every open box.
import { ChevronLeft, ChevronRight, Wand2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrls } from "@/lib/storage/image-url";
import { churchTodayKey } from "@/modules/groups/queries";
import {
	matrixAssignFormAction,
	matrixUnassignFormAction,
} from "@/modules/scheduling/actions";
import {
	getScheduleMatrix,
	type MatrixCell,
} from "@/modules/scheduling/matrix";
import {
	MAX_NEXT,
	MAX_PREV,
	matrixQuery,
	monthTitle,
	parseMatrixParams,
	type RawMatrixParams,
	shiftMonth,
} from "@/modules/scheduling/matrix-params";
import {
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import { SeriesArt } from "@/modules/service-planning/components/series-art";
import { setPlanSeriesFormAction } from "@/modules/service-planning/series-actions";
import { seriesChoices } from "@/modules/service-planning/series-queries";
import { TOPIC_MAX } from "@/modules/service-planning/series-schema";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Matrix" };

const CELL = {
	unconfirmed: "bg-muted text-foreground",
	confirmed:
		"bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100",
	declined:
		"bg-rose-100 text-rose-900 line-through dark:bg-rose-950 dark:text-rose-100",
} as const;
const STATUS_WORD = {
	unconfirmed: "waiting",
	confirmed: "accepted",
	declined: "declined",
} as const;

const pill = (on: boolean) =>
	`rounded-full px-3 py-1 text-sm ${on ? "bg-primary text-primary-foreground" : "border text-muted-foreground hover:text-foreground"}`;

function Cell({
	cell,
	planId,
	positionId,
	label,
	back,
}: {
	cell: MatrixCell;
	planId: string;
	positionId: string;
	label: string;
	back: string;
}) {
	const empty = cell.needed === 0 && cell.people.length === 0;
	return (
		<details className="group relative">
			<summary
				className="flex min-h-11 cursor-pointer list-none flex-col gap-0.5 rounded-md p-1 hover:bg-muted/60 group-open:bg-muted/60 [&::-webkit-details-marker]:hidden"
				aria-label={`${label}: change who's serving`}
			>
				{cell.people.map((x) => (
					<span
						key={x.assignmentId}
						className={`block truncate rounded-md px-2 py-1 text-xs ${CELL[x.status]}`}
						title={`${x.name} (${STATUS_WORD[x.status]})`}
					>
						{x.name}
						<span className="sr-only"> ({STATUS_WORD[x.status]})</span>
					</span>
				))}
				{cell.open > 0 ? (
					<span className="block rounded-md border border-dashed px-2 py-1 text-muted-foreground text-xs">
						{cell.open > 1 ? `${cell.open} open` : "Open"}
					</span>
				) : null}
				{empty ? (
					<span className="block px-2 py-1 text-muted-foreground/60 text-xs">
						—
					</span>
				) : null}
			</summary>
			<div className="absolute top-full left-0 z-30 mt-1 flex w-72 flex-col gap-3 rounded-2xl border bg-popover p-3 text-popover-foreground shadow-lg">
				<p className="font-semibold text-sm">{label}</p>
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
										({STATUS_WORD[x.status]})
									</span>
								</span>
								{x.visible ? (
									<form action={matrixUnassignFormAction}>
										<input type="hidden" name="id" value={x.assignmentId} />
										<input type="hidden" name="back" value={back} />
										<Button
											type="submit"
											size="sm"
											variant="ghost"
											className="h-8 px-2"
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
							className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm"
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
						<Button type="submit" size="sm">
							Schedule
						</Button>
					</form>
				) : (
					<p className="text-muted-foreground text-xs">
						No one else on this position's team.{" "}
						<Link href={`/services/${planId}?tab=teams`} className="underline">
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
	art,
	choices,
	back,
}: {
	plan: MatrixPlan;
	art: string | undefined;
	choices: { id: string; title: string }[] | null;
	back: string;
}) {
	const face = (
		<span className="flex flex-col gap-1">
			{plan.seriesTitle || art ? (
				<SeriesArt
					url={art}
					title={plan.seriesTitle}
					className="w-full max-w-40"
				/>
			) : null}
			<span className="block truncate font-medium text-xs">
				{plan.seriesTitle ?? (choices ? "Add series" : "—")}
			</span>
			{plan.topic ? (
				<span className="line-clamp-2 block text-muted-foreground text-xs">
					{plan.topic}
				</span>
			) : null}
		</span>
	);
	if (!choices) return <div className="p-1">{face}</div>;
	return (
		<details className="group relative">
			<summary
				className="cursor-pointer list-none rounded-md p-1 hover:bg-muted/60 group-open:bg-muted/60 [&::-webkit-details-marker]:hidden"
				aria-label={`Series and topic for ${plan.title}`}
			>
				{face}
			</summary>
			<form
				action={setPlanSeriesFormAction}
				className="absolute top-full left-0 z-30 mt-1 flex w-72 flex-col gap-2 rounded-2xl border bg-popover p-3 text-popover-foreground shadow-lg"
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
				<Link
					href="/services/series"
					className="text-muted-foreground text-xs underline"
				>
					Series library (art, new series)
				</Link>
			</form>
		</details>
	);
}

export default async function SchedulePage({
	searchParams,
}: {
	searchParams: Promise<RawMatrixParams & { msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "serviceplan.assign")) notFound();
	const sp = await searchParams;
	const params = parseMatrixParams(sp, await churchTodayKey());
	const m = await getScheduleMatrix(user, params);
	const query = matrixQuery({ ...params, typeId: m.typeId });
	const back = `/services/schedule${query ? `?${query}` : ""}`;
	const monthLink = (month: string) =>
		`/services/schedule?${matrixQuery({ typeId: m.typeId, month })}`;
	const count = m.count;
	const typeLink = (typeId: string | null) =>
		`/services/schedule?${matrixQuery(count ? { typeId, count } : { typeId, month: params.month })}`;
	const canSeries = can(user, "serviceplan.update");
	const [choices, art] = await Promise.all([
		canSeries ? seriesChoices(user) : null,
		signedImageUrls(m.plans.map((p) => p.seriesImageKey)),
	]);
	const anySeries = canSeries || m.plans.some((p) => p.seriesTitle || p.topic);

	return (
		<main className="mx-auto flex w-full max-w-6xl flex-col gap-4">
			<Link
				href="/services"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Services
			</Link>
			<div className="flex flex-wrap items-end gap-3">
				<div className="flex-1">
					<h1 className="font-extrabold font-heading text-2xl tracking-tight">
						Matrix
					</h1>
					<p className="text-muted-foreground text-sm">
						Tap a box to schedule someone. Green = accepted, gray = waiting, red
						= declined, dashed = open.
					</p>
				</div>
				{m.plans.length ? (
					<Button asChild>
						<Link href={`/services/schedule/fill?${query}`}>
							<Wand2 className="size-4" aria-hidden="true" />
							Fill open spots
							{m.openCount ? ` (${m.openCount} open)` : ""}
						</Link>
					</Button>
				) : null}
			</div>

			<Msg msg={sp.msg} />
			<Done msg={sp.done} />

			<div className="flex flex-wrap items-center gap-2">
				<nav className="flex flex-wrap gap-1" aria-label="Service type">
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
				<div className="ml-auto flex items-center gap-1">
					<Button asChild size="icon" variant="outline" className="size-9">
						<Link
							href={monthLink(shiftMonth(params.month, -1))}
							aria-label="Previous month"
						>
							<ChevronLeft className="size-4" />
						</Link>
					</Button>
					<span className="min-w-36 text-center font-medium text-sm">
						{m.picked
							? "Chosen services"
							: count
								? "Around today"
								: monthTitle(params.month)}
					</span>
					<Button asChild size="icon" variant="outline" className="size-9">
						<Link
							href={monthLink(shiftMonth(params.month, 1))}
							aria-label="Next month"
						>
							<ChevronRight className="size-4" />
						</Link>
					</Button>
				</div>
			</div>

			<form
				action="/services/schedule"
				method="get"
				className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-3"
			>
				{m.typeId ? <input type="hidden" name="type" value={m.typeId} /> : null}
				<label className="flex flex-col gap-1 text-sm">
					<span className="font-medium">Previous plans</span>
					<input
						type="number"
						name="prev"
						min={0}
						max={MAX_PREV}
						defaultValue={count?.prev ?? 1}
						className="h-10 w-20 rounded-md border border-input bg-background px-2"
					/>
				</label>
				<label className="flex flex-col gap-1 text-sm">
					<span className="font-medium">Next plans</span>
					<input
						type="number"
						name="next"
						min={1}
						max={MAX_NEXT}
						defaultValue={count?.next ?? 4}
						className="h-10 w-20 rounded-md border border-input bg-background px-2"
					/>
				</label>
				<Button type="submit" variant={count ? "default" : "outline"}>
					Show
				</Button>
				<p className="basis-full text-muted-foreground text-xs sm:basis-auto">
					How many weeks to show, counting from today. Or use the arrows for a
					whole month.
				</p>
			</form>

			<details className="rounded-2xl border bg-card" open={m.picked}>
				<summary className="cursor-pointer px-4 py-3 font-medium text-sm">
					Choose services{m.picked ? ` (${m.plans.length} picked)` : ""}
				</summary>
				<form
					action="/services/schedule"
					method="get"
					className="flex flex-col gap-3 border-t p-4"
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
									<label className="flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm hover:bg-muted/60">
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
					<div className="flex gap-2">
						<Button type="submit" size="sm">
							Show these
						</Button>
						{m.picked ? (
							<Button asChild size="sm" variant="outline">
								<Link href={monthLink(params.month)}>Whole month</Link>
							</Button>
						) : null}
					</div>
					<p className="text-muted-foreground text-xs">Up to 16 at once.</p>
				</form>
			</details>

			{m.plans.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					No services {count ? "coming up" : `in ${monthTitle(params.month)}`}.{" "}
					<Link href="/services" className="underline">
						Add a plan
					</Link>
				</p>
			) : (
				<div className="overflow-x-auto rounded-2xl border bg-card pb-72">
					<table className="w-full border-collapse text-sm">
						<thead>
							<tr>
								<th className="sticky left-0 z-20 bg-card p-2 text-left font-medium text-muted-foreground">
									Position
								</th>
								{m.plans.map((p) => (
									<th key={p.id} className="min-w-32 p-2 text-left font-medium">
										<Link
											href={`/services/${p.id}?tab=teams`}
											className="hover:underline"
										>
											<span className="block">
												{formatInCampusTz(p.startsAt, p.timezone, "date")}
											</span>
											<span className="block font-normal text-muted-foreground text-xs">
												{p.title}
											</span>
										</Link>
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{anySeries ? (
								<tr className="border-t align-top">
									<th className="sticky left-0 z-20 bg-card p-2 text-left font-medium">
										Series & topic
									</th>
									{m.plans.map((p) => (
										<td key={p.id} className="p-1">
											<SeriesCell
												plan={p}
												art={
													p.seriesImageKey
														? art.get(p.seriesImageKey)
														: undefined
												}
												choices={choices}
												back={back}
											/>
										</td>
									))}
								</tr>
							) : null}
							{m.teams.map((team) => (
								<Fragment key={team.name}>
									<tr>
										<th
											colSpan={m.plans.length + 1}
											className="border-t bg-muted/40 px-2 py-1.5 text-left font-semibold text-xs uppercase tracking-wide"
										>
											{team.name}
										</th>
									</tr>
									{team.positions.map((pos) => (
										<tr key={pos.id} className="border-t align-top">
											<th className="sticky left-0 z-20 bg-card p-2 text-left font-medium">
												{pos.name}
											</th>
											{pos.cells.map((c, i) => {
												const plan = m.plans[i];
												if (!plan) return null;
												return (
													<td key={plan.id} className="p-1">
														<Cell
															cell={c}
															planId={plan.id}
															positionId={pos.id}
															label={`${pos.name}, ${formatInCampusTz(plan.startsAt, plan.timezone, "date")}`}
															back={back}
														/>
													</td>
												);
											})}
										</tr>
									))}
								</Fragment>
							))}
						</tbody>
					</table>
				</div>
			)}
		</main>
	);
}
