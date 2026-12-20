// A shared group event, signed out (docs/07 § 112): picture, name, when,
// how many are coming, then "Log in" or "Continue as guest" to RSVP.
// Public and Link only groups only. The place shows after they answer.

import { CalendarClock, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth/signed-in";
import { signedImageUrl } from "@/lib/storage/image-url";
import { whenText } from "@/modules/groups/components/event-views";
import { GuestRsvpForm } from "@/modules/groups/components/guest-rsvp-form";
import { getPublicGroupEvent } from "@/modules/groups/event-queries";
import { GuestChoice } from "@/modules/guests/components/guest-choice";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "You're invited · Heart City Church",
};

export default async function PublicGroupEventPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ guest?: string }>;
}) {
	const { id } = await params;
	const { guest } = await searchParams;
	if (await isSignedIn()) redirect(`/my/group-events/${id}`);
	const e = await getPublicGroupEvent(id);
	if (!e) notFound();
	const imageUrl = await signedImageUrl(e.imageKey);
	const over = e.endsAt <= new Date();
	const started = e.startsAt <= new Date();
	const next = `/my/group-events/${e.id}`;

	return (
		<main className="flex flex-col gap-5">
			<article className="overflow-hidden rounded-3xl border border-border bg-card">
				{imageUrl ? (
					// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
					<img
						src={imageUrl}
						alt=""
						className="aspect-video w-full object-cover"
					/>
				) : (
					<span aria-hidden className="block h-2 bg-hc-coral" />
				)}
				<div className="flex flex-col gap-3 p-5">
					<div>
						<p className="font-bold font-heading text-[#b5452d] text-xs uppercase tracking-widest dark:text-hc-coral">
							{e.groupName}
						</p>
						<h1 className="font-extrabold font-heading text-2xl leading-tight">
							{e.name}
						</h1>
					</div>
					{e.canceled ? (
						<p className="rounded-xl bg-destructive/10 p-2 font-semibold text-destructive text-sm">
							This event was canceled.
						</p>
					) : null}
					<dl className="flex flex-col gap-1.5 text-sm">
						<div className="flex items-center gap-2">
							<CalendarClock
								className="size-4 shrink-0 text-hc-accent"
								aria-label="When"
							/>
							<dd>{whenText(e.startsAt, e.endsAt, e.timezone)}</dd>
						</div>
						{e.askRsvp && e.yes > 0 ? (
							<div className="flex items-center gap-2">
								<Users
									className="size-4 shrink-0 text-hc-accent"
									aria-label="Coming"
								/>
								<dd>
									{e.yes === 1 ? "1 person coming" : `${e.yes} people coming`}
								</dd>
							</div>
						) : null}
					</dl>
					{e.description ? (
						<p className="whitespace-pre-wrap border-border border-t pt-3 text-sm">
							{e.description}
						</p>
					) : null}
				</div>
			</article>

			{e.canceled || over ? null : !e.askRsvp || started ? (
				<p className="rounded-2xl bg-muted p-4 text-sm">
					{started
						? "This event has started."
						: "Just come! Log in to see where it is, or ask the person who sent you the link."}
				</p>
			) : guest === "1" ? (
				<section
					id="form"
					className="flex scroll-mt-6 flex-col gap-4 rounded-3xl border border-border bg-card p-5"
				>
					<div className="flex flex-wrap items-baseline justify-between gap-2">
						<h2 className="font-bold font-heading text-lg">Your details</h2>
						<Link
							href={`/sign-in?next=${encodeURIComponent(next)}`}
							className="text-hc-accent text-sm hover:underline"
						>
							Have an account? Log in
						</Link>
					</div>
					<GuestRsvpForm eventId={e.id} allowGuests={e.allowGuests} />
				</section>
			) : (
				<GuestChoice
					loginNext={next}
					guestHref={`/group-events/${e.id}?guest=1#form`}
					loginText="One tap to answer — your info is already there."
					guestText="No account? Just type your name and email."
				/>
			)}
			<p className="text-muted-foreground text-xs">
				You can also{" "}
				<Link href={`/join/${e.groupId}`} className="underline">
					see the group
				</Link>
				.
			</p>
		</main>
	);
}
