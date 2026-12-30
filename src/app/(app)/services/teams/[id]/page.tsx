// One serve team (docs/07 § 47, layout § 66). Members tab: a left menu
// (All team members, Team leaders, then each position with its count and
// Add position) and, on the right, a people table for what's picked.
// Settings tab: scheduling defaults, "can't serve" rules, name/archive.

import {
	CalendarRange,
	Inbox,
	MoreHorizontal,
	Plus,
	Search,
	Settings,
	X,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { bigTab, bigTabsRow } from "@/components/big-tabs";
import { Menu } from "@/components/menu";
import { menuButton, menuItem } from "@/components/menu-item";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VisibilityChoice } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrl, signedImageUrls } from "@/lib/storage/image-url";
import { isStorageConfigured } from "@/lib/storage/s3";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { InviteSection } from "@/modules/invites/components/invite-section";
import { PersonAvatar } from "@/modules/people/components/person-avatar";
import {
	addPositionFormAction,
	addVolunteerFormAction,
	removeVolunteerFormAction,
	renamePositionFormAction,
	renameTeamFormAction,
	saveTeamSettingsFormAction,
	setPositionActiveFormAction,
	setServingFrequencyFormAction,
	setTeamActiveFormAction,
	setTeamEditsPlansFormAction,
} from "@/modules/scheduling/actions";
import { TeamBadge } from "@/modules/scheduling/components/team-badge";
import { TeamIconChoice } from "@/modules/scheduling/components/team-icon-choice";
import { TeamLogoPicker } from "@/modules/scheduling/components/team-logo-picker";
import { FREQUENCY_CHOICES, frequencyLabel } from "@/modules/scheduling/fill";
import { saveTeamLookFormAction } from "@/modules/scheduling/look-actions";
import {
	getTeam,
	searchPeopleForTeam,
	type TeamDetail,
	type TeamPerson,
} from "@/modules/scheduling/queries";
import { DECLINE_MODES, declineModeLabel } from "@/modules/scheduling/rules";
import {
	addTeamLeaderFormAction,
	removeTeamLeaderFormAction,
	saveTeamOptionsFormAction,
} from "@/modules/scheduling/team-actions";
import {
	parseTeamView,
	personInitials,
	sortPeople,
	type TeamSort,
	type TeamView,
} from "@/modules/scheduling/team-format";
import { TEAM_COLORS, TEAM_ICONS } from "@/modules/scheduling/team-look";
import {
	GAP_DAY_CHOICES,
	gapDaysLabel,
	REPLY_TO_CHOICES,
	VIEWER_CHOICES,
} from "@/modules/scheduling/team-rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Serve team" };

const selectCls =
	"h-11 min-w-0 flex-1 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

type Ctx = {
	team: TeamDetail;
	base: string;
	here: string;
	sort: TeamSort;
	/** Staff: create/archive teams, add/remove leaders. */
	canManage: boolean;
	/** Staff, or a leader of this team: positions, settings (docs/07 § 95). */
	canEdit: boolean;
	canRoster: boolean;
	photos: Map<string, string>;
	/** Each person's active positions on this team. */
	positionsOf: Map<string, { id: string; name: string }[]>;
	maxOf: Map<string, number | null>;
	/** What was typed in the "Add someone" box, and who it found. */
	q: string;
	found: { id: string; name: string }[];
};

/** Type-a-name box (pastor, Dec 30 2026: like adding people to a group). */
function FindBox({
	here,
	q,
	label,
}: {
	here: string;
	q: string;
	label: string;
}) {
	const [path, qs = ""] = here.split("?");
	const keep = new URLSearchParams(qs);
	keep.delete("q");
	return (
		<form action={path} className="flex gap-2 border-border border-b px-4 py-3">
			{[...keep.entries()].map(([k, v]) => (
				<input key={k} type="hidden" name={k} value={v} />
			))}
			<Input
				name="q"
				defaultValue={q}
				placeholder="Type a name"
				aria-label={label}
				autoComplete="off"
				autoFocus={q.length > 0}
			/>
			<Button type="submit" variant="outline">
				<Search className="size-4" aria-hidden /> Search
			</Button>
		</form>
	);
}

/** Search results, each with its own Add button(s). */
function FoundList({
	q,
	found,
	children,
}: {
	q: string;
	found: { id: string; name: string }[];
	children: (p: { id: string; name: string }) => React.ReactNode;
}) {
	if (q.trim().length < 2) return null;
	if (!found.length)
		return (
			<p className="border-border border-b px-4 py-3 text-muted-foreground text-sm">
				No one found for "{q}". Check the spelling, or add them on the People
				page first.
			</p>
		);
	return (
		<ul className="flex flex-col divide-y divide-border border-border border-b bg-hc-teal/5">
			{found.map((p) => (
				<li
					key={p.id}
					className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
				>
					<span className="font-medium">{p.name}</span>
					{children(p)}
				</li>
			))}
		</ul>
	);
}

