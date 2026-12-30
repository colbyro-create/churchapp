// "Responses" under the schedule grid, both apps (docs/07 § 156):
// Accepted · Waiting · Can't serve, with Nudge (one or all) for waiting
// people and Find a replacement for people who can't serve. Spots not
// sent yet aren't here — the Send button handles those.
import { BellRing, Check, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { nudgeFormAction } from "../notice-actions";
import { SPOT_CLASS } from "../status-look";

export type ResponseRow = {
	assignmentId: string;
	name: string;
	position: string;
	when: string;
	look: "waiting" | "accepted" | "declined";
	/** Waiting and not nudged in the last day. */
	canNudge: boolean;
	/** Where "Find a replacement" goes (declined only). */
	replaceHref?: string;
};

const SHOW = 6;

function Rows({
	rows,
	back,
	kind,
}: {
	rows: ResponseRow[];
	back: string;
	kind: ResponseRow["look"];
}) {
	const line = (r: ResponseRow) => (
		<li
			key={r.assignmentId}
			className="flex min-h-11 items-center gap-2 border-black/5 border-t py-1.5 first:border-t-0 dark:border-white/10"
		>
			<span className="min-w-0 flex-1">
				<span className="block truncate font-semibold">{r.name}</span>
				<span className="block truncate text-muted-foreground text-xs">
					{r.position} · {r.when}
				</span>
			</span>
			{kind === "waiting" ? (
				r.canNudge ? (
					<form action={nudgeFormAction}>
						<input type="hidden" name="assignmentId" value={r.assignmentId} />
						<input type="hidden" name="back" value={back} />
						<button
							type="submit"
							className="inline-flex h-11 items-center gap-1.5 rounded-full border-2 border-hc-sun px-3 font-semibold text-sm hover:bg-hc-sun/20"
							aria-label={`Nudge ${r.name}`}
						>
							<BellRing className="size-4" aria-hidden="true" />
							Nudge
						</button>
					</form>
				) : (
					<span className="shrink-0 text-muted-foreground text-xs">
						Asked today
					</span>
				)
			) : kind === "declined" && r.replaceHref ? (
				<Link
					href={r.replaceHref}
					className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border-2 border-hc-coral px-3 font-semibold text-sm hover:bg-hc-coral/10"
				>
					<UserPlus className="size-4" aria-hidden="true" />
					Replace
				</Link>
			) : null}
		</li>
	);
	if (!rows.length)
		return (
			<p className="py-2 text-muted-foreground text-sm">
				{kind === "waiting"
					? "Nobody waiting."
					: kind === "accepted"
						? "No one yet."
						: "No one."}
			</p>
		);
	return (
		<>
			<ul className="flex flex-col">{rows.slice(0, SHOW).map(line)}</ul>
			{rows.length > SHOW ? (
				<details>
					<summary className="flex min-h-11 cursor-pointer items-center font-semibold text-sm">
						Show {rows.length - SHOW} more
					</summary>
					<ul className="flex flex-col">{rows.slice(SHOW).map(line)}</ul>
				</details>
			) : null}
		</>
	);
}

export function ResponsesCard({
	rows,
	back,
	cardClass,
}: {
	rows: ResponseRow[];
	back: string;
	/** "hc-card" in the members app, the leader app's card classes there. */
	cardClass: string;
}) {
	const waiting = rows.filter((r) => r.look === "waiting");
	const accepted = rows.filter((r) => r.look === "accepted");
	const declined = rows.filter((r) => r.look === "declined");
	const nudgeable = waiting.filter((r) => r.canNudge);
	const cols = [
		{
			kind: "waiting" as const,
			label: "Waiting",
			icon: <span aria-hidden="true">?</span>,
			list: waiting,
		},
		{
			kind: "accepted" as const,
			label: "Accepted",
			icon: <Check className="size-4" aria-hidden="true" />,
			list: accepted,
		},
		{
			kind: "declined" as const,
			label: "Can't serve",
			icon: <X className="size-4" aria-hidden="true" />,
			list: declined,
		},
	];
	return (
		<section className={`${cardClass} flex flex-col gap-4 p-4 sm:p-5`}>
			<div className="flex flex-wrap items-center gap-3">
				<h2 className="flex-1 font-bold font-heading text-lg">Responses</h2>
				{nudgeable.length > 1 ? (
					<form action={nudgeFormAction}>
						{nudgeable.map((r) => (
							<input
								key={r.assignmentId}
								type="hidden"
								name="assignmentId"
								value={r.assignmentId}
							/>
						))}
						<input type="hidden" name="back" value={back} />
						<button
							type="submit"
							className="inline-flex h-11 items-center gap-2 rounded-full bg-hc-sun px-5 font-semibold text-hc-deep text-sm hover:brightness-95"
						>
							<BellRing className="size-4" aria-hidden="true" />
							Nudge all waiting ({nudgeable.length})
						</button>
					</form>
				) : null}
			</div>
			<div className="grid gap-4 lg:grid-cols-3">
				{cols.map((c) => (
					<div key={c.kind} className="flex min-w-0 flex-col">
						<div
							className={`flex items-center gap-2 rounded-2xl px-3 py-2 ${SPOT_CLASS[c.kind]}`}
						>
							{c.icon}
							<span className="flex-1 font-semibold">{c.label}</span>
							<span className="font-extrabold font-heading text-xl tabular-nums">
								{c.list.length}
							</span>
						</div>
						<Rows rows={c.list} back={back} kind={c.kind} />
					</div>
				))}
			</div>
			<p className="text-muted-foreground text-xs">
				Nudge sends the "can you serve?" message again, at most once a day per
				person ("Asked today" means they already got one today).
			</p>
		</section>
	);
}
