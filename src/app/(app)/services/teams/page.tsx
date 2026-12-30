// Serve teams (docs/07 § 47, § 66; cards § 94): a card per team — its
// badge, leaders, people and positions, and how full it is for the next
// service. A teal banner when people are asking to join. "Add team" and
// Actions top right; archived teams below.

import {
	CalendarRange,
	Inbox,
	ListChecks,
	MoreHorizontal,
	Plus,
	Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Menu } from "@/components/menu";
import { menuButton, menuItem } from "@/components/menu-item";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrls } from "@/lib/storage/image-url";
import {
	createTeamFormAction,
	setTeamActiveFormAction,
} from "@/modules/scheduling/actions";
import { TeamBadge } from "@/modules/scheduling/components/team-badge";
import { getScheduleMatrix } from "@/modules/scheduling/matrix";
import { listTeams } from "@/modules/scheduling/queries";
import { listPendingServeRequests } from "@/modules/scheduling/requests-queries";
import { lastScheduledLabel } from "@/modules/scheduling/team-format";
import {
	percentFilled,
	teamCoverage,
} from "@/modules/service-planning/overview-rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Serve teams" };

function barColor(pct: number) {
	return pct >= 80 ? "bg-hc-teal" : pct >= 50 ? "bg-hc-sun" : "bg-hc-coral";
}
function barText(pct: number) {
	return pct >= 80
		? "text-hc-accent"
		: pct >= 50
			? "text-amber-700 dark:text-hc-sun"
			: "text-hc-coral";
}