export default async function TeamPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{
		msg?: string;
		done?: string;
		tab?: string;
		view?: string;
		sort?: string;
		q?: string;
	}>;
}) {
	const [{ id }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const canManage = can(user, "team.manage");
	// Team leaders run their own team here (docs/07 § 95).
	const leadsThis = (user.ledTeamIds ?? []).includes(id);
	const canEdit = canManage || leadsThis;
	const canRoster = can(user, "serviceplan.assign") || leadsThis;
	if (!canEdit && !canRoster) notFound();
	const team = await getTeam(user, id);
	if (!team) notFound();

	const settings = sp.tab === "settings";
	const inviteTab = sp.tab === "invite";
	const active = team.positions.filter((p) => p.isActive);
	const archived = team.positions.filter((p) => !p.isActive);
	// Old links used ?tab=leaders.
	const view = parseTeamView(
		sp.tab === "leaders" ? "leaders" : sp.view,
		active.map((p) => p.id),
	);
	const sort: TeamSort = sp.sort === "last" ? "last" : "first";
	const base = `/services/teams/${team.id}`;
	const viewQs =
		view.kind === "all" ? "" : view.kind === "leaders" ? "leaders" : view.id;
	const here = settings
		? `${base}?tab=settings`
		: inviteTab
			? `${base}?tab=invite`
			: viewQs || sort === "last"
				? `${base}?${[viewQs && `view=${viewQs}`, sort === "last" && "sort=last"].filter(Boolean).join("&")}`
				: base;

	const shown = [
		...team.members,
		...team.leaders,
		...active.flatMap((p) => p.volunteers),
	];
	const photos = can(user, "people.read")
		? await signedImageUrls(shown.map((p) => p.photoKey))
		: new Map<string, string>();
	// "Add someone" search (docs/07 § 147). Leaders must be adults.
	const q = (sp.q ?? "").slice(0, 80);
	const found =
		!settings && !inviteTab && q.trim().length >= 2 && (canRoster || canManage)
			? await searchPeopleForTeam(user, q, {
					adultsOnly: view.kind === "leaders",
				})
			: [];
	const ctx: Ctx = {
		q,
		found,
		team,
		base,
		here,
		sort,
		canManage,
		canEdit,
		canRoster,
		photos,
		positionsOf: new Map(team.members.map((m) => [m.id, m.positions])),
		maxOf: new Map(team.members.map((m) => [m.id, m.maxPerMonth])),
	};

	return (
		<main className="flex w-full flex-col gap-4">
			<PageHeader
				back={{ href: "/services/teams", label: "Serve teams" }}
				title={team.name}
				meta={
					<>
						{!team.isActive ? (
							<span className="rounded-full bg-muted px-2.5 py-0.5 text-xs">
								Archived
							</span>
						) : null}
						{team.serviceTypes.length ? (
							<ul className="flex flex-wrap gap-1.5" aria-label="Service types">
								{team.serviceTypes.map((t) => (
									<li key={t.id}>
										<Link
											href={`/services/types/${t.id}`}
											className="rounded-full border border-border px-3 py-1 text-xs hover:bg-muted"
										>
											{t.name}
										</Link>
									</li>
								))}
							</ul>
						) : null}
					</>
				}
				actions={
					<Menu
						label={
							<>
								Actions <MoreHorizontal className="size-4" aria-hidden />
							</>
						}
						summaryClassName={menuButton}
					>
						<Link href="/services/schedule" className={menuItem}>
							<CalendarRange className="size-4" aria-hidden /> Schedule matrix
						</Link>
						<Link
							href={
								can(user, "serviceplan.assign")
									? "/services/teams/requests"
									: `/my/serving/team?team=${team.id}&view=team`
							}
							className={menuItem}
						>
							<Inbox className="size-4" aria-hidden /> Requests to join
						</Link>
						<Link href={`${base}?tab=settings`} className={menuItem}>
							<Settings className="size-4" aria-hidden /> Team settings
						</Link>
					</Menu>
				}
			/>

			<nav aria-label="Team sections" className={bigTabsRow}>
				{[
					{ href: base, label: "Members", on: !settings && !inviteTab },
					{ href: `${base}?tab=invite`, label: "Invite", on: inviteTab },
					{ href: `${base}?tab=settings`, label: "Settings", on: settings },
				].map((t) => (
					<Link
						key={t.label}
						href={t.href}
						aria-current={t.on ? "page" : undefined}
						className={bigTab(t.on)}
					>
						{t.label}
					</Link>
				))}
			</nav>

			{sp.msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{sp.msg}
				</p>
			) : null}
			{sp.done ? (
				<p
					role="status"
					className="rounded-xl bg-primary/10 p-3 text-primary text-sm"
				>
					{sp.done}
				</p>
			) : null}

			{inviteTab ? (
				<InviteSection
					kind="team"
					id={team.id}
					title={team.name}
					note={`It opens ${team.name} in the members app with an Ask to join button; the request goes to the team's leaders. People sign in or make an account first.`}
					blocked={
						!team.isActive
							? "This team is archived, so it can't be shared."
							: !team.showInApp
								? "This team is Private (hidden from the members app), so it can't be shared. Change it under Settings → Show this team in the members app."
								: !team.acceptsRequests
									? "This team doesn't take join requests (Settings → Let people ask to join), so the link would only say “Talk to a leader”. Turn requests on to share it."
									: null
					}
				/>
			) : settings ? (
				<SettingsTab
					team={team}
					canManage={canManage}
					canEdit={canEdit}
					here={here}
					logoUrl={await signedImageUrl(team.iconImageKey)}
				/>
			) : (
				<div className="grid gap-4 md:grid-cols-[15rem_minmax(0,1fr)]">
					<SideNav ctx={ctx} view={view} archived={archived} />
					<section className="min-w-0 rounded-3xl border border-border bg-card">
						{view.kind === "leaders" ? (
							<LeadersPane ctx={ctx} />
						) : view.kind === "position" ? (
							<PositionPane ctx={ctx} positionId={view.id} />
						) : (
							<AllPane ctx={ctx} />
						)}
					</section>
				</div>
			)}
		</main>
	);
}

