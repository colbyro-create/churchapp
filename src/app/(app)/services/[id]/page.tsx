// One service plan (docs/07 § 59): the service type, title and date with
// arrows to the previous / next plan of the same type; Order and Teams
// tabs; Times and Notes on the side; Print and Actions top right.

import {
	ChevronLeft,
	ChevronRight,
	ClipboardCheck,
	Clock,
	FileText,
	Images,
	LayoutGrid,
	MoreHorizontal,
	Pencil,
	Printer,
	StickyNote,
	Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { bigTab, bigTabsRow } from "@/components/big-tabs";
import { Menu } from "@/components/menu";
import { menuButton, menuItem } from "@/components/menu-item";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrl } from "@/lib/storage/image-url";
import { planAttendance, planCheckins } from "@/modules/attendance/queries";
import {
	ConnectionsIntro,
	EventConnections,
} from "@/modules/connections/components/panels";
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
	const tz = plan.event.campus.timezone;
	const tab = sp.tab === "teams" || sp.tab === "connections" ? sp.tab : "order";
	const [header, board, series, attendance, checkins] = await Promise.all([
		getPlanHeader(plan.id),
		canAssign && tab === "teams" ? getSchedulingBoard(user, plan.id) : null,
		getPlanSeries(plan.id),
		planAttendance(user, plan.id),
		planCheckins(user, plan.id),
	]);
	const [artUrl, choices] = await Promise.all([
		signedImageUrl(series.imageKey),
		canEdit ? seriesChoices(user, series.seriesId) : [],
	]);
	const canTeams = can(user, "team.manage") || canAssign;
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

	return (
		<main className="flex w-full flex-col gap-5">
			<div className="flex flex-wrap items-start gap-3">
				{series.seriesTitle || artUrl ? (
					<SeriesArt
						url={artUrl}
						title={series.seriesTitle}
						className="w-36 shrink-0 sm:w-48"
					/>
				) : null}
				<div className="min-w-0 flex-1">
					<BackLink
						href={
							header?.serviceType
								? `/services/types/${header.serviceType.id}?tab=plans`
								: "/services"
						}
					>
						{header?.serviceType?.name ?? "Services"}
					</BackLink>
					<h1 className="font-heading font-extrabold text-2xl tracking-tight">
						{plan.title}
					</h1>
					{series.seriesTitle ? (
						<p className="text-muted-foreground text-sm">
							Series: {series.seriesTitle}
						</p>
					) : null}
					{series.topic ? (
						<p className="break-words font-medium text-sm">{series.topic}</p>
					) : null}
					<div className="mt-2 flex flex-wrap items-center gap-2">
						<div className="flex overflow-hidden rounded-md border">
							{header?.prevId ? (
								<Link
									href={`/services/${header.prevId}${tab === "teams" ? "?tab=teams" : ""}`}
									className="p-2 hover:bg-muted"
									aria-label="Previous plan"
								>
									<ChevronLeft className="size-4" />
								</Link>
							) : (
								<span
									className="p-2 text-muted-foreground/40"
									aria-hidden="true"
								>
									<ChevronLeft className="size-4" />
								</span>
							)}
							{header?.nextId ? (
								<Link
									href={`/services/${header.nextId}${tab === "teams" ? "?tab=teams" : ""}`}
									className="border-l p-2 hover:bg-muted"
									aria-label="Next plan"
								>
									<ChevronRight className="size-4" />
								</Link>
							) : (
								<span
									className="border-l p-2 text-muted-foreground/40"
									aria-hidden="true"
								>
									<ChevronRight className="size-4" />
								</span>
							)}
						</div>
						<span className="rounded-full border px-3 py-1 font-medium text-sm">
							{formatInCampusTz(plan.event.startsAt, tz, "longDate")}
						</span>
						<span className="rounded-full bg-muted px-2.5 py-0.5 text-xs">
							{STATUS_LABEL[plan.status]}
						</span>
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					{canAssign ? (
						<Button asChild size="lg" variant="outline">
							<Link href={matrixHref}>
								<LayoutGrid className="size-4" aria-hidden="true" />
								Matrix
							</Link>
						</Button>
					) : null}
					{canTeams ? (
						<Button asChild size="lg" variant="outline">
							<Link href="/services/teams">
								<Users className="size-4" aria-hidden="true" />
								Manage teams
							</Link>
						</Button>
					) : null}
					<Button asChild size="lg" variant="outline">
						<Link href={`${here}/print`}>
							<Printer className="size-4" aria-hidden="true" />
							Print
						</Link>
					</Button>
					{canEdit || canDelete ? (
						<Menu
							label={
								<>
									Actions
									<MoreHorizontal className="size-4" aria-hidden="true" />
								</>
							}
							summaryClassName={menuButton}
						>
							{canEdit ? (
								<Link href={`${here}/edit`} className={menuItem}>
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
			</div>

			<Msg msg={sp.msg} />
			<Done msg={sp.done} />

			<div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
				<aside className="flex flex-col gap-4 text-sm">
					{checkins?.events.length ? (
						<section className="rounded-2xl border bg-card p-3">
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
							className="flex items-center gap-2 rounded-2xl border border-dashed p-3 text-muted-foreground hover:bg-muted/40"
						>
							<ClipboardCheck className="size-4" aria-hidden="true" />
							Set up check-ins for {header.serviceType.name}
						</Link>
					) : null}
					{attendance.map((a) => (
						<Link
							key={a.eventId}
							href={`/checkins/${a.eventId}/sessions/${a.key}`}
							className="flex items-center justify-between gap-2 rounded-2xl border bg-card p-3"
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
						<details
							className="rounded-2xl border bg-card"
							open={!series.seriesId}
						>
							<summary className="flex cursor-pointer items-center gap-2 p-3 font-semibold">
								<Images className="size-4" aria-hidden="true" />
								Series & topic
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
					<section className="rounded-2xl border bg-card p-3">
						<h2 className="mb-1 flex items-center gap-2 font-semibold">
							<Clock className="size-4" aria-hidden="true" />
							Times
						</h2>
						<p>
							{formatInCampusTz(plan.event.startsAt, tz, "time")}
							{plan.event.endsAt
								? ` – ${formatInCampusTz(plan.event.endsAt, tz, "time")}`
								: ""}
						</p>
						<p className="text-muted-foreground">
							{formatInCampusTz(plan.event.startsAt, tz, "weekdayDate")}
						</p>
						{plan.event.location ? (
							<p className="text-muted-foreground">{plan.event.location}</p>
						) : null}
					</section>
					<section className="rounded-2xl border bg-card p-3">
						<h2 className="mb-1 flex items-center gap-2 font-semibold">
							<StickyNote className="size-4" aria-hidden="true" />
							Notes
						</h2>
						{plan.notes ? (
							<p className="whitespace-pre-wrap">{plan.notes}</p>
						) : (
							<p className="text-muted-foreground">
								No notes.{" "}
								{canEdit ? (
									<Link href={`${here}/edit`} className="underline">
										Add
									</Link>
								) : null}
							</p>
						)}
					</section>
				</aside>

				<div className="flex min-w-0 flex-col gap-4">
					<nav className={bigTabsRow} aria-label="Plan">
						{(
							[
								["order", "Order", here],
								["teams", "Teams", `${here}?tab=teams`],
								["connections", "Connections", `${here}?tab=connections`],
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
						<section
							aria-label="Order of service"
							className="overflow-hidden rounded-2xl border bg-card"
						>
							<div className="grid grid-cols-[4.5rem_1fr_auto] gap-3 border-b px-3 py-2 font-semibold text-muted-foreground text-xs uppercase tracking-wider sm:grid-cols-[4rem_4.5rem_1fr_auto]">
								<span className="hidden sm:block">Time</span>
								<span>Length</span>
								<span>Title</span>
								<span className="sr-only">Actions</span>
							</div>
							{plan.items.length === 0 ? (
								<p className="p-4 text-muted-foreground text-sm">
									No items yet. Add the first one below, or start from a
									template.
								</p>
							) : (
								<ol className="divide-y">
									{plan.items.map((item, idx) => {
										const kind = item.itemType as ItemKind;
										const isHeader = kind === "header";
										return (
											<li
												key={item.id}
												className={`grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 px-3 py-2 sm:grid-cols-[4rem_4.5rem_1fr_auto] ${isHeader ? "bg-muted/60" : ""}`}
											>
												<span className="hidden font-mono text-muted-foreground text-xs sm:block">
													{isHeader
														? ""
														: formatInCampusTz(
																starts[idx] ?? plan.event.startsAt,
																tz,
																"time",
															).replace(" ", "")}
												</span>
												<span className="font-mono text-sm tabular-nums">
													{isHeader
														? ""
														: formatLength(item.durationSeconds) || "0:00"}
												</span>
												<span className="min-w-0">
													<span
														className={`block break-words ${isHeader ? "font-semibold text-sm uppercase tracking-wide" : kind === "media" ? "italic" : "font-medium"}`}
													>
														{item.title}
													</span>
													{item.refScripture || item.notes ? (
														<span className="block truncate text-muted-foreground text-xs">
															{[item.refScripture, item.notes]
																.filter(Boolean)
																.join(" · ")}
														</span>
													) : null}
												</span>
												<span className="flex items-center gap-0.5">
													{!isHeader && kind !== "segment" ? (
														<span className="mr-1 hidden rounded bg-muted px-1.5 py-0.5 text-xs sm:inline">
															{KIND_LABEL[kind]}
														</span>
													) : null}
													{canEdit ? (
														<>
															<form action={reorderPlanItemFormAction}>
																<input
																	type="hidden"
																	name="id"
																	value={item.id}
																/>
																<input
																	type="hidden"
																	name="planId"
																	value={plan.id}
																/>
																<input
																	type="hidden"
																	name="direction"
																	value="up"
																/>
																<Button
																	type="submit"
																	variant="ghost"
																	size="sm"
																	disabled={idx === 0}
																	aria-label={`Move ${item.title} up`}
																>
																	↑
																</Button>
															</form>
															<form action={reorderPlanItemFormAction}>
																<input
																	type="hidden"
																	name="id"
																	value={item.id}
																/>
																<input
																	type="hidden"
																	name="planId"
																	value={plan.id}
																/>
																<input
																	type="hidden"
																	name="direction"
																	value="down"
																/>
																<Button
																	type="submit"
																	variant="ghost"
																	size="sm"
																	disabled={idx === plan.items.length - 1}
																	aria-label={`Move ${item.title} down`}
																>
																	↓
																</Button>
															</form>
															<Button asChild variant="ghost" size="sm">
																<Link
																	href={`${here}/items/${item.id}/edit`}
																	aria-label={`Edit ${item.title}`}
																>
																	<Pencil className="size-3.5" />
																</Link>
															</Button>
															<RemovePlanItemButton
																id={item.id}
																planId={plan.id}
																label={item.title}
															/>
														</>
													) : null}
												</span>
											</li>
										);
									})}
								</ol>
							)}
							{canEdit ? (
								<form
									action={quickAddItemFormAction}
									className="flex flex-col gap-2 border-t bg-muted/30 p-3 sm:flex-row"
								>
									<input type="hidden" name="planId" value={plan.id} />
									<input type="hidden" name="back" value={here} />
									<select
										name="itemType"
										defaultValue="segment"
										aria-label="Kind"
										className={`${fieldCls} sm:w-28`}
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
										placeholder="Add item…"
										aria-label="New item title"
										className={fieldCls}
									/>
									<input
										name="length"
										placeholder="5:00"
										aria-label="Length (minutes:seconds)"
										className={`${fieldCls} sm:w-24`}
									/>
									<Button type="submit" size="sm" className="h-9">
										Add
									</Button>
								</form>
							) : null}
							<div className="flex items-center justify-between border-t px-3 py-2 text-sm">
								<span className="text-muted-foreground">
									{plan.items.filter((i) => i.itemType !== "header").length}{" "}
									items
								</span>
								<span className="font-medium">
									Total: {formatLength(total) || "0:00"}
								</span>
							</div>
						</section>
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
														<input
															type="hidden"
															name="assignmentId"
															value={a.id}
														/>
														<input
															type="hidden"
															name="planId"
															value={plan.id}
														/>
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
														<input
															type="hidden"
															name="assignmentId"
															value={a.id}
														/>
														<input
															type="hidden"
															name="planId"
															value={plan.id}
														/>
														<input
															type="hidden"
															name="response"
															value="declined"
														/>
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
				</div>
			</div>
		</main>
	);
}
