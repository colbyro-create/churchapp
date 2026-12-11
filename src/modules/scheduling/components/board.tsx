// Scheduling board on a service (docs/07 § 47, § 59): every position,
// grouped by team, with how many people it needs. A position can hold
// several people. The people on a position's roster are listed first;
// warnings (blocked out, already serving that day, served a lot lately)
// show next to names. Scheduling sends them an email + app notification.

import {
	AlertTriangle,
	CalendarOff,
	CheckCircle2,
	CircleHelp,
	XCircle,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
	assignPersonFormAction,
	unassignPersonFormAction,
} from "@/modules/service-planning/assignments/actions";
import { needLabel } from "@/modules/service-planning/plan-rules";
import { setPlanNeedFormAction } from "@/modules/service-planning/plans-actions";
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
	replaceId,
}: {
	planId: string;
	position: BoardPosition;
	label: string;
	replaceId?: string;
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
			{replaceId ? (
				<input type="hidden" name="replaceId" value={replaceId} />
			) : null}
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

function NeededForm({
	planId,
	position,
	compact,
}: {
	planId: string;
	position: BoardPosition;
	compact?: boolean;
}) {
	return (
		<form action={setPlanNeedFormAction} className="flex items-center gap-1.5">
			<input type="hidden" name="planId" value={planId} />
			<input type="hidden" name="positionId" value={position.id} />
			<input
				type="hidden"
				name="back"
				value={`/services/${planId}?tab=teams`}
			/>
			<label
				htmlFor={`need-${position.id}`}
				className={compact ? "sr-only" : "text-muted-foreground text-xs"}
			>
				Needed
			</label>
			<input
				id={`need-${position.id}`}
				name="needed"
				type="number"
				min={0}
				max={50}
				defaultValue={compact ? 1 : position.needed}
				className="h-8 w-16 rounded-md border border-input bg-background px-2 text-right text-sm"
			/>
			<Button type="submit" size="sm" variant="outline" className="h-8">
				{compact ? "Add" : "Save"}
			</Button>
		</form>
	);
}

function PositionRow({ planId, p }: { planId: string; p: BoardPosition }) {
	const active = p.assignments.filter((a) => a.status !== "declined").length;
	return (
		<li className="flex flex-col gap-2 px-1 py-3">
			<div className="flex flex-wrap items-center gap-2">
				<span className="font-medium text-sm">{p.name}</span>
				<span
					className={`rounded px-1.5 py-0.5 text-xs ${p.open > 0 ? "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-200" : "bg-muted text-muted-foreground"}`}
				>
					{needLabel(p.needed, active)}
				</span>
				<details className="ml-auto">
					<summary className="cursor-pointer list-none text-muted-foreground text-xs hover:text-foreground [&::-webkit-details-marker]:hidden">
						Change number
					</summary>
					<div className="mt-1">
						<NeededForm planId={planId} position={p} />
					</div>
				</details>
			</div>
			{p.assignments.length ? (
				<ul className="flex flex-col gap-1.5">
					{p.assignments.map((a) => (
						<li key={a.id} className="flex flex-col gap-1">
							<div className="flex items-center gap-2">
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
							</div>
							{a.warnings.length && a.status !== "declined" ? (
								<p className="flex items-center gap-1 text-amber-700 text-xs dark:text-hc-sun">
									<AlertTriangle className="size-3.5" aria-hidden="true" />
									{a.warnings.join(" · ")}
								</p>
							) : null}
							{a.status === "declined" && p.open > 0 ? (
								<Picker
									planId={planId}
									position={p}
									label="Pick someone else"
									replaceId={a.id}
								/>
							) : null}
						</li>
					))}
				</ul>
			) : null}
			{p.open > 0 && !p.assignments.some((a) => a.status === "declined") ? (
				<Picker
					planId={planId}
					position={p}
					label={p.assignments.length ? "Add someone" : "Pick someone"}
				/>
			) : null}
			{p.open === 0 ? (
				<details>
					<summary className="cursor-pointer list-none text-muted-foreground text-xs hover:text-foreground [&::-webkit-details-marker]:hidden">
						+ Add someone extra
					</summary>
					<div className="mt-1.5">
						<Picker planId={planId} position={p} label="Add someone" />
					</div>
				</details>
			) : null}
		</li>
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
	const rows = all.flatMap((p) => p.assignments);
	const count = (s: "confirmed" | "declined" | "unconfirmed") =>
		rows.filter((a) => a.status === s).length;
	const open = all.reduce((n, p) => n + p.open, 0);
	return (
		<section className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center gap-3 text-sm">
				<span className="flex items-center gap-1" title="Accepted">
					<CheckCircle2
						className="size-4 text-emerald-600"
						aria-hidden="true"
					/>
					{count("confirmed")} accepted
				</span>
				<span className="flex items-center gap-1" title="Declined">
					<XCircle className="size-4 text-rose-600" aria-hidden="true" />
					{count("declined")} declined
				</span>
				<span className="flex items-center gap-1" title="Waiting">
					<CircleHelp className="size-4 text-amber-600" aria-hidden="true" />
					{count("unconfirmed")} waiting
				</span>
				<span className="font-medium">
					{open ? `${open} still needed` : "All filled"}
				</span>
				<span className="ml-auto flex gap-3">
					<Link
						href="/services/schedule"
						className="text-muted-foreground hover:underline"
					>
						Matrix →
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

			<div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
				{board.teams.map((team) => {
					const used = team.positions.filter(
						(p) => p.needed > 0 || p.assignments.length > 0,
					);
					const unused = team.positions.filter(
						(p) => p.needed === 0 && p.assignments.length === 0,
					);
					if (!used.length && !unused.length) return null;
					return (
						<div
							key={team.name}
							className="flex flex-col rounded-2xl border bg-card p-3"
						>
							<h3 className="px-1 font-semibold">{team.name}</h3>
							{used.length ? (
								<ul className="flex flex-col divide-y">
									{used.map((p) => (
										<PositionRow key={p.id} planId={planId} p={p} />
									))}
								</ul>
							) : (
								<p className="px-1 py-2 text-muted-foreground text-sm">
									Not needed this time.
								</p>
							)}
							{unused.length ? (
								<details className="border-t px-1 pt-2">
									<summary className="cursor-pointer list-none text-muted-foreground text-xs hover:text-foreground [&::-webkit-details-marker]:hidden">
										Not needed this time ({unused.length})
									</summary>
									<ul className="mt-2 flex flex-col gap-2">
										{unused.map((p) => (
											<li
												key={p.id}
												className="flex items-center gap-2 text-sm"
											>
												<span className="flex-1">{p.name}</span>
												<NeededForm planId={planId} position={p} compact />
											</li>
										))}
									</ul>
								</details>
							) : null}
						</div>
					);
				})}
			</div>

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