// ─── Left menu ─────────────────────────────────────────────────────────────

function SideNav({
	ctx,
	view,
	archived,
}: {
	ctx: Ctx;
	view: TeamView;
	archived: TeamDetail["positions"];
}) {
	const { team, base, canEdit } = ctx;
	const active = team.positions.filter((p) => p.isActive);
	const item = (on: boolean) =>
		`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm ${
			on ? "bg-primary/10 font-semibold text-hc-accent" : "hover:bg-muted"
		}`;
	return (
		<nav aria-label="Team members" className="flex flex-col gap-1">
			<Link
				href={base}
				aria-current={view.kind === "all" ? "page" : undefined}
				className={item(view.kind === "all")}
			>
				All team members
				<span className="text-muted-foreground tabular-nums">
					{team.members.length}
				</span>
			</Link>
			<Link
				href={`${base}?view=leaders`}
				aria-current={view.kind === "leaders" ? "page" : undefined}
				className={item(view.kind === "leaders")}
			>
				Team leaders
				<span className="text-muted-foreground tabular-nums">
					{team.leaders.length}
				</span>
			</Link>
			<h2 className="mt-3 px-3 pb-1 font-semibold text-muted-foreground text-xs uppercase tracking-widest">
				Positions
			</h2>
			{active.length === 0 ? (
				<p className="px-3 text-muted-foreground text-sm">No positions yet.</p>
			) : (
				active.map((p) => {
					const on = view.kind === "position" && view.id === p.id;
					return (
						<Link
							key={p.id}
							href={`${base}?view=${p.id}`}
							aria-current={on ? "page" : undefined}
							className={item(on)}
						>
							<span className="min-w-0 truncate">{p.name}</span>
							<span className="text-muted-foreground tabular-nums">
								{p.volunteers.length}
							</span>
						</Link>
					);
				})
			)}
			{canEdit && team.isActive ? (
				<details className="mt-1">
					<summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 font-medium text-sm hover:bg-muted [&::-webkit-details-marker]:hidden">
						<Plus className="size-4" aria-hidden /> Add position
					</summary>
					<form
						action={addPositionFormAction}
						className="mt-2 flex flex-col gap-2"
					>
						<input type="hidden" name="teamId" value={team.id} />
						<input type="hidden" name="back" value={base} />
						<Input
							name="name"
							required
							maxLength={80}
							placeholder="e.g. Vocals, Greeter, Camera"
							aria-label="Position name"
						/>
						<Button type="submit" size="sm">
							Add position
						</Button>
					</form>
				</details>
			) : null}
			{canEdit && archived.length ? (
				<details className="mt-2 text-sm">
					<summary className="cursor-pointer px-3 text-muted-foreground">
						Archived positions ({archived.length})
					</summary>
					<ul className="mt-1 flex flex-col">
						{archived.map((p) => (
							<li key={p.id} className="flex items-center gap-2 px-3 py-1.5">
								<span className="flex-1 text-muted-foreground">{p.name}</span>
								<form action={setPositionActiveFormAction}>
									<input type="hidden" name="id" value={p.id} />
									<input type="hidden" name="active" value="1" />
									<input type="hidden" name="back" value={base} />
									<Button type="submit" size="sm" variant="outline">
										Restore
									</Button>
								</form>
							</li>
						))}
					</ul>
				</details>
			) : null}
		</nav>
	);
}

