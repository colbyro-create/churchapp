// One serve team (docs/07 § 47): its positions and who can serve each.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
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
} from "@/modules/scheduling/actions";
import { FREQUENCY_CHOICES, frequencyLabel } from "@/modules/scheduling/fill";
import { getTeam, type TeamDetail } from "@/modules/scheduling/queries";
import { DECLINE_MODES, declineModeLabel } from "@/modules/scheduling/rules";
import {
	addTeamLeaderFormAction,
	removeTeamLeaderFormAction,
	saveTeamOptionsFormAction,
} from "@/modules/scheduling/team-actions";
import {
	GAP_DAY_CHOICES,
	gapDaysLabel,
	REPLY_TO_CHOICES,
	VIEWER_CHOICES,
} from "@/modules/scheduling/team-rules";

export const dynamic = "force-dynamic";

type Tab = "people" | "leaders" | "settings";
const TABS: { value: Tab; label: string }[] = [
	{ value: "people", label: "People" },
	{ value: "leaders", label: "Leaders" },
	{ value: "settings", label: "Settings" },
];
export const metadata: Metadata = { title: "Serve team" };

const selectCls =
	"h-9 min-w-0 flex-1 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export default async function TeamPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string; tab?: string }>;
}) {
	const [{ id }, { msg, done, tab: rawTab }] = await Promise.all([
		params,
		searchParams,
	]);
	const tab: Tab =
		rawTab === "leaders" || rawTab === "settings" ? rawTab : "people";
	const user = await getCurrentUser();
	const canManage = can(user, "team.manage");
	const canRoster = can(user, "serviceplan.assign");
	if (!canManage && !canRoster) notFound();
	const team = await getTeam(user, id);
	if (!team) notFound();
	const base = `/services/teams/${team.id}`;
	const here = tab === "people" ? base : `${base}?tab=${tab}`;
	const active = team.positions.filter((p) => p.isActive);
	const archived = team.positions.filter((p) => !p.isActive);

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/services/teams"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Serve teams
			</Link>
			<div className="flex flex-wrap items-center gap-3">
				<h1 className="font-extrabold font-heading text-2xl tracking-tight">
					{team.name}
				</h1>
				{!team.isActive ? (
					<span className="rounded-full bg-muted px-2.5 py-0.5 text-xs">
						Archived
					</span>
				) : null}
			</div>
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			{done ? (
				<p
					role="status"
					className="rounded-xl bg-primary/10 p-3 text-primary text-sm"
				>
					{done}
				</p>
			) : null}

			<nav
				aria-label="Team sections"
				className="flex gap-1 rounded-full border border-border bg-card p-1 text-sm"
			>
				{TABS.map((t) => (
					<Link
						key={t.value}
						href={t.value === "people" ? base : `${base}?tab=${t.value}`}
						aria-current={tab === t.value ? "page" : undefined}
						className={`flex-1 rounded-full px-3 py-1.5 text-center font-medium ${
							tab === t.value
								? "bg-primary text-primary-foreground"
								: "text-muted-foreground hover:bg-muted"
						}`}
					>
						{t.label}
						{t.value === "leaders" && team.leaders.length
							? ` (${team.leaders.length})`
							: ""}
					</Link>
				))}
			</nav>

			{tab === "leaders" ? (
				<LeadersTab team={team} canManage={canManage} here={here} />
			) : null}

			{tab === "settings" && canManage && team.isActive ? (
				<OptionsCard team={team} here={here} />
			) : null}

			{tab === "settings" && canManage && team.isActive ? (
				<section className="rounded-3xl border border-border bg-card p-4">
					<h2 className="font-semibold">When someone can't serve</h2>
					<p className="mb-3 text-muted-foreground text-sm">
						What happens when someone on this team declines or says they can't
						make it.
					</p>
					<form
						action={saveTeamSettingsFormAction}
						className="flex flex-col gap-3"
					>
						<input type="hidden" name="id" value={team.id} />
						<input type="hidden" name="back" value={here} />
						<fieldset className="flex flex-col gap-2">
							<legend className="sr-only">When someone can't serve</legend>
							{DECLINE_MODES.map((m) => (
								<label
									key={m.value}
									className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5"
								>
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
								<span className="block font-medium text-sm">
									Sign-up sheets
								</span>
								<span className="block text-muted-foreground text-xs">
									Team members can take any open spot on their own positions in
									the members app (Serving → Open spots). Leaders are told.
								</span>
							</span>
						</label>
						<input type="hidden" name="acceptsRequestsShown" value="1" />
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
									Adults can ask to serve on this team in the members app
									(Serving → Join a serve team). A leader approves each ask.
								</span>
							</span>
						</label>
						<p className="text-muted-foreground text-xs">
							Picking a replacement, taking open spots and automatic asks are
							for adults only. Leaders schedule anyone 18 or under.
						</p>
						<div>
							<Button type="submit">Save</Button>
						</div>
					</form>
				</section>
			) : tab === "settings" && !canManage ? (
				<p className="text-muted-foreground text-sm">
					When someone can't serve: {declineModeLabel(team.declineMode)}.
					{team.signupsOn ? " Sign-up sheets are on." : ""}
					{team.acceptsRequests ? " People can ask to join." : ""}
				</p>
			) : null}

			{tab === "people" && active.length === 0 ? (
				<p className="rounded-3xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					No positions yet.
					{canManage
						? " Add one below — for example Vocals, Greeter, Camera."
						: ""}
				</p>
			) : null}

			{(tab === "people" ? active : []).map((p) => {
				const onIt = new Set(p.volunteers.map((v) => v.id));
				const addable = team.people.filter((x) => !onIt.has(x.id));
				return (
					<section
						key={p.id}
						className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4"
					>
						<div className="flex items-center gap-2">
							<h2 className="flex-1 font-semibold">{p.name}</h2>
							<span className="text-muted-foreground text-xs">
								{p.volunteers.length}{" "}
								{p.volunteers.length === 1 ? "person" : "people"}
							</span>
						</div>
						{p.volunteers.length ? (
							<ul className="flex flex-wrap gap-2">
								{p.volunteers.map((v) => (
									<li
										key={v.id}
										className="flex items-center gap-1 rounded-full bg-muted py-0.5 pr-1 pl-3 text-sm"
									>
										{v.name}
										{canRoster ? (
											<form action={removeVolunteerFormAction}>
												<input type="hidden" name="positionId" value={p.id} />
												<input type="hidden" name="personId" value={v.id} />
												<input type="hidden" name="back" value={here} />
												<Button
													type="submit"
													variant="ghost"
													size="sm"
													className="h-6 px-2"
													aria-label={`Take ${v.name} off ${p.name}`}
												>
													×
												</Button>
											</form>
										) : null}
									</li>
								))}
							</ul>
						) : (
							<p className="text-muted-foreground text-sm">No one yet.</p>
						)}
						{canRoster && addable.length ? (
							<form action={addVolunteerFormAction} className="flex gap-2">
								<input type="hidden" name="positionId" value={p.id} />
								<input type="hidden" name="back" value={here} />
								<select
									name="personId"
									required
									defaultValue=""
									aria-label={`Add someone to ${p.name}`}
									className={selectCls}
								>
									<option value="" disabled>
										Add someone…
									</option>
									{addable.map((x) => (
										<option key={x.id} value={x.id}>
											{x.name}
										</option>
									))}
								</select>
								<Button type="submit" size="sm" variant="outline">
									Add
								</Button>
							</form>
						) : null}
						{canManage ? (
							<details className="text-sm">
								<summary className="cursor-pointer text-muted-foreground">
									Rename or archive
								</summary>
								<div className="mt-2 flex flex-wrap gap-2">
									<form
										action={renamePositionFormAction}
										className="flex flex-1 gap-2"
									>
										<input type="hidden" name="id" value={p.id} />
										<input type="hidden" name="back" value={here} />
										<Input
											name="name"
											defaultValue={p.name}
											required
											maxLength={80}
											aria-label="Position name"
										/>
										<Button type="submit" size="sm" variant="outline">
											Save
										</Button>
									</form>
									<form action={setPositionActiveFormAction}>
										<input type="hidden" name="id" value={p.id} />
										<input type="hidden" name="active" value="0" />
										<input type="hidden" name="back" value={here} />
										<ConfirmSubmit
											message={`Archive ${p.name}? It stops showing when you schedule. People already scheduled keep their spot.`}
											variant="outline"
										>
											Archive
										</ConfirmSubmit>
									</form>
								</div>
							</details>
						) : null}
					</section>
				);
			})}

			{tab === "people" && canRoster && team.members.length ? (
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
					<div>
						<h2 className="font-semibold">How often each person serves</h2>
						<p className="text-muted-foreground text-sm">
							Fill open spots never goes past this, and you'll see a warning if
							you schedule someone more. Volunteers can change their own in the
							app.
						</p>
					</div>
					<ul className="flex flex-col divide-y divide-border">
						{team.members.map((m) => (
							<li key={m.id}>
								<form
									action={setServingFrequencyFormAction}
									className="flex flex-wrap items-center gap-2 py-2"
								>
									<input type="hidden" name="personId" value={m.id} />
									<input type="hidden" name="back" value={here} />
									<span className="min-w-32 flex-1 text-sm">{m.name}</span>
									<select
										name="maxPerMonth"
										defaultValue={m.maxPerMonth ?? ""}
										aria-label={`How often ${m.name} serves`}
										className={`${selectCls} max-w-56`}
									>
										{FREQUENCY_CHOICES.map((n) => (
											<option key={n ?? "none"} value={n ?? ""}>
												{frequencyLabel(n)}
											</option>
										))}
									</select>
									<Button type="submit" size="sm" variant="outline">
										Save
									</Button>
								</form>
							</li>
						))}
					</ul>
				</section>
			) : null}

			{tab === "people" && canManage && team.isActive ? (
				<section className="rounded-3xl border border-border bg-card p-4">
					<h2 className="mb-3 font-semibold text-sm">Add a position</h2>
					<form action={addPositionFormAction} className="flex gap-2">
						<input type="hidden" name="teamId" value={team.id} />
						<input type="hidden" name="back" value={here} />
						<Input
							name="name"
							required
							maxLength={80}
							placeholder="e.g. Vocals, Greeter, Camera"
							aria-label="Position name"
						/>
						<Button type="submit">Add</Button>
					</form>
				</section>
			) : null}

			{tab === "people" && canManage && archived.length ? (
				<section className="flex flex-col gap-2">
					<h2 className="font-medium text-muted-foreground text-sm uppercase tracking-wide">
						Archived positions
					</h2>
					<ul className="divide-y divide-border rounded-3xl border border-border bg-card">
						{archived.map((p) => (
							<li key={p.id} className="flex items-center gap-3 px-4 py-2">
								<span className="flex-1 text-muted-foreground">{p.name}</span>
								<form action={setPositionActiveFormAction}>
									<input type="hidden" name="id" value={p.id} />
									<input type="hidden" name="active" value="1" />
									<input type="hidden" name="back" value={here} />
									<Button type="submit" size="sm" variant="outline">
										Restore
									</Button>
								</form>
							</li>
						))}
					</ul>
				</section>
			) : null}

			{tab === "settings" && canManage ? (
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
		</main>
	);
}

const radioCard =
	"flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5";

function LeadersTab({
	team,
	canManage,
	here,
}: {
	team: TeamDetail;
	canManage: boolean;
	here: string;
}) {
	return (
		<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
			<div>
				<h2 className="font-semibold">Team leaders</h2>
				<p className="text-muted-foreground text-sm">
					Leaders schedule this team from the members app (Serving → My team),
					using people on its positions. They can hear about replies and open
					spots — see Settings.
				</p>
			</div>
			{team.leaders.length ? (
				<ul className="flex flex-col divide-y divide-border">
					{team.leaders.map((l) => (
						<li key={l.id} className="flex items-center gap-2 py-2">
							<span className="flex-1 text-sm">{l.name}</span>
							{canManage ? (
								<form action={removeTeamLeaderFormAction}>
									<input type="hidden" name="teamId" value={team.id} />
									<input type="hidden" name="personId" value={l.id} />
									<input type="hidden" name="back" value={here} />
									<ConfirmSubmit
										message={`Remove ${l.name} as a leader of ${team.name}?`}
										variant="outline"
									>
										Remove
									</ConfirmSubmit>
								</form>
							) : null}
						</li>
					))}
				</ul>
			) : (
				<p className="text-muted-foreground text-sm">No leaders yet.</p>
			)}
			{canManage && team.leaderChoices.length ? (
				<form action={addTeamLeaderFormAction} className="flex gap-2">
					<input type="hidden" name="teamId" value={team.id} />
					<input type="hidden" name="back" value={here} />
					<select
						name="personId"
						required
						defaultValue=""
						aria-label="Add a team leader"
						className={selectCls}
					>
						<option value="" disabled>
							Add a leader…
						</option>
						{team.leaderChoices.map((x) => (
							<option key={x.id} value={x.id}>
								{x.name}
							</option>
						))}
					</select>
					<Button type="submit" size="sm">
						Add
					</Button>
				</form>
			) : null}
			{canManage ? (
				<p className="text-muted-foreground text-xs">
					Leaders must be adults with a church record. They never see anyone 18
					or under.
				</p>
			) : null}
		</section>
	);
}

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
