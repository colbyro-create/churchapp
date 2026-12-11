// Scheduling board on a service (docs/07 § 47): every position, grouped by
// team. The people on a position's roster are listed first; warnings
// (blocked out, already serving that day, served a lot lately) show next to
// names. Assigning sends them an email + app notification.

import { AlertTriangle, CalendarOff } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
	assignPersonFormAction,
	unassignPersonFormAction,
} from "@/modules/service-planning/assignments/actions";
import type { BoardPosition, SchedulingBoard } from "../queries";

const STATUS = {
	unconfirmed: {
		label: "Waiting",
		cls: "bg-muted text-muted-foreground",
	},
	confirmed: {
		label: "Accepted",
		cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
	},
	declined: {
		label: "Declined",
		cls: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
	},
} as const;

const selectCls =
	"h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

function Picker({
	planId,
	position,
	label,
}: {
	planId: string;
	position: BoardPosition;
	label: string;
}) {
	const opt = (o: BoardPosition["onTeam"][number]) => (
		<option key={o.id} value={o.id}>
			{o.warned ? `⚠ ${o.label}` : o.label}
		</option>
	);
	return (
		<form action={assignPersonFormAction} className="flex gap-2">
			<input type="hidden" name="planId" value={planId} />
			<input type="hidden" name="teamPositionId" value={position.id} />
			<select
				name="personId"
				required
				defaultValue=""
				aria-label={`${label} for ${position.name}`}
				className={selectCls}
			>
				<option value="" disabled>
					{label}…
				</option>
				{position.onTeam.length ? (
					<optgroup label={`On the ${position.name} roster`}>
						{position.onTeam.map(opt)}
					</optgroup>
				) : null}
				<optgroup label={position.onTeam.length ? "Everyone else" : "Everyone"}>
					{position.everyoneElse.map(opt)}
				</optgroup>
			</select>
			<Button type="submit" size="sm">
				Schedule
			</Button>
		</form>
	);
}

export function SchedulingBoardView({
	planId,
	board,
}: {
	planId: string;
	board: SchedulingBoard;
}) {
	const all = board.teams.flatMap((t) => t.positions);
	const filled = all.filter(
		(p) => p.assignment && p.assignment.status !== "declined",
	).length;
	return (
		<section className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center gap-2">
				<h2 className="font-medium text-muted-foreground text-sm uppercase tracking-wide">
					Team · {filled} of {all.length} filled
				</h2>
				<span className="ml-auto flex gap-3 text-sm">
					<Link
						href="/services/schedule"
						className="text-muted-foreground hover:underline"
					>
						Next weeks →
					</Link>
					<Link
						href="/services/teams"
						className="text-muted-foreground hover:underline"
					>
						Serve teams →
					</Link>
				</span>
			</div>

			{board.blockedOut.length ? (
				<p className="flex items-start gap-2 rounded-2xl bg-muted/60 p-3 text-sm">
					<CalendarOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
					<span>
						<span className="font-medium">Blocked out this day:</span>{" "}
						{board.blockedOut.join(", ")}
					</span>
				</p>
			) : null}

			{all.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					No positions yet. Set up your teams and positions in{" "}
					<Link href="/services/teams" className="underline">
						Serve teams
					</Link>
					.
				</p>
			) : null}

			{board.teams.map((team) => (
				<div
					key={team.name}
					className="flex flex-col gap-1 rounded-2xl border bg-card p-3"
				>
					<h3 className="px-1 font-semibold text-sm">{team.name}</h3>
					<ul className="flex flex-col divide-y">
						{team.positions.map((p) => {
							const a = p.assignment;
							return (
								<li key={p.id} className="flex flex-col gap-2 px-1 py-2.5">
									<div className="flex flex-wrap items-center gap-2">
										<span className="w-32 shrink-0 font-medium text-sm">
											{p.name}
										</span>
										{a ? (
											<>
												<span
													className={`min-w-0 flex-1 truncate text-sm ${a.status === "declined" ? "text-muted-foreground line-through" : ""}`}
												>
													{a.name}
												</span>
												<span
													className={`shrink-0 rounded px-1.5 py-0.5 text-xs ${STATUS[a.status].cls}`}
												>
													{STATUS[a.status].label}
												</span>
												<form action={unassignPersonFormAction}>
													<input type="hidden" name="id" value={a.id} />
													<input type="hidden" name="planId" value={planId} />
													<Button
														type="submit"
														variant="ghost"
														size="sm"
														aria-label={`Take ${a.name} off ${p.name}`}
													>
														×
													</Button>
												</form>
											</>
										) : (
											<span className="flex-1 text-muted-foreground text-sm">
												Open
											</span>
										)}
									</div>
									{a?.warnings.length && a.status !== "declined" ? (
										<p className="flex items-center gap-1 text-amber-700 text-xs dark:text-hc-sun">
											<AlertTriangle className="size-3.5" aria-hidden="true" />
											{a.warnings.join(" · ")}
										</p>
									) : null}
									{!a || a.status === "declined" ? (
										<Picker
											planId={planId}
											position={p}
											label={a ? "Pick someone else" : "Pick someone"}
										/>
									) : null}
								</li>
							);
						})}
					</ul>
				</div>
			))}

			{board.archived.length ? (
				<div className="rounded-2xl border bg-card p-3 text-sm">
					<h3 className="mb-1 font-semibold">Archived positions</h3>
					<ul className="flex flex-col gap-1">
						{board.archived.map((x) => (
							<li key={x.id} className="flex items-center gap-2">
								<span className="w-32 shrink-0">{x.positionName}</span>
								<span className="flex-1">{x.name}</span>
								<form action={unassignPersonFormAction}>
									<input type="hidden" name="id" value={x.id} />
									<input type="hidden" name="planId" value={planId} />
									<Button
										type="submit"
										variant="ghost"
										size="sm"
										aria-label="Remove"
									>
										×
									</Button>
								</form>
							</li>
						))}
					</ul>
				</div>
			) : null}

			<p className="text-muted-foreground text-xs">
				⚠ marks someone who's blocked out, already serving that day, or has
				served a lot lately. Scheduling someone sends them an email and app
				notification to accept or decline.
			</p>
		</section>
	);
}