// ─── Right side ────────────────────────────────────────────────────────────

function PaneHead({
	title,
	text,
	gear,
}: {
	title: string;
	text: string;
	gear?: React.ReactNode;
}) {
	return (
		<div className="flex items-start gap-3 border-border border-b px-4 py-3">
			<div className="min-w-0 flex-1">
				<h2 className="font-bold font-heading text-lg">{title}</h2>
				<p className="text-muted-foreground text-sm">{text}</p>
			</div>
			{gear}
		</div>
	);
}

function AllPane({ ctx }: { ctx: Ctx }) {
	return (
		<>
			<PaneHead
				title="All team members"
				text="People added to any position within this team. Type a name to add someone, or pick a position on the left."
			/>
			{ctx.canRoster && ctx.team.positions.some((p) => p.isActive) ? (
				<>
					<FindBox
						here={ctx.here}
						q={ctx.q}
						label="Find someone to add to this team"
					/>
					<FoundList q={ctx.q} found={ctx.found}>
						{(x) => (
							<form action={addVolunteerFormAction} className="flex gap-2">
								<input type="hidden" name="personId" value={x.id} />
								<input type="hidden" name="back" value={ctx.here} />
								<select
									name="positionId"
									required
									defaultValue=""
									aria-label={`Position for ${x.name}`}
									className={`${selectCls} max-w-48`}
								>
									<option value="" disabled>
										Position…
									</option>
									{ctx.team.positions
										.filter((p) => p.isActive)
										.map((p) => (
											<option key={p.id} value={p.id}>
												{p.name}
											</option>
										))}
								</select>
								<Button type="submit" size="sm">
									Add
								</Button>
							</form>
						)}
					</FoundList>
				</>
			) : null}
			<PeopleTable
				ctx={ctx}
				rows={ctx.team.members}
				viewQs=""
				empty="No one on this team yet. Pick a position on the left to add people."
			/>
		</>
	);
}

function LeadersPane({ ctx }: { ctx: Ctx }) {
	const { team, canManage, here } = ctx;
	return (
		<>
			<PaneHead
				title="Team leaders"
				text="Leaders schedule this team from the members app (Serving → My team), using people on its positions. Leaders must be adults and never see anyone 18 or under."
			/>
			{canManage ? (
				<>
					<FindBox
						here={here}
						q={ctx.q}
						label="Find someone to make a leader"
					/>
					<FoundList
						q={ctx.q}
						found={ctx.found.filter(
							(p) => !team.leaders.some((l) => l.id === p.id),
						)}
					>
						{(p) => (
							<form action={addTeamLeaderFormAction}>
								<input type="hidden" name="teamId" value={team.id} />
								<input type="hidden" name="personId" value={p.id} />
								<input type="hidden" name="back" value={here} />
								<Button type="submit" size="sm">
									Make leader
								</Button>
							</form>
						)}
					</FoundList>
				</>
			) : null}
			<PeopleTable
				ctx={ctx}
				rows={team.leaders}
				viewQs="leaders"
				empty="No leaders yet."
				remove={
					canManage
						? (p) => (
								<form action={removeTeamLeaderFormAction}>
									<input type="hidden" name="teamId" value={team.id} />
									<input type="hidden" name="personId" value={p.id} />
									<input type="hidden" name="back" value={here} />
									<ConfirmSubmit
										message={`Remove ${p.name} as a leader of ${team.name}?`}
										className="h-7 px-2"
									>
										<X className="size-4" aria-hidden />
										<span className="sr-only">Remove {p.name}</span>
									</ConfirmSubmit>
								</form>
							)
						: undefined
				}
			/>
		</>
	);
}

