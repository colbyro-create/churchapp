// Congregation app — Serving › Leaders (docs/07 § 63, look § 88). Locked
// unless you lead a serve team (or are staff). Pick a team, then:
//   • Schedule — the grid only (docs/07 § 153): tap "N open" to pick a name,
//     Needed + / −, and a Send button for "you're scheduled" notices.
//   • Team — people asking to join (Accept / Decline), add someone by
//     name (side by side), then the roster grouped Leaders + each position.
//   • Team settings at the bottom opens the leader app (docs/07 § 149).
// Nobody 18 or under is named to leaders; children are changed by staff.
import {
	ChevronDown,
	ChevronRight,
	Lock,
	Mail,
	Search,
	Settings,
	Users,
	X,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrls } from "@/lib/storage/image-url";
import { Notices } from "@/modules/congregation/components/notices";
import {
	ServingHeader,
	ServingTabs,
} from "@/modules/congregation/components/serving-tabs";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { NeedStepper } from "@/modules/scheduling/components/need-stepper";
import {
	type ResponseRow,
	ResponsesCard,
} from "@/modules/scheduling/components/responses-card";
import {
	SpotChip,
	SpotLegend,
} from "@/modules/scheduling/components/spot-chip";
import { TeamBadge } from "@/modules/scheduling/components/team-badge";
import { canNudge } from "@/modules/scheduling/notices";
import { decideServeRequestFormAction } from "@/modules/scheduling/requests-actions";
import { spotLook } from "@/modules/scheduling/status-look";
import {
	leadAddVolunteerFormAction,
	leadAssignFormAction,
	leadRemoveVolunteerFormAction,
} from "@/modules/scheduling/team-actions";
import {
	getLeadMatrix,
	getLeadTeam,
	LEAD_SEARCH_MIN,
	LEAD_WEEK_CHOICES,
	type LeadMatrix,
	type LeadTeamManage,
	leaderTeams,
	myLedTeams,
} from "@/modules/scheduling/team-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Leaders" };

type View = "schedule" | "team";

const chip = (on: boolean) =>
	`inline-flex h-11 items-center gap-1.5 rounded-full px-4 font-semibold text-sm ${
		on ? "bg-hc-deep text-white dark:bg-hc-teal-dark" : "border border-border"
	}`;

