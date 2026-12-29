// Group sessions (docs/07 § 141): the church's group terms. Each group
// ticks the sessions it meets in (group Settings → Sessions); members are
// asked "Keep your spot?" when sign-ups open and can join any time during
// the session.

import { CalendarPlus, CalendarRange, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	addSessionMeetingsForAllFormAction,
	addSuggestedSessionsFormAction,
	deleteSessionFormAction,
	saveSessionFormAction,
} from "@/modules/groups/session-actions";
import {
	dayLabel,
	SIGNUP_LEAD_DAYS,
	SUGGESTED_2027,
	sessionRangeLabel,
	signupsOpenOn,
} from "@/modules/groups/session-rules";
import {
	listSessionsForLeaders,
	type SessionAdminRow,
} from "@/modules/groups/sessions";

export const metadata: Metadata = { title: "Group sessions" };
export const dynamic = "force-dynamic";

const STATUS: Record<
	SessionAdminRow["status"],
	{ label: string; cls: string }
> = {
	later: { label: "Coming up", cls: "bg-muted text-muted-foreground" },
	signups: { label: "Sign-ups open", cls: "bg-hc-sun text-hc-deep" },
	running: { label: "Happening now", cls: "bg-hc-teal-dark text-white" },
	done: { label: "Finished", cls: "bg-muted text-muted-foreground" },
};

function SessionFields({ s }: { s?: SessionAdminRow }) {
	const pre = s?.id ?? "new";
	return (
		<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
			<label
				className="flex flex-col gap-1 text-sm font-medium"
				htmlFor={`${pre}-name`}
			>
				Name
				<Input
					id={`${pre}-name`}
					name="name"
					required
					maxLength={80}
					defaultValue={s?.name ?? ""}
					placeholder="Winter Groups"
				/>
			</label>
			<label
				className="flex flex-col gap-1 text-sm font-medium"
				htmlFor={`${pre}-start`}
			>
				First day
				<Input
					id={`${pre}-start`}
					type="date"
					name="startsOn"
					required
					defaultValue={s?.startsOn ?? ""}
				/>
			</label>
			<label
				className="flex flex-col gap-1 text-sm font-medium"
				htmlFor={`${pre}-end`}
			>
				Last day
				<Input
					id={`${pre}-end`}
					type="date"
					name="endsOn"
					required
					defaultValue={s?.endsOn ?? ""}
				/>
			</label>
			<label
				className="flex flex-col gap-1 text-sm font-medium"
				htmlFor={`${pre}-open`}
			>
				Ask “keep your spot” from
				<Input
					id={`${pre}-open`}
					type="date"
					name="signupsOpenOn"
					defaultValue={s?.signupsOpenOn ?? ""}
				/>
				<span className="font-normal text-muted-foreground text-xs">
					Blank = {SIGNUP_LEAD_DAYS / 7} weeks before the first day.
				</span>
			</label>
		</div>
	);
}