function PositionPane({ ctx, positionId }: { ctx: Ctx; positionId: string }) {
	const { team, canEdit, canRoster, here, base } = ctx;
	const p = team.positions.find((x) => x.id === positionId);
	if (!p) return null;
	const onIt = new Set(p.volunteers.map((v) => v.id));
	return (
		<>
			<PaneHead
				title={p.name}
				text={`People who can serve as ${p.name}. They're listed first when you schedule this position.`}
				gear={
					canEdit ? (
						<Menu
							label={
								<>
									<Settings className="size-4" aria-hidden />
									<span className="sr-only">{p.name} options</span>
								</>
							}
							summaryClassName={menuButton}
						>
							<form
								action={renamePositionFormAction}
								className="flex w-64 flex-col gap-2 p-2"
							>
								<input type="hidden" name="id" value={p.id} />
								<input type="hidden" name="back" value={here} />
								<label
									htmlFor={`rename-${p.id}`}
									className="font-semibold text-sm"
								>
									Rename position
								</label>
								<Input
									id={`rename-${p.id}`}
									name="name"
									defaultValue={p.name}
									required
									maxLength={80}
								/>
								<Button type="submit" size="sm" variant="outline">
									Save name
								</Button>
							</form>
							<form
								action={setPositionActiveFormAction}
								className="border-border border-t p-2"
							>
								<input type="hidden" name="id" value={p.id} />
								<input type="hidden" name="active" value="0" />
								<input type="hidden" name="back" value={base} />
								<ConfirmSubmit
									message={`Archive ${p.name}? It stops showing when you schedule. People already scheduled keep their spot.`}
									className="w-full justify-start"
								>
									Archive position
								</ConfirmSubmit>
							</form>
						</Menu>
					) : null
				}
			/>
			{canRoster ? (
				<>
					<FindBox
						here={here}
						q={ctx.q}
						label={`Find someone to add to ${p.name}`}
					/>
					<FoundList q={ctx.q} found={ctx.found.filter((x) => !onIt.has(x.id))}>
						{(x) => (
							<form action={addVolunteerFormAction}>
								<input type="hidden" name="positionId" value={p.id} />
								<input type="hidden" name="personId" value={x.id} />
								<input type="hidden" name="back" value={here} />
								<Button type="submit" size="sm">
									Add to {p.name}
								</Button>
							</form>
						)}
					</FoundList>
				</>
			) : null}
			<PeopleTable
				ctx={ctx}
				rows={p.volunteers}
				viewQs={p.id}
				empty={`No one can serve as ${p.name} yet.`}
				remove={
					canRoster
						? (v) => (
								<form action={removeVolunteerFormAction}>
									<input type="hidden" name="positionId" value={p.id} />
									<input type="hidden" name="personId" value={v.id} />
									<input type="hidden" name="back" value={here} />
									<Button
										type="submit"
										variant="ghost"
										size="sm"
										className="h-7 px-2"
										aria-label={`Take ${v.name} off ${p.name}`}
									>
										<X className="size-4" aria-hidden />
									</Button>
								</form>
							)
						: undefined
				}
			/>
		</>
	);
}

/** Picture, first, last, positions, preferences — Planning Center style. */
function PeopleTable({
	ctx,
	rows,
	viewQs,
	empty,
	remove,
}: {
	ctx: Ctx;
	rows: TeamPerson[];
	viewQs: string;
	empty: string;
	remove?: (p: TeamPerson) => React.ReactNode;
}) {
	const { base, sort, photos, positionsOf, maxOf, canRoster, here } = ctx;
	if (rows.length === 0) {
		return (
			<p className="px-4 py-8 text-center text-muted-foreground text-sm">
				{empty}
			</p>
		);
	}
	const sorted = sortPeople(rows, sort);
	const sortHref = (s: TeamSort) => {
		const q = [viewQs && `view=${viewQs}`, s === "last" && "sort=last"]
			.filter(Boolean)
			.join("&");
		return q ? `${base}?${q}` : base;
	};
	const sortHead = (s: TeamSort, label: string) => (
		<Link
			href={sortHref(s)}
			aria-current={sort === s ? "true" : undefined}
			className={`inline-flex items-center gap-1 hover:text-foreground ${sort === s ? "text-foreground" : ""}`}
		>
			{label}
			{sort === s ? <span aria-hidden>▲</span> : null}
		</Link>
	);
	return (
		<table className="w-full text-sm">
			<thead>
				<tr className="border-border border-b text-left text-muted-foreground text-xs uppercase tracking-widest">
					<th className="w-12 py-2 pl-4" aria-label="Picture" />
					<th className="py-2 pl-2 font-semibold">
						{sortHead("first", "First name")}
					</th>
					<th className="hidden py-2 font-semibold sm:table-cell">
						{sortHead("last", "Last name")}
					</th>
					<th className="hidden py-2 font-semibold sm:table-cell">Positions</th>
					<th className="hidden py-2 font-semibold sm:table-cell">
						Preferences
					</th>
					{remove ? <th className="w-12 pr-4" aria-label="Remove" /> : null}
				</tr>
			</thead>
			<tbody>
				{sorted.map((p) => {
					const positions = positionsOf.get(p.id) ?? [];
					const max = maxOf.get(p.id) ?? null;
					const posLinks = positions.length ? (
						<span className="flex flex-wrap items-center gap-x-1.5">
							{positions.map((x, i) => (
								<span key={x.id} className="flex items-center gap-1.5">
									{i > 0 ? (
										<span aria-hidden className="text-muted-foreground">
											|
										</span>
									) : null}
									<Link
										href={`${base}?view=${x.id}`}
										className="text-hc-accent hover:underline"
									>
										{x.name}
									</Link>
								</span>
							))}
						</span>
					) : (
						<span className="text-muted-foreground">—</span>
					);
					const pref = canRoster ? (
						<Menu
							align="left"
							label={
								<>
									{frequencyLabel(max)}
									<span aria-hidden className="text-muted-foreground">
										▾
									</span>
								</>
							}
							summaryClassName="rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-muted"
						>
							<p className="px-3 pt-1 pb-1.5 text-muted-foreground text-xs">
								How often {p.firstName} serves
							</p>
							{FREQUENCY_CHOICES.map((n) => (
								<form key={n ?? "none"} action={setServingFrequencyFormAction}>
									<input type="hidden" name="personId" value={p.id} />
									<input type="hidden" name="maxPerMonth" value={n ?? ""} />
									<input type="hidden" name="back" value={here} />
									<button
										type="submit"
										className={`${menuItem} ${n === max ? "font-semibold text-hc-accent" : ""}`}
									>
										{frequencyLabel(n)}
									</button>
								</form>
							))}
						</Menu>
					) : (
						frequencyLabel(max)
					);
					return (
						<tr key={p.id} className="border-border border-b last:border-0">
							<td className="py-2 pl-4">
								<PersonAvatar
									url={p.photoKey ? (photos.get(p.photoKey) ?? null) : null}
									initials={personInitials(p.firstName, p.lastName)}
								/>
							</td>
							<td className="py-2 pl-2">
								<span className="font-medium">{p.firstName}</span>
								<span className="font-medium sm:hidden"> {p.lastName}</span>
								<span className="mt-0.5 flex flex-col gap-0.5 text-xs sm:hidden">
									{posLinks}
									<span className="text-muted-foreground">
										{frequencyLabel(max)}
									</span>
								</span>
							</td>
							<td className="hidden py-2 font-medium sm:table-cell">
								{p.lastName}
							</td>
							<td className="hidden py-2 sm:table-cell">{posLinks}</td>
							<td className="hidden py-2 sm:table-cell">{pref}</td>
							{remove ? (
								<td className="py-2 pr-4 text-right">{remove(p)}</td>
							) : null}
						</tr>
					);
				})}
			</tbody>
		</table>
	);
}

