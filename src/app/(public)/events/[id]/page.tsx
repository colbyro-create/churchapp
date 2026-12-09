import {
	CalendarDays,
	CalendarPlus,
	Clock,
	MapPin,
	Ticket,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { siteOrigin } from "@/lib/site-origin";
import { inkOn } from "@/modules/calendar/colors";
import { getChurchPlace } from "@/modules/calendar/queries";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { describeTiming } from "@/modules/calendar/timing";
import { getEventSignups } from "@/modules/registrations/queries";
import { ShareLink } from "@/modules/sharing/components/share-link";
import { getPublicEvent } from "@/modules/sharing/public";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { id } = await params;
	const e = await getPublicEvent(id);
	if (!e) return { title: "Event not found", robots: { index: false } };
	const { timezone } = await getChurchPlace();
	const origin = await siteOrigin();
	const when = `${formatInCampusTz(e.startsAt, timezone, "long").replace(/ at .*/, "")} · ${describeTiming(e, timezone)}`;
	const image = `${origin}/events/${e.id}/image?format=square`;
	return {
		title: e.name,
		description: when,
		openGraph: {
			title: e.name,
			description: when,
			url: `${origin}/events/${e.id}`,
			siteName: "Heart City Church",
			images: [{ url: image, width: 1080, height: 1080 }],
			type: "website",
		},
		twitter: { card: "summary_large_image", images: [image] },
	};
}

export default async function PublicEventPage({ params }: Props) {
	const { id } = await params;
	const e = await getPublicEvent(id);
	if (!e) notFound();
	const { timezone } = await getChurchPlace();
	const origin = await siteOrigin();
	const signups = e.registrationId ? await getEventSignups(e.id) : null;
	const day = formatInCampusTz(e.startsAt, timezone, "long").replace(
		/ at .*/,
		"",
	);
	const past = (e.endsAt ?? e.startsAt) < new Date();

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<Link
				href="/events"
				className="text-muted-foreground text-sm hover:underline"
			>
				← All events
			</Link>
			<article className="overflow-hidden rounded-3xl bg-hc-sand text-hc-deep shadow-lg">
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
							? signups.spotsLeft === null
								? "Sign in with your Heart City account to sign up yourself and your family."
								: signups.spotsLeft > 0
									? `${signups.spotsLeft} spots left. Sign in with your Heart City account to sign up.`
									: "It's full — sign in to join the waitlist."
							: "Sign-ups aren't open right now."}
					</p>
					{signups.window.open ? (
						<Button asChild className="w-fit">
							<Link href={`/registrations/${signups.id}`}>Sign up</Link>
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
				<ShareLink url={`${origin}/events/${e.id}`} title={e.name} />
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

/** A street address in the location → map it; otherwise (a room name) the church. */
function mapsQuery(location: string | null): string {
	if (location && /\d/.test(location)) return location;
	return `${CHURCH_INFO.address}, TX`;
}
