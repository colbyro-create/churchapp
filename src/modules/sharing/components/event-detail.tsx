// One event's detail card + actions (Add to calendar, Share, Directions,
// Sign up). Shared by the public page (/events/[id]) and the congregation
// app (/my/events/[id]); both load the event with `getPublicEvent`.

import {
	CalendarDays,
	CalendarPlus,
	Clock,
	MapPin,
	Ticket,
} from "lucide-react";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { inkOn } from "@/modules/calendar/colors";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { describeTiming } from "@/modules/calendar/timing";
import type { EventSignups } from "@/modules/registrations/queries";
import type { PublicEvent } from "../public";
import { ShareLink } from "./share-link";

export function EventDetail(p: {
	e: PublicEvent;
	timezone: string;
	origin: string;
	signups: EventSignups | null;
	backHref: string;
	signupHref: (registrationId: string) => string;
	/** Signed-in viewers aren't told to sign in. */
	signedIn: boolean;
	/** Signed event picture link (docs/07 § 36). */
	imageUrl?: string | null;
	/** Members app: the "Invite a friend" button in place of Share. */
	invite?: React.ReactNode;
}) {
	const { e, timezone, origin, signups } = p;
	const day = formatInCampusTz(e.startsAt, timezone, "long").replace(
		/ at .*/,
		"",
	);
	const past = (e.endsAt ?? e.startsAt) < new Date();

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<BackLink href={p.backHref}>All events</BackLink>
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
					<p className="font-bold font-heading text-xs uppercase tracking-widest opacity-90">
						{e.calendarName}
					</p>
					<h1 className="mt-1 font-extrabold font-heading text-2xl leading-tight">
						{e.name}
					</h1>
				</div>
				<dl className="flex flex-col gap-3 p-5 text-sm">
					<div className="flex gap-3">
						<dt className="sr-only">Date</dt>
						<CalendarDays
							className="size-5 shrink-0 text-hc-teal-dark"
							aria-hidden="true"
						/>
						<dd>{day}</dd>
					</div>
					<div className="flex gap-3">
						<dt className="sr-only">Time</dt>
						<Clock
							className="size-5 shrink-0 text-hc-teal-dark"
							aria-hidden="true"
						/>
						<dd>{describeTiming(e, timezone)}</dd>
					</div>
					{e.location ? (
						<div className="flex gap-3">
							<dt className="sr-only">Location</dt>
							<MapPin
								className="size-5 shrink-0 text-hc-teal-dark"
								aria-hidden="true"
							/>
							<dd>{e.location}</dd>
						</div>
					) : null}
					{e.description ? (
						<div className="mt-2 whitespace-pre-wrap border-hc-deep/10 border-t pt-4 text-base">
							{e.description}
						</div>
					) : null}
				</dl>
			</article>

			{past ? (
				<p className="text-muted-foreground text-sm">This event has passed.</p>
			) : null}

			{signups && !past ? (
				<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
					<h2 className="flex items-center gap-2 font-bold font-heading">
						<Ticket className="size-5 text-hc-coral" aria-hidden="true" />
						{signups.window.open ? "Sign-ups are open" : "Sign-ups"}
					</h2>
					<p className="text-sm">
						{signups.window.open
							? signupBlurb(signups.spotsLeft, p.signedIn)
							: "Sign-ups aren't open right now."}
					</p>
					{signups.window.open ? (
						<Button asChild className="w-fit">
							<Link href={p.signupHref(signups.id)}>Sign up</Link>
						</Button>
					) : null}
				</section>
			) : null}

			<div className="flex flex-wrap gap-2">
				{!past ? (
					<Button asChild>
						<a href={`/events/${e.id}/ics`}>
							<CalendarPlus className="size-4" aria-hidden="true" /> Add to my
							calendar
						</a>
					</Button>
				) : null}
				{p.invite ?? (
					<ShareLink url={`${origin}/events/${e.id}`} title={e.name} />
				)}
				{!past ? (
					<Button asChild variant="outline">
						<a
							href={`https://maps.apple.com/?q=${encodeURIComponent(mapsQuery(e.location))}`}
							target="_blank"
							rel="noopener noreferrer"
						>
							<MapPin className="size-4" aria-hidden="true" /> Directions
						</a>
					</Button>
				) : null}
			</div>
		</main>
	);
}

function signupBlurb(spotsLeft: number | null, signedIn: boolean): string {
	const how = signedIn
		? "Sign up yourself and your family."
		: "Log in to sign up your family, or continue as a guest.";
	if (spotsLeft === null) return how;
	if (spotsLeft > 0) return `${spotsLeft} spots left. ${how}`;
	return signedIn
		? "It's full — you can join the waitlist."
		: "It's full — you can join the waitlist.";
}

/** A street address in the location → map it; otherwise (a room name) the church. */
function mapsQuery(location: string | null): string {
	if (location && /\d/.test(location)) return location;
	return `${CHURCH_INFO.address}, TX`;
}