export default async function LeadersPage({
	searchParams,
}: {
	searchParams: Promise<{
		team?: string;
		weeks?: string;
		view?: string;
		q?: string;
		msg?: string;
		done?: string;
		needs?: string;
		pos?: string;
	}>;
}) {
	const user = await getCurrentUser();
	const sp = await searchParams;
	const led = await leaderTeams(user);
	const top = (
		<>
			<ServingHeader sub="Schedule your team and welcome new people." />
			<ServingTabs active="team" leaders={led.length > 0} />
		</>
	);
	if (!led.length) {
		return (
			<main className="flex flex-col gap-5">
				{top}
				<div className="hc-card flex flex-col items-center gap-3 px-6 py-12 text-center">
					<Lock className="size-8 text-hc-teal" aria-hidden="true" />
					<p className="font-bold font-heading">For serve team leaders</p>
					<p className="max-w-sm text-muted-foreground text-sm">
						When the church makes you a team leader, you can schedule your team
						and welcome new people here.
					</p>
				</div>
			</main>
		);
	}
	// Open the team you lead first (staff see every team).
	const mine = user.personId ? await myLedTeams(user) : [];
	const team = led.find((t) => t.id === sp.team) ?? mine[0] ?? led[0];
	const view: View = sp.view === "team" ? "team" : "schedule";
	const weeks = LEAD_WEEK_CHOICES.find((w) => String(w) === sp.weeks) ?? 4;
	// "Needed" mode shows + / − on every week (docs/07 § 151).
	const needs = sp.needs === "1";
	const link = (o: {
		team?: string;
		view?: View;
		weeks?: number;
		needs?: boolean;
	}) => {
		const q = new URLSearchParams({ team: o.team ?? team.id });
		const v = o.view ?? view;
		if (v !== "schedule") q.set("view", v);
		const w = o.weeks ?? weeks;
		if (w !== 4 && v !== "team") q.set("weeks", String(w));
		if ((o.needs ?? (o.team ? false : needs)) && v !== "team")
			q.set("needs", "1");
		return `/my/serving/team?${q}`;
	};
	const logos = await signedImageUrls(led.map((t) => t.iconImageKey));
	const logo = (t: (typeof led)[number]) =>
		t.iconImageKey ? (logos.get(t.iconImageKey) ?? null) : null;

	return (
		<main className="flex flex-col gap-5">
			{top}
			<Notices done={sp.done} msg={sp.msg} />
			{led.length > 1 ? (
				<details className="group relative">
					<summary className="hc-card flex cursor-pointer list-none items-center gap-3 p-3 [&::-webkit-details-marker]:hidden">
						<TeamBadge team={team} imageUrl={logo(team)} size={40} />
						<span className="flex-1 font-bold font-heading">{team.name}</span>
						<ChevronDown
							className="size-5 text-muted-foreground group-open:rotate-180"
							aria-hidden="true"
						/>
					</summary>
					<ul className="hc-card absolute inset-x-0 top-full z-20 mt-2 flex max-h-80 flex-col overflow-y-auto p-2 shadow-lg">
						{led.map((t) => (
							<li key={t.id}>
								<Link
									href={link({ team: t.id })}
									aria-current={t.id === team.id ? "page" : undefined}
									className="flex items-center gap-3 rounded-2xl p-2 hover:bg-black/5 aria-[current=page]:font-bold dark:hover:bg-white/10"
								>
									<TeamBadge team={t} imageUrl={logo(t)} size={36} />
									{t.name}
								</Link>
							</li>
						))}
					</ul>
				</details>
			) : (
				<div className="flex items-center gap-3">
					<TeamBadge team={team} imageUrl={logo(team)} size={40} />
					<h2 className="font-bold font-heading text-xl">{team.name}</h2>
				</div>
			)}
			<nav
				aria-label="Leader view"
				className="grid grid-cols-2 gap-1 rounded-full bg-black/5 p-1 dark:bg-white/10"
			>
				{(
					[
						["schedule", "Schedule"],
						["team", "Team"],
					] as const
				).map(([v, label]) => {
					const on = v === "team" ? view === "team" : view !== "team";
					return (
						<Link
							key={v}
							href={link({ view: v })}
							aria-current={on ? "page" : undefined}
							className={`flex h-11 items-center justify-center rounded-full font-semibold ${
								on
									? "bg-white text-foreground shadow-sm dark:bg-white/20"
									: "text-muted-foreground"
							}`}
						>
							{label}
						</Link>
					);
				})}
			</nav>
			{view === "team" ? (
				<TeamView
					m={await getLeadTeam(user, team.id, sp.q ?? "")}
					base={link({ view: "team" })}
					q={sp.q ?? ""}
					pick={sp.pos ?? "all"}
				/>
			) : (
				<ScheduleView
					m={await getLeadMatrix(user, team.id, weeks)}
					weeks={weeks}
					link={link}
					needs={needs}
				/>
			)}
			{mine.some((t) => t.id === team.id) || can(user, "team.manage") ? (
				// Settings live in the leader app (docs/07 § 149).
				<Link
					href={`/services/teams/${team.id}?tab=settings`}
					className="hc-card mt-2 flex items-center gap-3 p-4"
				>
					<Settings
						className="size-5 text-muted-foreground"
						aria-hidden="true"
					/>
					<span className="min-w-0 flex-1">
						<span className="block font-semibold">Team settings</span>
						<span className="block text-muted-foreground text-sm">
							Opens {team.name} in the leader app
						</span>
					</span>
					<ChevronRight
						className="size-5 text-muted-foreground"
						aria-hidden="true"
					/>
				</Link>
			) : null}
		</main>
	);
}

// ─── Schedule ──────────────────────────────────────────────────────────────