export default async function GroupSessionsPage({
	searchParams,
}: {
	searchParams: Promise<{ done?: string; error?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "group.view")) notFound();
	const { done, error } = await searchParams;
	const canManage = can(user, "group.manage");
	const canEditAll = can(user, "group.edit");
	const { sessions, today } = await listSessionsForLeaders(user);
	const thisYear = Number(today.slice(0, 4));
	const upcoming = sessions.filter((s) => s.status !== "done");
	const finished = sessions.filter((s) => s.status === "done");
	const has2027 = SUGGESTED_2027.every((x) =>
		sessions.some((s) => s.startsOn === x.startsOn && s.endsOn === x.endsOn),
	);

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/groups", label: "Groups" }}
				title="Group sessions"
				description="Church-wide group terms. Groups tick the sessions they meet in; members say “keep my spot” for each one and can join any time during it."
			/>
			{done || error ? (
				<p
					role={error ? "alert" : "status"}
					className={`rounded-2xl p-3 text-sm ${error ? "bg-destructive/10 text-destructive" : "bg-hc-teal/10 text-hc-accent"}`}
				>
					{error ?? done}
				</p>
			) : null}

			<section className="grid gap-3 rounded-3xl border border-border bg-card p-5 md:grid-cols-3">
				{[
					[
						"1. Before a session",
						`When sign-ups open (${SIGNUP_LEAD_DAYS / 7} weeks before), everyone in a group gets “Keep your spot?”. One tap and they're in. A reminder goes out a week before.`,
					],
					[
						"2. When it starts",
						"Anyone who didn't keep their spot moves to Past members. The group's chat, resources and history all stay.",
					],
					[
						"3. During the session",
						"Joining stays open every week. Leaders can invite past members back with one button.",
					],
				].map(([t, d]) => (
					<div key={t}>
						<p className="font-bold font-heading">{t}</p>
						<p className="text-muted-foreground text-sm">{d}</p>
					</div>
				))}
			</section>

			{canManage && !has2027 ? (
				<form
					action={addSuggestedSessionsFormAction}
					className="flex flex-col gap-3 rounded-3xl bg-hc-teal-dark p-5 text-white sm:flex-row sm:items-center"
				>
					<CalendarRange className="size-8 shrink-0" aria-hidden />
					<div className="flex-1">
						<p className="font-bold font-heading text-lg">
							Add the 2027 small group calendar
						</p>
						<p className="text-sm text-white/85">
							{SUGGESTED_2027.map(
								(s) =>
									`${s.name.replace(" Groups", "")} ${sessionRangeLabel(s)}`,
							).join(" · ")}
						</p>
					</div>
					<button
						type="submit"
						className="inline-flex h-11 items-center rounded-full bg-white px-5 font-bold font-heading text-hc-teal-dark"
					>
						Add all four
					</button>
				</form>
			) : null}

			{upcoming.length === 0 ? (
				<p className="rounded-3xl border border-border bg-card p-8 text-center text-muted-foreground">
					No sessions coming up yet.
				</p>
			) : (
				<ul className="flex flex-col gap-3">
					{upcoming.map((s) => {
						const st = STATUS[s.status];
						return (
							<li
								key={s.id}
								className="rounded-3xl border border-border bg-card p-5"
							>
								<div className="flex flex-wrap items-start justify-between gap-3">
									<div>
										<p className="flex flex-wrap items-center gap-2">
											<span className="font-bold font-heading text-xl">
												{s.name}
											</span>
											<span
												className={`rounded-full px-2.5 py-0.5 font-semibold text-xs ${st.cls}`}
											>
												{st.label}
											</span>
										</p>
										<p className="text-muted-foreground">
											{sessionRangeLabel(s, thisYear)} · {s.weeks} weeks · “Keep
											your spot” from {dayLabel(signupsOpenOn(s))}
										</p>
									</div>
									<dl className="flex gap-5 text-center">
										{[
											["Groups", s.groupCount],
											["Spots kept", s.keptCount],
											["Meetings", s.meetingCount],
										].map(([l, n]) => (
											<div key={l as string}>
												<dt className="text-muted-foreground text-xs">{l}</dt>
												<dd className="font-bold font-heading text-2xl tabular-nums">
													{n}
												</dd>
											</div>
										))}
									</dl>
								</div>
								<div className="mt-4 flex flex-wrap gap-2">
									{canEditAll && s.groupCount > 0 ? (
										<form action={addSessionMeetingsForAllFormAction}>
											<input type="hidden" name="sessionId" value={s.id} />
											<Button type="submit" variant="outline">
												<CalendarPlus className="size-4" aria-hidden /> Add
												weekly meetings to every group
											</Button>
										</form>
									) : null}
									<Button asChild variant="outline">
										<a href={`/groups?session=${s.id}`}>See its groups</a>
									</Button>
								</div>
								{canManage ? (
									<details className="mt-4">
										<summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-hc-accent">
											Change dates
										</summary>
										<form
											action={saveSessionFormAction}
											className="mt-3 flex flex-col gap-3"
										>
											<input type="hidden" name="id" value={s.id} />
											<SessionFields s={s} />
											<div className="flex flex-wrap gap-2">
												<Button type="submit">Save</Button>
											</div>
										</form>
										<form action={deleteSessionFormAction} className="mt-3">
											<input type="hidden" name="sessionId" value={s.id} />
											<Button
												type="submit"
												variant="ghost"
												className="text-destructive"
											>
												<Trash2 className="size-4" aria-hidden /> Delete this
												session
											</Button>
										</form>
									</details>
								) : null}
							</li>
						);
					})}
				</ul>
			)}

			{canManage ? (
				<section className="rounded-3xl border border-border bg-card p-5">
					<h2 className="mb-3 font-bold font-heading text-lg">Add a session</h2>
					<form action={saveSessionFormAction} className="flex flex-col gap-3">
						<SessionFields />
						<div>
							<Button type="submit">Add session</Button>
						</div>
					</form>
				</section>
			) : null}

			{finished.length > 0 ? (
				<section>
					<h2 className="mb-2 font-bold font-heading text-lg">Finished</h2>
					<ul className="flex flex-col divide-y divide-border rounded-3xl border border-border bg-card">
						{finished
							.slice()
							.reverse()
							.map((s) => (
								<li
									key={s.id}
									className="flex flex-wrap justify-between gap-2 px-5 py-3"
								>
									<span className="font-semibold">{s.name}</span>
									<span className="text-muted-foreground text-sm">
										{sessionRangeLabel(s, thisYear)} · {s.groupCount} groups
									</span>
								</li>
							))}
					</ul>
				</section>
			) : null}
		</main>
	);
}