// ─── Settings tab ──────────────────────────────────────────────────────────

function SettingsTab({
	team,
	canManage,
	canEdit,
	here,
	logoUrl,
}: {
	team: TeamDetail;
	canManage: boolean;
	canEdit: boolean;
	here: string;
	logoUrl: string | null;
}) {
	if (!canEdit) {
		return (
			<p className="text-muted-foreground text-sm">
				When someone can't serve: {declineModeLabel(team.declineMode)}.
				{team.signupsOn ? " Sign-up sheets are on." : ""}
				{!team.showInApp
					? " Hidden from the members app."
					: team.acceptsRequests
						? " People can ask to join."
						: ""}
			</p>
		);
	}
	return (
		<div className="flex w-full flex-col gap-4">
			{team.isActive ? <LookCard team={team} logoUrl={logoUrl} /> : null}
			{team.isActive ? <OptionsCard team={team} here={here} /> : null}
			{team.isActive ? <DeclineCard team={team} here={here} /> : null}
			{canManage && team.isActive ? (
				<EditsPlansCard team={team} here={here} />
			) : null}
			{canManage ? (
				<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
					<h2 className="font-semibold text-sm">Name and archive</h2>
					<form action={renameTeamFormAction} className="flex gap-2">
						<input type="hidden" name="id" value={team.id} />
						<input type="hidden" name="back" value={here} />
						<Input
							name="name"
							defaultValue={team.name}
							required
							maxLength={80}
							aria-label="Team name"
						/>
						<Button type="submit" variant="outline">
							Rename
						</Button>
					</form>
					{team.isActive ? (
						<form action={setTeamActiveFormAction}>
							<input type="hidden" name="id" value={team.id} />
							<input type="hidden" name="active" value="0" />
							<ConfirmSubmit
								message={`Archive ${team.name}? Its positions stop showing when you schedule. You can restore it later.`}
								variant="outline"
							>
								Archive team
							</ConfirmSubmit>
						</form>
					) : (
						<form action={setTeamActiveFormAction}>
							<input type="hidden" name="id" value={team.id} />
							<input type="hidden" name="active" value="1" />
							<input type="hidden" name="back" value={here} />
							<Button type="submit" variant="outline" size="sm">
								Restore team
							</Button>
						</form>
					)}
				</section>
			) : null}
		</div>
	);
}

