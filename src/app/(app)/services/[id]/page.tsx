// One service plan (docs/07 § 59; Option A look § 94): a teal header with
// the date, series, week and topic, arrows to the previous / next plan of
// the same type, Print and Actions; tabs Order · Team · Connections. The
// Order tab is the plan itself, with the series, totals, times, notes and
// check-ins beside it — no team or open spots there (that's the Team tab).

import {
	ArrowDown,
	ArrowUp,
	ChevronLeft,
	ChevronRight,
	ClipboardCheck,
	Clock,
	FileText,
	Images,
	LayoutGrid,
	ListChecks,
	MoreHorizontal,
	Pencil,
	Presentation,
	Printer,
	StickyNote,
	Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { bigTab, bigTabsRow } from "@/components/big-tabs";
import { Menu } from "@/components/menu";
import { menuItem } from "@/components/menu-item";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { PRESENT_IN_LEADER_APP } from "@/lib/features";
import { signedImageUrl } from "@/lib/storage/image-url";
import { planAttendance, planCheckins } from "@/modules/attendance/queries";
import {
	ConnectionsIntro,
	EventConnections,
} from "@/modules/connections/components/panels";
import { InviteSection } from "@/modules/invites/components/invite-section";
import { SchedulingBoardView } from "@/modules/scheduling/components/board";
import { matrixQuery } from "@/modules/scheduling/matrix-params";
import { getSchedulingBoard } from "@/modules/scheduling/queries";
import { respondToAssignmentFormAction } from "@/modules/service-planning/assignments/actions";
import { DeleteServiceButton } from "@/modules/service-planning/components/delete-service-button";
import {
	Done,
	fieldCls,
	Msg,
} from "@/modules/service-planning/components/plan-ui";
import { SeriesArt } from "@/modules/service-planning/components/series-art";
import { reorderPlanItemFormAction } from "@/modules/service-planning/items/actions";
import { RemovePlanItemButton } from "@/modules/service-planning/items/components/remove-plan-item-button";
import {
	SortableOrder,
	type SortableRow,
} from "@/modules/service-planning/items/components/sortable-order";
import {
	ADD_KINDS,
	formatLength,
	type ItemKind,
	itemStarts,
	KIND_LABEL,
	totalLength,
} from "@/modules/service-planning/plan-rules";
import {
	quickAddItemFormAction,
	saveTemplateFromPlanFormAction,
	setPlanCheckinsFormAction,
} from "@/modules/service-planning/plans-actions";
import { getPlanHeader } from "@/modules/service-planning/plans-queries";
import type { PlanAssignmentRow } from "@/modules/service-planning/queries";
import { getServicePlan } from "@/modules/service-planning/queries";
import { setPlanSeriesFormAction } from "@/modules/service-planning/series-actions";
import {
	getPlanSeries,
	seriesChoices,
} from "@/modules/service-planning/series-queries";
import { TOPIC_MAX } from "@/modules/service-planning/series-schema";
import { seriesWeeks } from "@/modules/service-planning/series-weeks";

export const metadata: Metadata = { title: "Plan" };
export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<"draft" | "scheduled" | "completed", string> = {
	draft: "Draft",
	scheduled: "Scheduled",
	completed: "Completed",
};

const ASSIGNMENT_STATUS_LABEL: Record<PlanAssignmentRow["status"], string> = {
	unconfirmed: "Unconfirmed",
	confirmed: "Confirmed",
	declined: "Declined",
};

const ASSIGNMENT_STATUS_CLASS: Record<PlanAssignmentRow["status"], string> = {
	unconfirmed: "bg-muted text-muted-foreground",
	confirmed:
		"bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
	declined: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
};

export default async function ServicePlanDetailPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ tab?: string; msg?: string; done?: string }>;
}) {
	const [{ id }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const plan = await getServicePlan(user, id);
	if (!plan) notFound();

	const canEdit = can(user, "serviceplan.update");
	const canDelete = can(user, "serviceplan.delete");
	const canAssign = can(user, "serviceplan.assign");
	const canPresent = PRESENT_IN_LEADER_APP && can(user, "present.view");
	// Team leaders schedule their own team; leaders of teams that edit
	// plans (e.g. Worship) change the order of service (docs/07 § 95).
	const canLead = (user.ledTeamIds?.length ?? 0) > 0;
	const canOrder = can(user, "serviceplan.edit_order");
	const tz = plan.event.campus.timezone;
	const tab =
		sp.tab === "teams" || sp.tab === "connections" || sp.tab === "invite"
			? sp.tab
			: "order";
	const [header, board, series, attendance, checkins] = await Promise.all([
		getPlanHeader(plan.id),
		(canAssign || canLead) && tab === "teams"
			? getSchedulingBoard(user, plan.id)
			: null,
		getPlanSeries(plan.id),
		planAttendance(user, plan.id),
		planCheckins(user, plan.id),
	]);
	const [artUrl, choices] = await Promise.all([
		signedImageUrl(series.imageKey),
		canEdit ? seriesChoices(user, series.seriesId) : [],
	]);
	const canTeams = can(user, "team.manage") || canAssign || canLead;
	const matrixHref = `/services/schedule?${matrixQuery({
		typeId: header?.serviceType?.id ?? null,
		month: formatInCampusTz(
			plan.event.startsAt,
			tz,
			"inputDatetimeLocal",
		).slice(0, 7),
	})}`;
	const total = totalLength(plan.items);
	const starts = itemStarts(plan.items, plan.event.startsAt);
	const here = `/services/${plan.id}`;
	const weeks = await seriesWeeks([series.seriesId]);
	const week = weeks.week.get(plan.id) ?? null;
	const weekTotal = series.seriesId
		? (weeks.total.get(series.seriesId) ?? null)
		: null;

	const kindChip: Partial<Record<ItemKind, string>> = {
		song: "bg-hc-teal text-white",
		media: "bg-hc-sage text-hc-deep",
		scripture: "bg-hc-plum text-white",
		announcement: "bg-muted text-foreground",
		note: "bg-muted text-foreground",
		segment: "bg-muted text-foreground",
	};
	const itemCount = plan.items.filter((i) => i.itemType !== "header").length;
	const songCount = plan.items.filter((i) => i.itemType === "song").length;
	const day = plan.event.startsAt.toLocaleDateString("en-US", {
		timeZone: tz,
		weekday: "long",
		month: "short",
		day: "numeric",
	});
	const when = `${day} · ${formatInCampusTz(plan.event.startsAt, tz, "time")}`;
	const tabQs = tab === "order" ? "" : `?tab=${tab}`;
	const arrow =
		"grid size-11 shrink-0 place-items-center rounded-full bg-hc-deep text-white hover:bg-hc-deep/80";
	const arrowOff =
		"grid size-11 shrink-0 place-items-center rounded-full bg-hc-deep/40 text-white/40";

	return (
		<main className="flex w-full flex-col gap-5">
			<header className="flex flex-wrap items-center gap-4 rounded-[28px] bg-hc-teal-dark px-5 py-5 text-white sm:px-6">
				<Link
					href={
						header?.serviceType
							? `/services/types/${header.serviceType.id}?tab=plans`
							: "/services"
					}
					className="grid size-12 shrink-0 place-items-center rounded-full bg-hc-deep hover:bg-hc-deep/80 print:hidden"
				>
					<ChevronLeft
						className="size-7"
						strokeWidth={2.25}
						aria-hidden="true"
					/>
					<span className="sr-only">
						Back to {header?.serviceType?.name ?? "Services"}
					</span>
				</Link>
				{series.seriesTitle || artUrl ? (
					<SeriesArt
						url={artUrl}
						title={series.seriesTitle}
						className="hidden w-32 shrink-0 sm:block"
					/>
				) : null}
				<div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
					<p className="font-semibold text-sm text-white/85">{when}</p>
					<h1 className="break-words font-extrabold font-heading text-3xl leading-tight tracking-tight sm:text-4xl">
						{series.seriesTitle ?? plan.title}
					</h1>
					<div className="mt-1 flex flex-wrap gap-2">
						{series.seriesTitle ? (
							<span className="rounded-full bg-hc-deep px-3 py-1.5 font-semibold text-sm">
								{week ? `Week ${week}` : plan.title}
								{series.topic ? ` · “${series.topic}”` : ""}
							</span>
						) : series.topic ? (
							<span className="rounded-full bg-hc-deep px-3 py-1.5 font-semibold text-sm">
								“{series.topic}”
							</span>
						) : null}
						<span className="rounded-full bg-hc-deep px-3 py-1.5 font-semibold text-sm">
							Order: {total ? `${Math.round(total / 60)} min` : "empty"}
						</span>
						{checkins?.events.length && checkins.on ? (
							<span className="rounded-full bg-hc-deep px-3 py-1.5 font-semibold text-sm">
								Kids check-in on
							</span>
						) : null}
						{plan.status !== "scheduled" ? (
							<span className="rounded-full bg-hc-sun px-3 py-1.5 font-semibold text-hc-deep text-sm">
								{STATUS_LABEL[plan.status]}
							</span>
						) : null}
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					{header?.prevId ? (
						<Link
							href={`/services/${header.prevId}${tabQs}`}
							className={arrow}
							aria-label="Previous plan"
						>
							<ChevronLeft className="size-5" />
						</Link>
					) : (
						<span className={arrowOff} aria-hidden="true">
							<ChevronLeft className="size-5" />
						</span>
					)}
					{header?.nextId ? (
						<Link
							href={`/services/${header.nextId}${tabQs}`}
							className={arrow}
							aria-label="Next plan"
						>
							<ChevronRight className="size-5" />
						</Link>
					) : (
						<span className={arrowOff} aria-hidden="true">
							<ChevronRight className="size-5" />
						</span>
					)}
					{canAssign ? (
						<Link
							href={`/services/run?plan=${plan.id}`}
							className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 font-semibold text-hc-deep hover:bg-white/90"
						>
							<ListChecks className="size-4" aria-hidden="true" />
							Run sheet
						</Link>
					) : null}
					{canPresent ? (
						<Link
							href={`/slides/plans/${plan.id}`}
							className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 font-semibold text-hc-deep hover:bg-white/90"
						>
							<Presentation className="size-4" aria-hidden="true" />
							Slides
						</Link>
					) : null}
					<Link
						href={`${here}/print`}
						className="inline-flex h-12 items-center gap-2 rounded-full border-2 border-white px-5 font-semibold hover:bg-white/10"
					>
						<Printer className="size-4" aria-hidden="true" />
						Print
					</Link>
					{canEdit || canDelete || canAssign || canTeams ? (
						<Menu
							label={
								<>
									Actions
									<MoreHorizontal className="size-4" aria-hidden="true" />
								</>
							}
							summaryClassName="h-12 rounded-full bg-white px-5 font-semibold text-base text-hc-teal-dark hover:bg-white/90"
						>
							{canAssign || canLead ? (
								<Link href={matrixHref} className={menuItem}>
									<LayoutGrid className="size-4" aria-hidden="true" />
									Scheduler
								</Link>
							) : null}
							{canTeams ? (
								<Link href="/services/teams" className={menuItem}>
									<Users className="size-4" aria-hidden="true" />
									Serve teams
								</Link>
							) : null}
							{canEdit ? (
								<Link
									href={`${here}/edit`}
									className={`${menuItem} ${canAssign || canTeams ? "border-t" : ""}`}
								>
									<Pencil className="size-4" aria-hidden="true" />
									Edit details
								</Link>
							) : null}
							{canEdit && header?.serviceType ? (
								<form
									action={saveTemplateFromPlanFormAction}
									className="flex flex-col gap-1.5 border-t p-2"
								>
									<input type="hidden" name="planId" value={plan.id} />
									<input type="hidden" name="back" value={here} />
									<label
										htmlFor="tpl-name"
										className="flex items-center gap-2 px-1 font-medium"
									>
										<FileText className="size-4" aria-hidden="true" />
										Save as template
									</label>
									<input
										id="tpl-name"
										name="name"
										required
										maxLength={80}
										placeholder="Template name"
										defaultValue={plan.title}
										className={fieldCls}
									/>
									<Button type="submit" size="sm">
										Save template
									</Button>
								</form>
							) : null}
							{canDelete ? (
								<div className="border-t p-1">
									<DeleteServiceButton id={plan.id} label={plan.title} />
								</div>
							) : null}
						</Menu>
					) : null}
				</div>
			</header>

			<Msg msg={sp.msg} />
			<Done msg={sp.done} />

			<nav className={bigTabsRow} aria-label="Plan">
				{(
					[
						["order", "Order", here],
						["teams", "Team", `${here}?tab=teams`],
						["connections", "Connections", `${here}?tab=connections`],
						["invite", "Invite", `${here}?tab=invite`],
					] as const
				).map(([key, label, href]) => (
					<Link
						key={key}
						href={href}
						aria-current={tab === key ? "page" : undefined}
						className={bigTab(tab === key)}
					>
						{label}
					</Link>
				))}
			</nav>

			{tab === "order" ? (
				<div className="grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
					<section
						aria-label="Order of service"
						className="flex flex-col gap-2 rounded-[28px] border bg-card p-3 sm:p-4"
					>
						{plan.items.length === 0 ? (
							<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground">
								No items yet. Add the first one below, or start from a template.
							</p>
						) : (
							(() => {
								const rows: SortableRow[] = plan.items.map((item, idx) => {
									const kind = item.itemType as ItemKind;
									const tools = canOrder ? (
										<ItemTools
											key="tools"
											item={item}
											idx={idx}
											count={plan.items.length}
											planId={plan.id}
											here={here}
										/>
									) : null;
									if (kind === "header")
										return {
											id: item.id,
											title: item.title,
											className:
												"flex flex-wrap items-center gap-2 px-2 pt-2 sm:flex-nowrap",
											content: (
												<>
													<span className="min-w-0 flex-1 break-words font-bold text-hc-accent text-sm uppercase tracking-wider">
														{item.title}
													</span>
													{tools}
												</>
											),
										};
									return {
										id: item.id,
										title: item.title,
										className:
											"flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-muted/70 px-3 py-3 sm:flex-nowrap sm:px-4",
										content: (
											<>
												<span className="w-[4.5rem] shrink-0 whitespace-nowrap font-bold text-sm tabular-nums">
													{formatInCampusTz(
														starts[idx] ?? plan.event.startsAt,
														tz,
														"time",
													)}
												</span>
												<span className="min-w-0 flex-1">
													<span
														className={`block break-words font-semibold ${kind === "media" ? "italic" : ""}`}
													>
														{item.title}
													</span>
													{item.refScripture || item.notes ? (
														<span className="block truncate text-muted-foreground text-sm">
															{[item.refScripture, item.notes]
																.filter(Boolean)
																.join(" · ")}
														</span>
													) : null}
												</span>
												{kind !== "segment" ? (
													<span
														className={`hidden shrink-0 rounded-full px-2.5 py-1 font-bold text-xs sm:inline ${kindChip[kind] ?? "bg-muted"}`}
													>
														{KIND_LABEL[kind]}
													</span>
												) : null}
												<span className="w-12 shrink-0 text-right text-muted-foreground tabular-nums">
													{formatLength(item.durationSeconds) || "0:00"}
												</span>
												{tools}
											</>
										),
									};
								});
								// Grab and drag (docs/07 § 113); arrows stay too.
								return canOrder ? (
									<SortableOrder
										key={rows.map((r) => r.id).join()}
										rows={rows}
									/>
								) : (
									<ol className="flex flex-col gap-2">
										{rows.map((r) => (
											<li key={r.id} className={r.className}>
												{r.content}
											</li>
										))}
									</ol>
								);
							})()
						)}
						{canOrder ? (
							<form
								action={quickAddItemFormAction}
								className="mt-1 flex flex-col gap-2 rounded-2xl border-2 border-dashed p-2 sm:flex-row"
							>
								<input type="hidden" name="planId" value={plan.id} />
								<input type="hidden" name="back" value={here} />
								<select
									name="itemType"
									defaultValue="segment"
									aria-label="Kind"
									className={`${fieldCls} sm:w-32`}
								>
									{ADD_KINDS.map((k) => (
										<option key={k.value} value={k.value}>
											{k.label}
										</option>
									))}
								</select>
								<input
									name="title"
									required
									maxLength={200}
									placeholder="Add a song, item, header or media…"
									aria-label="New item title"
									className={fieldCls}
								/>
								<input
									name="length"
									placeholder="5:00"
									aria-label="Length (minutes:seconds)"
									className={`${fieldCls} sm:w-24`}
								/>
								<Button type="submit">Add</Button>
							</form>
						) : null}
					</section>

					<aside className="flex min-w-0 flex-col gap-4">
						{series.seriesTitle ? (
							<Link
								href={`/services/series/${series.seriesId}`}
								className="flex items-center gap-4 rounded-[28px] border bg-card p-4 hover:border-hc-teal"
							>
								<SeriesArt
									url={artUrl}
									title={series.seriesTitle}
									className="w-24 shrink-0"
								/>
								<span className="flex min-w-0 flex-col">
									<span className="text-muted-foreground text-sm">
										Series
										{week
											? ` · week ${week}${weekTotal ? ` of ${weekTotal}` : ""}`
											: ""}
									</span>
									<span className="break-words font-extrabold font-heading text-xl leading-tight">
										{series.topic ?? series.seriesTitle}
									</span>
									{series.topic ? (
										<span className="text-muted-foreground text-sm">
											{series.seriesTitle}
										</span>
									) : null}
								</span>
							</Link>
						) : null}
						<div className="grid grid-cols-3 gap-2 rounded-[28px] border bg-card p-4 text-center">
							<div>
								<p className="font-extrabold font-heading text-3xl tabular-nums">
									{Math.round(total / 60)}
								</p>
								<p className="text-muted-foreground text-sm">minutes</p>
							</div>
							<div>
								<p className="font-extrabold font-heading text-3xl tabular-nums">
									{itemCount}
								</p>
								<p className="text-muted-foreground text-sm">
									{itemCount === 1 ? "item" : "items"}
								</p>
							</div>
							<div>
								<p className="font-extrabold font-heading text-3xl tabular-nums">
									{songCount}
								</p>
								<p className="text-muted-foreground text-sm">
									{songCount === 1 ? "song" : "songs"}
								</p>
							</div>
						</div>
						<section className="rounded-[22px] border bg-card p-4">
							<h2 className="mb-1 flex items-center gap-2 font-semibold text-muted-foreground text-sm">
								<Clock className="size-4" aria-hidden="true" />
								Times
							</h2>
							<p className="font-bold">
								{formatInCampusTz(plan.event.startsAt, tz, "time")}
								{plan.event.endsAt
									? ` – ${formatInCampusTz(plan.event.endsAt, tz, "time")}`
									: ""}
							</p>
							<p className="text-muted-foreground">{day}</p>
							{plan.event.location ? (
								<p className="text-muted-foreground">{plan.event.location}</p>
							) : null}
						</section>
						<section className="rounded-[22px] border bg-card p-4">
							<h2 className="mb-1 flex items-center gap-2 font-semibold text-muted-foreground text-sm">
								<StickyNote className="size-4" aria-hidden="true" />
								Notes
							</h2>
							{plan.notes ? (
								<p className="whitespace-pre-wrap">{plan.notes}</p>
							) : (
								<p className="text-muted-foreground">
									No notes.{" "}
									{canEdit ? (
										<Link
											href={`${here}/edit`}
											className="font-semibold underline"
										>
											Add
										</Link>
									) : null}
								</p>
							)}
						</section>
						{checkins?.events.length ? (
							<section className="rounded-[22px] border bg-card p-4">
								<p className="flex items-center gap-2 font-semibold">
									<ClipboardCheck className="size-4" aria-hidden="true" />
									Check-ins
									<span
										className={`ml-auto rounded-full px-2 py-0.5 font-semibold text-xs ${checkins.on ? "bg-hc-teal/15 text-hc-accent" : "bg-muted text-muted-foreground"}`}
									>
										{checkins.on ? "On" : "Off"}
									</span>
								</p>
								<p className="mt-1 text-muted-foreground text-xs">
									{checkins.on
										? `Kids check-in, parent pre-check and usher headcounts are open for this service (${checkins.events.map((e) => e.name).join(", ")}).`
										: "No kids check-in or usher headcounts for this service."}
								</p>
								{canEdit ? (
									<form action={setPlanCheckinsFormAction} className="mt-2">
										<input type="hidden" name="planId" value={plan.id} />
										<input
											type="hidden"
											name="on"
											value={checkins.on ? "0" : "1"}
										/>
										<Button
											type="submit"
											size="sm"
											variant="outline"
											className="w-full"
										>
											{checkins.on ? "Turn check-ins off" : "Turn check-ins on"}
										</Button>
									</form>
								) : null}
							</section>
						) : canEdit &&
							can(user, "attendance.manage") &&
							header?.serviceType ? (
							<Link
								href="/checkins/new"
								className="flex items-center gap-2 rounded-[22px] border border-dashed p-4 text-muted-foreground hover:bg-muted/40"
							>
								<ClipboardCheck className="size-4" aria-hidden="true" />
								Set up check-ins for {header.serviceType.name}
							</Link>
						) : null}
						{attendance.map((a) => (
							<Link
								key={a.eventId}
								href={`/checkins/${a.eventId}/sessions/${a.key}`}
								className="flex items-center justify-between gap-2 rounded-[22px] border bg-card p-4"
							>
								<span className="font-semibold">Attendance</span>
								<span
									className={
										a.total === null
											? "text-hc-accent"
											: "font-bold text-lg tabular-nums"
									}
								>
									{a.total === null ? "Enter counts" : a.total}
								</span>
							</Link>
						))}
						{canEdit ? (
							<details className="rounded-[22px] border bg-card">
								<summary className="flex cursor-pointer items-center gap-2 p-4 font-semibold">
									<Images className="size-4" aria-hidden="true" />
									{series.seriesId
										? "Change series or topic"
										: "Add a series & topic"}
								</summary>
								<form
									action={setPlanSeriesFormAction}
									className="flex flex-col gap-3 border-t p-3"
								>
									<input type="hidden" name="planId" value={plan.id} />
									<input type="hidden" name="back" value={here} />
									<label className="flex flex-col gap-1">
										<span className="font-medium">Sermon series</span>
										<select
											name="seriesId"
											defaultValue={series.seriesId ?? ""}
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
									<label className="flex flex-col gap-1">
										<span className="font-medium">This week's topic</span>
										<input
											name="topic"
											defaultValue={series.topic ?? ""}
											maxLength={TOPIC_MAX}
											placeholder="e.g. Bread for the journey"
											className={fieldCls}
										/>
									</label>
									<Button type="submit" size="sm">
										Save
									</Button>
									<Link
										href={
											series.seriesId
												? `/services/series/${series.seriesId}`
												: "/services/series/new"
										}
										className="text-muted-foreground text-xs underline"
									>
										{series.seriesId
											? "Open this series (art, other weeks)"
											: "New series…"}
									</Link>
								</form>
							</details>
						) : null}
					</aside>
				</div>
			) : tab === "invite" ? (
				<InviteSection
					kind="sunday"
					id={plan.id}
					title="Join us Sunday"
					detail={[when, series.seriesTitle].filter(Boolean).join(" · ")}
					note="It opens a public “Join us Sunday” page with the date, time, series, directions and a Plan your visit button. Nothing from the order of service or the team is shown. After this service, the link shows the next one."
				/>
			) : tab === "connections" ? (
				<div className="flex flex-col gap-4">
					<ConnectionsIntro what="service" />
					<EventConnections
						user={user}
						eventId={plan.event.id}
						back={`${here}?tab=connections`}
					/>
				</div>
			) : board ? (
				<SchedulingBoardView planId={plan.id} board={board} />
			) : (
				<section className="flex flex-col gap-3">
					<h2 className="font-medium text-muted-foreground text-sm uppercase tracking-wide">
						Team · {plan.assignments.length}{" "}
						{plan.assignments.length === 1 ? "assignment" : "assignments"}
					</h2>
					{plan.assignments.length === 0 ? (
						<p className="rounded-md border border-dashed p-6 text-center text-muted-foreground text-sm">
							No one is assigned yet.
						</p>
					) : (
						<ul className="flex flex-col gap-1 rounded-lg border bg-card p-2 text-sm shadow-sm">
							{plan.assignments.map((a) => {
								const isOwn =
									user.personId !== null && a.person.id === user.personId;
								return (
									<li
										key={a.id}
										className="flex items-center gap-2 rounded-md px-2 py-2 hover:bg-muted/50"
									>
										<span className="w-40 shrink-0 font-medium">
											{a.teamPosition.name}
										</span>
										<span className="min-w-0 flex-1 truncate">
											{a.person.firstName} {a.person.lastName}
											{isOwn ? (
												<span className="ml-2 text-muted-foreground text-xs">
													(you)
												</span>
											) : null}
										</span>
										<span
											className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-xs ${ASSIGNMENT_STATUS_CLASS[a.status]}`}
										>
											{ASSIGNMENT_STATUS_LABEL[a.status]}
										</span>
										{isOwn && a.status !== "confirmed" ? (
											<form action={respondToAssignmentFormAction}>
												<input type="hidden" name="assignmentId" value={a.id} />
												<input type="hidden" name="planId" value={plan.id} />
												<input
													type="hidden"
													name="response"
													value="confirmed"
												/>
												<Button
													type="submit"
													variant="outline"
													size="sm"
													className="shrink-0"
												>
													Confirm
												</Button>
											</form>
										) : null}
										{isOwn && a.status !== "declined" ? (
											<form action={respondToAssignmentFormAction}>
												<input type="hidden" name="assignmentId" value={a.id} />
												<input type="hidden" name="planId" value={plan.id} />
												<input type="hidden" name="response" value="declined" />
												<Button
													type="submit"
													variant="outline"
													size="sm"
													className="shrink-0"
												>
													Decline
												</Button>
											</form>
										) : null}
									</li>
								);
							})}
						</ul>
					)}
				</section>
			)}
		</main>
	);
}

/** Move up / down, edit and remove for one order row. */
function ItemTools({
	item,
	idx,
	count,
	planId,
	here,
}: {
	item: { id: string; title: string };
	idx: number;
	count: number;
	planId: string;
	here: string;
}) {
	return (
		<span className="ml-auto flex shrink-0 items-center">
			<form action={reorderPlanItemFormAction}>
				<input type="hidden" name="id" value={item.id} />
				<input type="hidden" name="planId" value={planId} />
				<input type="hidden" name="direction" value="up" />
				<Button
					type="submit"
					variant="ghost"
					size="icon"
					disabled={idx === 0}
					aria-label={`Move ${item.title} up`}
				>
					<ArrowUp className="size-4" />
				</Button>
			</form>
			<form action={reorderPlanItemFormAction}>
				<input type="hidden" name="id" value={item.id} />
				<input type="hidden" name="planId" value={planId} />
				<input type="hidden" name="direction" value="down" />
				<Button
					type="submit"
					variant="ghost"
					size="icon"
					disabled={idx === count - 1}
					aria-label={`Move ${item.title} down`}
				>
					<ArrowDown className="size-4" />
				</Button>
			</form>
			<Button asChild variant="ghost" size="icon">
				<Link
					href={`${here}/items/${item.id}/edit`}
					aria-label={`Edit ${item.title}`}
				>
					<Pencil className="size-4" />
				</Link>
			</Button>
			<RemovePlanItemButton id={item.id} planId={planId} label={item.title} />
		</span>
	);
}
