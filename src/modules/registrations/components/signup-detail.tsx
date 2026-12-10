// The sign-up page body (event card, "You're signed up", the form), shared
// by the leader app (/registrations/[id]) and the congregation app
// (/my/signups/[id]). Each page checks access by loading `getSignupPage`.

import {
	CalendarDays,
	Clock,
	DollarSign,
	Hourglass,
	MapPin,
	Settings,
	Ticket,
	Users,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { inkOn } from "@/modules/calendar/colors";
import { describeTiming } from "@/modules/calendar/timing";
import { cancelRegistrantFormAction } from "../actions";
import type { SignupPage } from "../queries";
import { formatCost, WINDOW_MESSAGES } from "../rules";
import { SignupForm } from "./signup-form";

export function SignupDetail(p: {
	s: SignupPage;
	timezone: string;
	backHref: string;
	backLabel: string;
	/** Where Cancel returns to (this page). */
	selfHref: string;
	/** Roster / settings / calendar buttons, for leaders. */
	leaderLinks: { settings: boolean; calendar: boolean } | null;
	/** Signed event picture link (docs/07 § 36). */
	imageUrl?: string | null;
}) {
	const { s, timezone } = p;
	const e = s.event;
	const inIds = new Set(s.mine.map((m) => m.personId));
	const notIn = s.family.filter((m) => !inIds.has(m.id));
	const full = s.spotsLeft === 0 || s.waitlisted > 0;
	const day = formatInCampusTz(e.startsAt, timezone, "long").replace(
		/ at .*/,
		"",
	);
	const back = p.selfHref;

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<Link
				href={p.backHref}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {p.backLabel}
			</Link>

			<article className="overflow-hidden rounded-3xl bg-hc-sand text-hc-deep shadow-lg">
				{p.imageUrl ? (
					// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
					<img
						src={p.imageUrl}
						alt=""
						className="aspect-video w-full object-cover"
					/>
				) : null}
				<div
					className="px-5 py-4"
					style={{ background: e.color, color: inkOn(e.color) }}
				>
					<p className="flex items-center gap-1.5 font-bold font-heading text-xs uppercase tracking-widest opacity-90">
						<Ticket className="size-4" aria-hidden="true" /> Sign up
					</p>
					<h1 className="mt-1 font-extrabold font-heading text-2xl leading-tight">
						{e.name}
					</h1>
				</div>
				<dl className="flex flex-col gap-3 p-5 text-sm">
					<Row icon={CalendarDays} label="Date">
						{day}
					</Row>
					<Row icon={Clock} label="Time">
						{describeTiming(e, timezone)}
					</Row>
					{e.location ? (
						<Row icon={MapPin} label="Location">
							{e.location}
						</Row>
					) : null}
					<Row icon={DollarSign} label="Cost">
						{s.costCents
							? `${formatCost(s.costCents)} per person · pay at the event`
							: "Free"}
					</Row>
					<Row icon={Users} label="Spots">
						{s.capacity === null
							? "No limit"
							: s.spotsLeft
								? `${s.spotsLeft} of ${s.capacity} spots left`
								: s.waitlistEnabled
									? "Full — you can join the waitlist"
									: "Full"}
					</Row>
					{s.closesAt && s.window.open ? (
						<Row icon={Hourglass} label="Closes">
							Sign-ups close{" "}
							{formatInCampusTz(s.closesAt, timezone, "datetime")}
						</Row>
					) : null}
					{s.instructions || e.description ? (
						<div className="mt-2 flex flex-col gap-3 whitespace-pre-wrap border-hc-deep/10 border-t pt-4 text-base">
							{e.description ? <p>{e.description}</p> : null}
							{s.instructions ? (
								<p className="rounded-2xl bg-white/60 p-3 text-sm">
									{s.instructions}
								</p>
							) : null}
						</div>
					) : null}
				</dl>
			</article>

			{s.mine.length ? (
				<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
					<h2 className="font-bold font-heading">You're signed up</h2>
					<ul className="flex flex-col gap-2">
						{s.mine.map((m) => (
							<li
								key={m.registrantId}
								className="flex flex-wrap items-center justify-between gap-2 text-sm"
							>
								<span className="flex items-center gap-2">
									<span className="font-medium">{m.name}</span>
									{m.status === "confirmed" ? (
										<span className="rounded-full bg-hc-teal/15 px-2.5 py-0.5 font-semibold text-hc-teal-dark text-xs dark:text-hc-teal">
											Confirmed
										</span>
									) : (
										<span className="rounded-full bg-hc-sun/40 px-2.5 py-0.5 font-semibold text-xs">
											Waitlist{m.position ? ` · #${m.position} in line` : ""}
										</span>
									)}
								</span>
								<form action={cancelRegistrantFormAction}>
									<input type="hidden" name="id" value={m.registrantId} />
									<input type="hidden" name="back" value={back} />
									<Button
										type="submit"
										variant="outline"
										className="text-destructive"
									>
										Cancel
									</Button>
								</form>
							</li>
						))}
					</ul>
				</section>
			) : null}

			{s.window.open ? (
				notIn.length ? (
					<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
						<h2 className="font-bold font-heading">
							{s.mine.length ? "Add someone else" : "Sign up"}
						</h2>
						{s.capacity !== null && !s.spotsLeft && !s.waitlistEnabled ? (
							<p className="text-muted-foreground text-sm">
								Sorry — it's full.
							</p>
						) : (
							<SignupForm
								registrationId={s.id}
								people={notIn}
								questions={s.questions}
								mode={s.mode}
								full={full}
							/>
						)}
					</section>
				) : s.family.length === 0 ? (
					<p className="rounded-2xl bg-muted p-4 text-muted-foreground text-sm">
						Your account isn't linked to a person record yet, so you can't sign
						up here. Ask the church office to link it.
					</p>
				) : null
			) : (
				<p className="rounded-2xl bg-muted p-4 text-sm">
					{WINDOW_MESSAGES[s.window.reason]}
					{s.window.reason === "not_yet" && s.opensAt
						? ` They open ${formatInCampusTz(s.opensAt, timezone, "datetime")}.`
						: ""}
				</p>
			)}

			{p.leaderLinks ? (
				<div className="flex flex-wrap gap-2">
					<Button asChild variant="outline">
						<Link href={`/registrations/${s.id}/roster`}>
							<Users className="size-4" aria-hidden="true" /> Who's coming (
							{s.confirmed}
							{s.waitlisted ? ` + ${s.waitlisted} waiting` : ""})
						</Link>
					</Button>
					{p.leaderLinks.settings ? (
						<Button asChild variant="outline">
							<Link href={`/registrations/${s.id}/settings`}>
								<Settings className="size-4" aria-hidden="true" /> Settings
							</Link>
						</Button>
					) : null}
					{p.leaderLinks.calendar ? (
						<Button asChild variant="ghost">
							<Link href={`/calendar/events/${e.id}`}>
								<CalendarDays className="size-4" aria-hidden="true" /> On the
								calendar
							</Link>
						</Button>
					) : null}
				</div>
			) : null}
		</main>
	);
}

function Row(p: {
	icon: typeof Clock;
	label: string;
	children: React.ReactNode;
}) {
	const Icon = p.icon;
	return (
		<div className="flex gap-3">
			<dt className="sr-only">{p.label}</dt>
			<Icon className="size-5 shrink-0 text-hc-teal-dark" aria-hidden="true" />
			<dd>{p.children}</dd>
		</div>
	);
}
