// Public event sign-up (docs/07 § 55). Signed in → the members-app sign-up
// (pick yourself / your family, nothing to type). Not signed in → "Log in"
// or "Continue as guest" (type your details). Only events the public sees.

import { CalendarDays, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth/signed-in";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import { GuestChoice } from "@/modules/guests/components/guest-choice";
import { GuestSignupForm } from "@/modules/registrations/components/guest-signup-form";
import { getGuestSignupPage } from "@/modules/registrations/queries";
import { formatCost } from "@/modules/registrations/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign up · Heart City Church" };

export default async function GuestSignupPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ guest?: string }>;
}) {
	const { id } = await params;
	const { guest } = await searchParams;
	if (await isSignedIn()) redirect(`/my/signups/${id}`);
	const s = await getGuestSignupPage(id);
	if (!s) notFound();
	const { timezone } = await getChurchPlace();
	const imageUrl = await signedImageUrl(s.event.imageKey);
	const day = formatInCampusTz(s.event.startsAt, timezone, "long").replace(
		/ at .*/,
		"",
	);
	const full = s.spotsLeft === 0;

	return (
		<main className="flex flex-col gap-5">
			<Link
				href={`/events/${s.event.id}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← Event details
			</Link>
			<article className="overflow-hidden rounded-3xl border border-border bg-card">
				{imageUrl ? (
					// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
					<img
						src={imageUrl}
						alt=""
						className="aspect-video w-full object-cover"
					/>
				) : (
					<span
						aria-hidden
						className="block h-2"
						style={{ background: s.event.color }}
					/>
				)}
				<div className="flex flex-col gap-2 p-5">
					<p className="font-bold font-heading text-hc-accent text-xs uppercase tracking-widest">
						Sign up
					</p>
					<h1 className="font-extrabold font-heading text-2xl leading-tight">
						{s.event.name}
					</h1>
					<p className="flex items-center gap-2 text-sm">
						<CalendarDays className="size-4 text-hc-accent" aria-hidden />
						{day} · {describeTiming(s.event, timezone)}
					</p>
					{s.event.location ? (
						<p className="flex items-center gap-2 text-sm">
							<MapPin className="size-4 text-hc-accent" aria-hidden />
							{s.event.location}
						</p>
					) : null}
					<p className="text-muted-foreground text-sm">
						{s.costCents ? `${formatCost(s.costCents)} · ` : ""}
						{s.spotsLeft === null
							? "Open to everyone"
							: full
								? s.waitlistEnabled
									? "Full — you can join the waitlist"
									: "Full"
								: `${s.spotsLeft} spot${s.spotsLeft === 1 ? "" : "s"} left`}
					</p>
					{s.instructions ? (
						<p className="whitespace-pre-wrap border-border border-t pt-3 text-sm">
							{s.instructions}
						</p>
					) : null}
				</div>
			</article>

			{!s.window.open ? (
				<p className="rounded-2xl bg-muted p-4 text-sm">
					Sign-ups aren&rsquo;t open right now.
				</p>
			) : full && !s.waitlistEnabled ? (
				<p className="rounded-2xl bg-muted p-4 text-sm">
					Sorry — this one is full.
				</p>
			) : guest === "1" ? (
				<section
					id="form"
					className="flex scroll-mt-6 flex-col gap-4 rounded-3xl border border-border bg-card p-5"
				>
					<div className="flex flex-wrap items-baseline justify-between gap-2">
						<h2 className="font-bold font-heading text-lg">Your details</h2>
						<Link
							href={`/sign-in?next=${encodeURIComponent(`/my/signups/${s.id}`)}`}
							className="text-hc-accent text-sm hover:underline"
						>
							Have an account? Log in
						</Link>
					</div>
					<GuestSignupForm
						registrationId={s.id}
						questions={s.questions}
						full={full}
					/>
				</section>
			) : (
				<GuestChoice
					loginNext={`/my/signups/${s.id}`}
					guestHref={`/signup/${s.id}?guest=1#form`}
					loginText="Your info fills in for you. Sign up your family too."
					guestText="No account? Just type your name and email."
				/>
			)}
		</main>
	);
}