export default async function TeamsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	const canManage = can(user, "team.manage");
	const canAssign = can(user, "serviceplan.assign");
	// Team leaders see the teams they lead (docs/07 § 95).
	const canLead = (user.ledTeamIds?.length ?? 0) > 0;
	if (!canManage && !canAssign && !canLead) notFound();
	const { msg } = await searchParams;
	const [teams, requests, matrix] = await Promise.all([
		listTeams(user),
		canAssign ? listPendingServeRequests(user) : [],
		canAssign || canLead
			? getScheduleMatrix(user, {
					typeId: null,
					month: new Date().toISOString().slice(0, 7),
					planIds: [],
					count: { prev: 0, next: 1 },
				})
			: null,
	]);
	const active = teams.filter((t) => t.isActive);
	const archived = teams.filter((t) => !t.isActive);
	const logos = await signedImageUrls(active.map((t) => t.iconImageKey));
	const next = matrix?.plans[0] ?? null;
	const fill = matrix && next ? teamCoverage(matrix.teams, 0) : null;
	const nextLabel = next
		? next.startsAt.toLocaleDateString("en-US", {
				timeZone: next.timezone,
				weekday: "long",
				month: "short",
				day: "numeric",
			})
		: null;
	const pending = requests.length;

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/services", label: "Services" }}
				title="Serve teams"
				actions={
					<>
						<Menu
							label={
								<>
									Actions <MoreHorizontal className="size-4" aria-hidden />
								</>
							}
							summaryClassName={menuButton}
						>
							{canAssign ? (
								<Link href="/services/teams/requests" className={menuItem}>
									<Inbox className="size-4" aria-hidden /> Requests to join
									{pending ? (
										<span className="ml-auto rounded-full bg-hc-sun px-2 text-hc-deep text-xs">
											{pending}
										</span>
									) : null}
								</Link>
							) : null}
							{canAssign || canLead ? (
								<Link href="/services/schedule" className={menuItem}>
									<CalendarRange className="size-4" aria-hidden /> Scheduler
								</Link>
							) : null}
							<Link href="/services" className={menuItem}>
								<ListChecks className="size-4" aria-hidden /> Services
							</Link>
						</Menu>
						{canManage ? (
							<Menu
								label={
									<>
										<Plus className="size-4" aria-hidden /> Add team
									</>
								}
								summaryClassName="h-12 rounded-full bg-hc-teal-dark px-5 font-semibold text-base text-white hover:bg-hc-teal-dark/90"
							>
								<form
									action={createTeamFormAction}
									className="flex w-72 flex-col gap-2 p-2"
								>
									<label htmlFor="new-team" className="font-semibold text-sm">
										New team
									</label>
									<Input
										id="new-team"
										name="name"
										required
										maxLength={80}
										placeholder="e.g. Band, Greeters, Kids"
									/>
									<Button type="submit">Add team</Button>
								</form>
							</Menu>
						) : null}
					</>
				}
			/>

			{pending ? (
				<div className="flex flex-wrap items-center gap-4 rounded-[28px] bg-hc-teal-dark px-5 py-4 text-white">
					<div className="flex">
						{requests.slice(0, 3).map((r, i) => (
							<span
								key={r.id}
								className={`grid size-10 place-items-center rounded-full border-2 border-hc-teal-dark font-bold text-sm ${["bg-hc-sun text-hc-deep", "bg-hc-coral", "bg-hc-deep"][i]} ${i ? "-ml-2" : ""}`}
								aria-hidden="true"
							>
								{r.personName
									.split(" ")
									.map((w) => w.charAt(0))
									.slice(0, 2)
									.join("")
									.toUpperCase()}
							</span>
						))}
					</div>
					<div className="min-w-0 flex-1 basis-60">
						<p className="font-extrabold font-heading text-lg">
							{pending === 1
								? "1 person asked to join a team"
								: `${pending} people asked to join a team`}
						</p>
						<p className="truncate text-sm text-white/85">
							{requests
								.slice(0, 3)
								.map((r) => `${r.personName.split(" ")[0]} → ${r.teamName}`)
								.join(" · ")}
							{pending > 3 ? ` · and ${pending - 3} more` : ""}
						</p>
					</div>
					<Link
						href="/services/teams/requests"
						className="inline-flex h-11 items-center rounded-full bg-white px-5 font-semibold text-hc-teal-dark"
					>
						Review
					</Link>
				</div>
			) : null}
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}

			{active.length === 0 ? (
				<div className="flex flex-col items-center gap-2 rounded-[28px] border border-dashed p-10 text-center text-muted-foreground">
					<Users className="size-7" aria-hidden="true" />
					No teams yet.{canManage ? " Tap Add team to make one." : ""}
				</div>
			) : (
				<ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{active.map((t) => {
						const f = fill?.get(t.name) ?? null;
						const pct = f ? percentFilled(f) : null;
						const open = f ? f.needed - f.filled : 0;
						return (
							<li key={t.id}>
								<Link
									href={`/services/teams/${t.id}`}
									className="flex h-full flex-col gap-3 rounded-[28px] border bg-card p-5 transition-colors hover:border-hc-teal"
								>
									<span className="flex items-center gap-3">
										<TeamBadge
											team={t}
											imageUrl={
												t.iconImageKey ? logos.get(t.iconImageKey) : null
											}
											size={52}
										/>
										<span className="flex min-w-0 flex-1 flex-col">
											<span className="truncate font-extrabold font-heading text-xl">
												{t.name}
											</span>
											<span className="text-muted-foreground text-sm">
												{t.memberCount}{" "}
												{t.memberCount === 1 ? "person" : "people"} ·{" "}
												{t.positions.length}{" "}
												{t.positions.length === 1 ? "position" : "positions"}
											</span>
										</span>
										{t.leaderInitials.length ? (
											<span
												className="flex"
												role="img"
												aria-label={`${t.leaderCount} ${t.leaderCount === 1 ? "leader" : "leaders"}`}
											>
												{t.leaderInitials.map((x, i) => (
													<span
														// biome-ignore lint/suspicious/noArrayIndexKey: initials can repeat
														key={i}
														className={`grid size-8 place-items-center rounded-full border-2 border-card bg-muted font-bold text-xs ${i ? "-ml-2" : ""}`}
													>
														{x}
													</span>
												))}
											</span>
										) : null}
									</span>
									{f && pct !== null && nextLabel ? (
										<span className="flex flex-col gap-1.5">
											<span className="flex justify-between gap-2 text-sm">
												<span className="text-muted-foreground">
													{nextLabel}
												</span>
												<span className={`font-bold ${barText(pct)}`}>
													{f.filled} of {f.needed} ·{" "}
													{open ? `${open} open` : "All filled"}
												</span>
											</span>
											<span className="h-2 overflow-hidden rounded-full bg-muted">
												<span
													className={`block h-full rounded-full ${barColor(pct)}`}
													style={{ width: `${pct}%` }}
												/>
											</span>
										</span>
									) : (
										<span className="text-muted-foreground text-sm">
											{nextLabel
												? `Not needed on ${nextLabel}`
												: "No services coming up"}
										</span>
									)}
									<span className="mt-auto flex justify-between gap-2 text-muted-foreground text-sm">
										<span>
											{t.leaderCount
												? `${t.leaderCount} ${t.leaderCount === 1 ? "leader" : "leaders"}`
												: "No leader yet"}{" "}
											· last scheduled {lastScheduledLabel(t.lastScheduledAt)}
										</span>
										<span className="font-semibold text-hc-accent">Open</span>
									</span>
								</Link>
							</li>
						);
					})}
				</ul>
			)}

			{canManage && archived.length ? (
				<section className="flex flex-col gap-2">
					<h2 className="font-bold font-heading text-lg text-muted-foreground">
						Archived
					</h2>
					<ul className="divide-y divide-border rounded-[28px] border border-border bg-card">
						{archived.map((t) => (
							<li key={t.id} className="flex items-center gap-3 px-5 py-3">
								<Link
									href={`/services/teams/${t.id}`}
									className="flex-1 text-muted-foreground hover:underline"
								>
									{t.name}
								</Link>
								<form action={setTeamActiveFormAction}>
									<input type="hidden" name="id" value={t.id} />
									<input type="hidden" name="active" value="1" />
									<Button type="submit" variant="outline">
										Restore
									</Button>
								</form>
							</li>
						))}
					</ul>
				</section>
			) : null}
		</main>
	);
}