/** Staff only: may this team's leaders edit the order of service? (§ 95) */
function EditsPlansCard({ team, here }: { team: TeamDetail; here: string }) {
	return (
		<form
			action={setTeamEditsPlansFormAction}
			className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4"
		>
			<input type="hidden" name="id" value={team.id} />
			<input type="hidden" name="back" value={here} />
			<h2 className="font-semibold">Order of service</h2>
			<label className="flex items-start gap-3">
				<input
					type="checkbox"
					name="on"
					defaultChecked={team.editsPlans}
					className="mt-1 size-5"
				/>
				<span>
					<span className="block font-medium text-sm">
						Team leaders can edit the order of service
					</span>
					<span className="block text-muted-foreground text-xs">
						Turn on for teams like Worship, so their leaders can add songs and
						change items on every plan. Only staff can change this.
					</span>
				</span>
			</label>
			<Button type="submit" variant="outline" className="w-fit">
				Save
			</Button>
		</form>
	);
}

/** How the team looks on the members app Serving page (docs/07 § 88). */
function LookCard({
	team,
	logoUrl,
}: {
	team: TeamDetail;
	logoUrl: string | null;
}) {
	return (
		<section className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-4">
			<div className="flex items-center gap-4">
				<TeamBadge team={team} imageUrl={logoUrl} size={64} />
				<div className="min-w-0">
					<h2 className="font-semibold">How this team looks</h2>
					<p className="text-muted-foreground text-sm">
						Shown on Join a team in the members app. Pick an icon and a colour,
						or upload your own logo.
					</p>
				</div>
			</div>
			{isStorageConfigured() ? (
				<TeamLogoPicker teamId={team.id} hasImage={!!team.iconImageKey} />
			) : null}
			<form action={saveTeamLookFormAction} className="flex flex-col gap-4">
				<input type="hidden" name="id" value={team.id} />
				<fieldset className="flex flex-col gap-2">
					<legend className="mb-2 font-medium text-sm">Icon</legend>
					<div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
						<TeamIconChoice
							team={team}
							value=""
							label="First letter"
							checked={!team.icon}
						/>
						{TEAM_ICONS.map((i) => (
							<TeamIconChoice
								key={i.key}
								team={team}
								value={i.key}
								label={i.label}
								checked={team.icon === i.key}
							/>
						))}
					</div>
				</fieldset>
				<fieldset className="flex flex-col gap-2">
					<legend className="mb-2 font-medium text-sm">Colour</legend>
					<div className="flex flex-wrap gap-2">
						{TEAM_COLORS.map((c) => (
							<label
								key={c.key}
								className="flex cursor-pointer items-center gap-2 rounded-full border border-border py-1.5 pr-4 pl-1.5 has-[:checked]:border-foreground has-[:checked]:ring-2 has-[:checked]:ring-foreground/20"
							>
								<input
									type="radio"
									name="color"
									value={c.key}
									defaultChecked={team.color === c.key}
									className="sr-only"
								/>
								<span
									aria-hidden="true"
									className="size-8 rounded-full ring-1 ring-foreground/25"
									style={{ background: c.bg }}
								/>
								<span className="text-sm">{c.label}</span>
							</label>
						))}
					</div>
				</fieldset>
				<label htmlFor="team-desc" className="flex flex-col gap-1 text-sm">
					<span className="font-medium">What this team does</span>
					<textarea
						id="team-desc"
						name="description"
						rows={2}
						maxLength={300}
						defaultValue={team.description ?? ""}
						placeholder="e.g. Greet people at the doors and help them find a seat"
						className="rounded-md border border-input bg-transparent px-3 py-2 text-base"
					/>
				</label>
				<div>
					<Button type="submit">Save look</Button>
				</div>
			</form>
		</section>
	);
}

function DeclineCard({ team, here }: { team: TeamDetail; here: string }) {
	return (
		<section className="rounded-3xl border border-border bg-card p-4">
			<h2 className="font-semibold">When someone can't serve</h2>
			<p className="mb-3 text-muted-foreground text-sm">
				What happens when someone on this team declines or says they can't make
				it.
			</p>
			<form action={saveTeamSettingsFormAction} className="flex flex-col gap-3">
				<input type="hidden" name="id" value={team.id} />
				<input type="hidden" name="back" value={here} />
				<fieldset className="flex flex-col gap-2">
					<legend className="sr-only">When someone can't serve</legend>
					{DECLINE_MODES.map((m) => (
						<label key={m.value} className={radioCard}>
							<input
								type="radio"
								name="declineMode"
								value={m.value}
								defaultChecked={team.declineMode === m.value}
								className="mt-1"
							/>
							<span>
								<span className="block font-medium text-sm">{m.label}</span>
								<span className="block text-muted-foreground text-xs">
									{m.help}
								</span>
							</span>
						</label>
					))}
				</fieldset>
				<label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-3">
					<input
						type="checkbox"
						name="signupsOn"
						defaultChecked={team.signupsOn}
						className="mt-1"
					/>
					<span>
						<span className="block font-medium text-sm">Sign-up sheets</span>
						<span className="block text-muted-foreground text-xs">
							Team members can take any open spot on their own positions in the
							members app (Serving → Open spots). Leaders are told.
						</span>
					</span>
				</label>
				<input type="hidden" name="acceptsRequestsShown" value="1" />
				<VisibilityChoice
					name="showInApp"
					defaultValue={team.showInApp ? "public" : "private"}
					choices={["private", "public"]}
					legend="Members app"
					help={{
						private:
							"Hidden, for teams like Preaching or Hosts. Only people on the team see it (in their own schedule), and nobody can ask to join.",
						public: "Listed under Serving → Join a team for everyone to see.",
					}}
				/>
				<label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-3">
					<input
						type="checkbox"
						name="acceptsRequests"
						defaultChecked={team.acceptsRequests}
						className="mt-1"
					/>
					<span>
						<span className="block font-medium text-sm">
							Let people ask to join
						</span>
						<span className="block text-muted-foreground text-xs">
							Adults can ask to serve on this team in the members app. A leader
							approves each ask. Off: the team is still shown (if shown above),
							with "Talk to a leader to join" instead of a button.
						</span>
					</span>
				</label>
				<p className="text-muted-foreground text-xs">
					Picking a replacement, taking open spots and automatic asks are for
					adults only. Leaders schedule anyone 18 or under.
				</p>
				<div>
					<Button type="submit">Save</Button>
				</div>
			</form>
		</section>
	);
}