function ScheduleView({
	m,
	weeks,
	link,
	needs,
}: {
	m: LeadMatrix | null;
	weeks: number;
	link: (o: { view?: View; weeks?: number; needs?: boolean }) => string;
	needs: boolean;
}) {
	const here = link({});
	// Not sent yet, or sent and not answered (same rule as the leader app).
	const waiting = m
		? Object.values(m.cells)
				.flatMap((c) => c.people)
				.filter((x) => x.status !== "declined" && !x.notified).length
		: 0;
	const sendHref = `/my/serving/team/send?${new URLSearchParams({
		team: m?.team.id ?? "",
		...(weeks !== 4 ? { weeks: String(weeks) } : {}),
	})}`;
	const controls = (
		<div className="flex flex-wrap items-center gap-2">
			{LEAD_WEEK_CHOICES.map((w) => (
				<Link
					key={w}
					href={link({ weeks: w })}
					aria-current={w === weeks ? "page" : undefined}
					className={chip(w === weeks)}
				>
					{w} weeks
				</Link>
			))}
			<Link
				href={link({ needs: !needs })}
				aria-current={needs ? "true" : undefined}
				className={`${chip(needs)} ml-auto`}
			>
				<Users className="mr-1.5 size-4" aria-hidden="true" />
				{needs ? "Done" : "Needed"}
			</Link>
			<Link
				href={sendHref}
				className={
					waiting
						? "inline-flex h-11 items-center gap-1.5 rounded-full bg-hc-teal-dark px-5 font-semibold text-sm text-white"
						: chip(false)
				}
			>
				<Mail className="size-4" aria-hidden="true" />
				Send{waiting ? ` (${waiting})` : ""}
			</Link>
			{needs ? (
				<p className="w-full text-muted-foreground text-sm">
					Tap + or − to change how many people you need for each position that
					week.
				</p>
			) : null}
		</div>
	);
	if (!m?.positions.length) {
		return (
			<p className="hc-card p-4 text-sm">
				This team has no positions yet. Ask the church office to add some.
			</p>
		);
	}
	if (!m.plans.length) {
		return (
			<>
				{controls}
				<p className="hc-card p-4 text-sm">
					No services coming up for this team yet.
				</p>
			</>
		);
	}
	const fill = (planId: string) =>
		`/my/serving/team/${planId}?team=${m.team.id}`;
	return (
		<>
			{controls}
			<FullGrid m={m} fill={fill} needs={needs} here={here} />
			<ResponsesCard
				rows={responseRows(m, fill)}
				back={here}
				cardClass="hc-card"
			/>
		</>
	);
}

/** Sent spots in these weeks, for the Responses card (docs/07 § 156). */
function responseRows(
	m: LeadMatrix,
	fill: (planId: string) => string,
): ResponseRow[] {
	const now = new Date();
	const out: ResponseRow[] = [];
	for (const p of m.plans)
		for (const pos of m.positions)
			for (const x of m.cells[`${p.id}:${pos.id}`]?.people ?? []) {
				const look = spotLook(x);
				if (look === "notSent") continue;
				out.push({
					assignmentId: x.assignmentId,
					name: x.name,
					position: pos.name,
					when: p.short,
					look,
					canNudge: canNudge(x, now),
					replaceHref: look === "declined" ? fill(p.id) : undefined,
				});
			}
	return out;
}