const radioCard =
	"flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5";

function OptionsCard({ team, here }: { team: TeamDetail; here: string }) {
	return (
		<form
			action={saveTeamOptionsFormAction}
			className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-4"
		>
			<input type="hidden" name="id" value={team.id} />
			<input type="hidden" name="back" value={here} />
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-1 font-semibold">Scheduling defaults</legend>
				<label className={radioCard}>
					<input
						type="radio"
						name="autoConfirm"
						value="0"
						defaultChecked={!team.autoConfirm}
						className="mt-1"
					/>
					<span>
						<span className="block font-medium text-sm">
							Ask people to accept
						</span>
						<span className="block text-muted-foreground text-xs">
							New spots start Unconfirmed until the person accepts.
						</span>
					</span>
				</label>
				<label className={radioCard}>
					<input
						type="radio"
						name="autoConfirm"
						value="1"
						defaultChecked={team.autoConfirm}
						className="mt-1"
					/>
					<span>
						<span className="block font-medium text-sm">
							Start as Confirmed
						</span>
						<span className="block text-muted-foreground text-xs">
							New spots are Confirmed right away. People get a heads-up and can
							still say they can't make it.
						</span>
					</span>
				</label>
			</fieldset>
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-1 font-semibold">Who hears replies</legend>
				{REPLY_TO_CHOICES.map((c) => (
					<label key={c.value} className={radioCard}>
						<input
							type="radio"
							name="replyTo"
							value={c.value}
							defaultChecked={team.replyTo === c.value}
							className="mt-1"
						/>
						<span>
							<span className="block font-medium text-sm">{c.label}</span>
							<span className="block text-muted-foreground text-xs">
								{c.help}
							</span>
						</span>
					</label>
				))}
				<label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-3">
					<input
						type="checkbox"
						name="notifyOnAccept"
						defaultChecked={team.notifyOnAccept}
						className="mt-1"
					/>
					<span>
						<span className="block font-medium text-sm">
							Also tell them when someone accepts
						</span>
						<span className="block text-muted-foreground text-xs">
							Declines and filled spots are always told.
						</span>
					</span>
				</label>
			</fieldset>
			<label className="flex flex-col gap-1">
				<span className="font-semibold">Gap alerts</span>
				<span className="text-muted-foreground text-xs">
					Warn about open spots or people who haven't replied, once per service.
					Goes to whoever hears replies. Needs the daily job (CRON_SECRET) to be
					set up.
				</span>
				<select
					name="gapAlertDays"
					defaultValue={team.gapAlertDays ?? ""}
					className={`${selectCls} max-w-56`}
				>
					{GAP_DAY_CHOICES.map((n) => (
						<option key={n ?? "off"} value={n ?? ""}>
							{gapDaysLabel(n)}
						</option>
					))}
				</select>
			</label>
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-1 font-semibold">Who scheduled people see</legend>
				{VIEWER_CHOICES.map((c) => (
					<label key={c.value} className={radioCard}>
						<input
							type="radio"
							name="viewerAccess"
							value={c.value}
							defaultChecked={team.viewerAccess === c.value}
							className="mt-1"
						/>
						<span>
							<span className="block font-medium text-sm">{c.label}</span>
							<span className="block text-muted-foreground text-xs">
								{c.help}
							</span>
						</span>
					</label>
				))}
				<p className="text-muted-foreground text-xs">
					Nobody ever sees anyone 18 or under serving with them.
				</p>
			</fieldset>
			<div>
				<Button type="submit">Save</Button>
			</div>
		</form>
	);
}