function FullGrid({
	m,
	fill,
	needs,
	here,
}: {
	m: LeadMatrix;
	fill: (planId: string) => string;
	needs: boolean;
	here: string;
}) {
	return (
		<>
			<div className="hc-card overflow-x-auto p-0">
				<table className="w-full border-collapse text-sm">
					<thead>
						<tr>
							<th
								scope="col"
								className="sticky left-0 z-10 bg-inherit p-2 text-left font-semibold"
							>
								<span className="sr-only">Position</span>
							</th>
							{m.plans.map((p) => (
								<th
									key={p.id}
									scope="col"
									className="min-w-28 p-2 text-left align-bottom font-semibold"
								>
									<Link href={fill(p.id)} className="hover:underline">
										<span className="block">{p.short}</span>
										<span className="block truncate font-normal text-muted-foreground text-xs">
											{p.title}
										</span>
									</Link>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{m.positions.map((pos) => (
							<tr key={pos.id} className="border-border border-t">
								<th
									scope="row"
									className="sticky left-0 z-10 bg-white p-2 text-left font-medium dark:bg-black"
								>
									{pos.name}
								</th>
								{m.plans.map((p) => {
									const c = m.cells[`${p.id}:${pos.id}`];
									return (
										<td key={p.id} className="p-1 align-top">
											{needs ? (
												<div className="flex min-h-12 flex-col gap-1 rounded-xl bg-black/5 p-2 dark:bg-white/10">
													<NeedStepper
														planId={p.id}
														positionId={pos.id}
														position={pos.name}
														day={p.when}
														needed={c?.needed ?? 1}
														here={here}
														compact
													/>
													{c?.people.map((person) => (
														<SpotChip
															key={person.assignmentId}
															name={person.name}
															status={person.status}
															notified={person.notified}
														/>
													))}
													{c && c.open > 0 ? (
														<span className="font-semibold text-muted-foreground text-xs">
															{c.open} open
														</span>
													) : null}
												</div>
											) : c && c.open > 0 ? (
												// Tap "N open" → pick a name right here (docs/07 § 152).
												<div className="flex min-h-12 flex-col gap-1 rounded-xl border border-black/15 border-dashed p-1.5 dark:border-white/20">
													{c.people.map((person) => (
														<SpotChip
															key={person.assignmentId}
															name={person.name}
															status={person.status}
															notified={person.notified}
														/>
													))}
													<OpenPicker
														planId={p.id}
														positionId={pos.id}
														position={pos.name}
														day={p.when}
														open={c.open}
														choices={(m.roster[pos.id] ?? []).filter(
															(o) => !c.personIds.includes(o.id),
														)}
														away={m.away[p.id] ?? []}
														busy={m.busy[p.id] ?? []}
														here={here}
														more={fill(p.id)}
													/>
												</div>
											) : (
												<Link
													href={fill(p.id)}
													className={`flex min-h-12 flex-col gap-1 rounded-xl ${
														c?.people.length
															? "p-0.5 hover:opacity-90"
															: "bg-black/5 p-2 dark:bg-white/10"
													}`}
													aria-label={`${pos.name}, ${p.when}`}
												>
													{c?.people.map((person) => (
														<SpotChip
															key={person.assignmentId}
															name={person.name}
															status={person.status}
															notified={person.notified}
														/>
													))}
													{c && c.open > 0 ? (
														<span className="font-semibold text-muted-foreground text-xs">
															{c.open} open
														</span>
													) : null}
												</Link>
											)}
										</td>
									);
								})}
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<SpotLegend />
			<p className="text-muted-foreground text-xs">
				Tap “open” to pick someone; tap a full box to change who's serving.
			</p>
		</>
	);
}

// ─── Team ──────────────────────────────────────────────────────────────────

const initials = (name: string) =>
	name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]?.toUpperCase())
		.join("");

function Avatar({ name, youth }: { name: string; youth?: boolean }) {
	return (
		<span
			aria-hidden="true"
			className={`grid size-10 shrink-0 place-items-center rounded-full font-bold text-sm ${
				youth ? "bg-black/10 dark:bg-white/15" : "bg-hc-teal text-white"
			}`}
		>
			{youth ? "Y" : initials(name)}
		</span>
	);
}

/**
 * Team view, laid out like the leader app's team page (docs/07 § 157):
 * a menu on the left (All team members · Team leaders · Asking to join ·
 * each position) and that list on the right, with a name search to add
 * someone. On phones the menu is a row of chips above the list.
 */
function TeamView({
	m,
	base,
	q,
	pick,
}: {
	m: LeadTeamManage | null;
	/** This page's Team view address (no pos / q). */
	base: string;
	q: string;
	pick: string;
}) {
	if (!m) return null;
	const pos = m.byPosition.find((p) => p.id === pick) ?? null;
	const view: "all" | "leaders" | "requests" | "position" = pos
		? "position"
		: pick === "leaders" || pick === "requests"
			? pick
			: "all";
	const hrefFor = (k: string) => (k === "all" ? base : `${base}&pos=${k}`);
	const here = hrefFor(pos ? pos.id : view);
	const onTeam = new Set(m.roster.map((r) => r.personId));
	const asking = m.requests.length + m.youthRequests;
	const items: {
		key: string;
		label: string;
		count: number;
		alert?: boolean;
	}[] = [
		{ key: "all", label: "All team members", count: m.roster.length },
		{ key: "leaders", label: "Team leaders", count: m.leaders.length },
		{
			key: "requests",
			label: "Asking to join",
			count: asking,
			alert: asking > 0,
		},
	];
	const current = pos ? pos.id : view;
	const menuLink = (it: {
		key: string;
		label: string;
		count: number;
		alert?: boolean;
	}) => (
		<Link
			key={it.key}
			href={hrefFor(it.key)}
			aria-current={current === it.key ? "page" : undefined}
			className="flex min-h-11 shrink-0 items-center justify-between gap-3 rounded-full px-4 text-sm aria-[current=page]:bg-hc-teal/15 aria-[current=page]:font-semibold aria-[current=page]:text-hc-accent md:rounded-2xl"
		>
			<span className="truncate">{it.label}</span>
			<span
				className={
					it.alert
						? "grid min-w-6 place-items-center rounded-full bg-hc-coral px-1.5 font-bold text-white text-xs"
						: "text-muted-foreground tabular-nums"
				}
			>
				{it.count}
			</span>
		</Link>
	);
	const title =
		view === "position" && pos
			? pos.name
			: view === "leaders"
				? "Team leaders"
				: view === "requests"
					? "Asking to join"
					: "All team members";
	const blurb =
		view === "position"
			? "People who can be scheduled for this position. Type a name to add someone."
			: view === "leaders"
				? "Leaders can schedule this team from the members app. The church office adds leaders."
				: view === "requests"
					? "People who asked to serve on this team."
					: "Everyone on any position on this team. Type a name to add someone, or pick a position to see just those people.";

	return (
		<div className="flex flex-col gap-4 md:flex-row md:items-start">
			<nav
				aria-label="Team lists"
				className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 md:sticky md:top-4 md:mx-0 md:w-64 md:shrink-0 md:flex-col md:overflow-visible md:px-0"
			>
				{items.map(menuLink)}
				<p className="hidden px-4 pt-3 pb-1 font-semibold text-muted-foreground text-xs uppercase tracking-wide md:block">
					Positions
				</p>
				{m.byPosition.map((p) =>
					menuLink({ key: p.id, label: p.name, count: p.people.length }),
				)}
			</nav>

			<section className="hc-card flex min-w-0 flex-1 flex-col p-0">
				<div className="border-border border-b p-4">
					<h3 className="font-bold font-heading text-lg">{title}</h3>
					<p className="text-muted-foreground text-sm">{blurb}</p>
				</div>

				{view === "all" || view === "position" ? (
					<div className="flex flex-col gap-3 border-border border-b p-4">
						<form method="get" action="/my/serving/team" className="flex gap-2">
							<input type="hidden" name="team" value={m.team.id} />
							<input type="hidden" name="view" value="team" />
							{pos ? <input type="hidden" name="pos" value={pos.id} /> : null}
							<label htmlFor="lead-q" className="sr-only">
								Type a name
							</label>
							<Input
								id="lead-q"
								name="q"
								defaultValue={q}
								placeholder="Type a name"
								minLength={LEAD_SEARCH_MIN}
								maxLength={60}
								autoComplete="off"
							/>
							<Button type="submit" variant="outline">
								<Search className="size-4" aria-hidden="true" />
								Search
							</Button>
						</form>
						{!m.positions.length ? (
							<p className="text-muted-foreground text-sm">
								This team has no positions yet. Ask the church office to add
								some, then you can add people.
							</p>
						) : q.trim().length >= LEAD_SEARCH_MIN ? (
							m.found.length ? (
								<ul className="flex flex-col divide-y divide-border">
									{m.found.map((p) => (
										<li key={p.id} className="py-2">
											<form
												action={leadAddVolunteerFormAction}
												className="flex flex-wrap items-center gap-2"
											>
												<input type="hidden" name="personId" value={p.id} />
												<input type="hidden" name="back" value={here} />
												<Avatar name={p.name} />
												<span className="min-w-32 flex-1 font-semibold">
													{p.name}
													{onTeam.has(p.id) ? (
														<span className="block font-normal text-muted-foreground text-xs">
															Already on this team
														</span>
													) : null}
												</span>
												{pos ? (
													<input
														type="hidden"
														name="positionId"
														value={pos.id}
													/>
												) : (
													<>
														<label htmlFor={`pos-${p.id}`} className="sr-only">
															Position
														</label>
														<select
															id={`pos-${p.id}`}
															name="positionId"
															className="h-11 min-w-0 rounded-full border border-input bg-transparent px-3 text-base"
														>
															{m.positions.map((x) => (
																<option key={x.id} value={x.id}>
																	{x.name}
																</option>
															))}
														</select>
													</>
												)}
												<Button type="submit">
													{pos ? `Add to ${pos.name}` : "Add"}
												</Button>
											</form>
										</li>
									))}
								</ul>
							) : (
								<p className="text-muted-foreground text-sm">
									No adults found named “{q.trim()}”.
								</p>
							)
						) : null}
					</div>
				) : null}

				<ul className="flex flex-col divide-y divide-border px-4">
					{view === "all" ? (
						m.roster.length ? (
							m.roster.map((r) => (
								<li
									key={r.personId}
									className="flex min-h-16 items-center gap-3 py-2"
								>
									<Avatar name={r.name} youth={r.youth} />
									<span className="min-w-0 flex-1">
										<span className="block truncate font-semibold">
											{r.name}
										</span>
										<span className="block truncate text-hc-accent text-sm">
											{r.positions.map((x) => x.name).join(" | ")}
										</span>
									</span>
								</li>
							))
						) : (
							<Empty>No one on this team yet. Type a name above.</Empty>
						)
					) : view === "leaders" ? (
						m.leaders.length ? (
							m.leaders.map((l) => (
								<li
									key={l.personId}
									className="flex min-h-16 items-center gap-3 py-2"
								>
									<Avatar name={l.name} />
									<span className="min-w-0 flex-1 font-semibold">{l.name}</span>
								</li>
							))
						) : (
							<Empty>No leaders yet.</Empty>
						)
					) : view === "requests" ? (
						<>
							{m.requests.map((r) => (
								<li key={r.id} className="flex flex-col gap-2 py-3">
									<div className="flex items-center gap-3">
										<Avatar name={r.personName} />
										<div className="min-w-0 flex-1">
											<p className="font-semibold">{r.personName}</p>
											<p className="text-muted-foreground text-sm">
												{r.positionName} · asked{" "}
												{r.createdAt.toLocaleDateString("en-US", {
													month: "short",
													day: "numeric",
												})}
											</p>
										</div>
										<div className="flex gap-2">
											{(["1", "0"] as const).map((a) => (
												<form key={a} action={decideServeRequestFormAction}>
													<input type="hidden" name="id" value={r.id} />
													<input type="hidden" name="approve" value={a} />
													<input type="hidden" name="back" value={here} />
													<Button
														type="submit"
														variant={a === "1" ? "default" : "outline"}
													>
														{a === "1" ? "Accept" : "Decline"}
													</Button>
												</form>
											))}
										</div>
									</div>
									{r.note ? <p className="text-sm">“{r.note}”</p> : null}
								</li>
							))}
							{m.youthRequests ? (
								<li className="py-3 text-muted-foreground text-sm">
									{m.youthRequests} more from{" "}
									{m.youthRequests === 1 ? "a young person" : "young people"} —
									the church office will look at{" "}
									{m.youthRequests === 1 ? "it" : "them"}.
								</li>
							) : null}
							{asking === 0 ? (
								<Empty>Nobody is waiting right now.</Empty>
							) : null}
						</>
					) : pos?.people.length ? (
						pos.people.map((r) => (
							<li
								key={r.personId}
								className="flex min-h-16 items-center gap-3 py-2"
							>
								<Avatar name={r.name} youth={r.youth} />
								<span className="min-w-0 flex-1 font-semibold">{r.name}</span>
								{r.youth ? null : (
									<form action={leadRemoveVolunteerFormAction}>
										<input type="hidden" name="positionId" value={pos.id} />
										<input type="hidden" name="personId" value={r.personId} />
										<input type="hidden" name="back" value={here} />
										<ConfirmSubmit
											message={`Take ${r.name} off ${pos.name}? Weeks they're already scheduled stay as they are.`}
											variant="ghost"
											className="size-11 p-0"
										>
											<X className="size-4" aria-hidden="true" />
											<span className="sr-only">
												Take {r.name} off {pos.name}
											</span>
										</ConfirmSubmit>
									</form>
								)}
							</li>
						))
					) : (
						<Empty>No one yet. Type a name above to add someone.</Empty>
					)}
				</ul>
			</section>
		</div>
	);
}

function Empty({ children }: { children: React.ReactNode }) {
	return <li className="py-6 text-muted-foreground text-sm">{children}</li>;
}

/** − 2 + : how many people a position needs that week (docs/07 § 151). */
/**
 * The grid's "1 open" bubble: tap it, then tap a name from that position's
 * roster to schedule them (they get a message). Days away and other spots
 * that day are shown beside the name (docs/07 § 152).
 */
function OpenPicker({
	planId,
	positionId,
	position,
	day,
	open,
	choices,
	away,
	busy,
	here,
	more,
}: {
	planId: string;
	positionId: string;
	position: string;
	day: string;
	open: number;
	choices: { id: string; name: string }[];
	away: string[];
	busy: string[];
	here: string;
	more: string;
}) {
	return (
		<details className="group">
			<summary
				className="inline-flex h-9 cursor-pointer list-none items-center gap-1 rounded-full border border-hc-deep/30 border-dashed bg-hc-sand px-3 font-semibold text-hc-deep text-xs dark:border-white/30 dark:bg-white/10 dark:text-white [&::-webkit-details-marker]:hidden"
				aria-label={`${open} open for ${position} on ${day}. Pick someone.`}
			>
				{open} open
				<ChevronDown
					className="size-3.5 group-open:rotate-180"
					aria-hidden="true"
				/>
			</summary>
			<div className="mt-2 flex min-w-44 flex-col gap-1">
				{choices.length ? (
					choices.map((o) => {
						const note = away.includes(o.id)
							? "Away that day"
							: busy.includes(o.id)
								? "Already serving"
								: null;
						return (
							<form key={o.id} action={leadAssignFormAction}>
								<input type="hidden" name="planId" value={planId} />
								<input type="hidden" name="teamPositionId" value={positionId} />
								<input type="hidden" name="personId" value={o.id} />
								<input type="hidden" name="back" value={here} />
								<button
									type="submit"
									className="flex min-h-11 w-full flex-col items-start justify-center rounded-xl bg-white px-3 py-1.5 text-left font-medium hover:bg-hc-teal/10 dark:bg-black dark:hover:bg-white/10"
								>
									<span className="truncate">{o.name}</span>
									{note ? (
										<span className="text-amber-700 text-xs dark:text-amber-300">
											{note}
										</span>
									) : null}
								</button>
							</form>
						);
					})
				) : (
					<p className="px-1 text-muted-foreground text-xs">
						No one else on this position. Add people in the Team tab.
					</p>
				)}
				<Link
					href={more}
					className="px-1 py-1 text-muted-foreground text-xs underline-offset-2 hover:underline"
				>
					More options
				</Link>
			</div>
		</details>
	);
}
