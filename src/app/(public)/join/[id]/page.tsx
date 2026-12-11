// Public group page (docs/07 § 55): picture, title, description and when &
// where, then "Log in" or "Continue as guest". Signed in → the members-app
// group page (one tap to join). Public and link-only groups only; never the
// street address or meeting link.

import { CalendarClock, MapPin, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth/signed-in";
import { signedImageUrl } from "@/lib/storage/image-url";
import { GuestJoinForm } from "@/modules/groups/components/guest-join-form";
import { getPublicGroup } from "@/modules/groups/queries";
import { GuestChoice } from "@/modules/guests/components/guest-choice";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Join a group · Heart City Church" };

export default async function JoinGroupPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ guest?: string }>;
}) {
	const { id } = await params;
	const { guest } = await searchParams;
	if (await isSignedIn()) redirect(`/my/groups/${id}`);
	const g = await getPublicGroup(id);
	if (!g) notFound();
	const imageUrl = await signedImageUrl(g.imageKey);
	const closedText =
		g.closedMessage ||
		(!g.enrollment.open && g.enrollment.reason === "full"
			? "This group is full right now."
			: "This group isn't taking new people right now.");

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
						{g.typeName ? (
							<p className="font-bold font-heading text-[#b5452d] text-xs uppercase tracking-widest dark:text-hc-coral">
								{g.typeName}
							</p>
						) : null}
						<h1 className="font-extrabold font-heading text-2xl leading-tight">
							{g.name}
						</h1>
					</div>
					<dl className="flex flex-col gap-1.5 text-sm">
						{g.scheduleText ? (
							<div className="flex items-center gap-2">
								<CalendarClock
									className="size-4 shrink-0 text-hc-accent"
									aria-label="When"
								/>
								<dd>{g.scheduleText}</dd>
							</div>
						) : null}
						{g.locationType === "virtual" ? (
							<div className="flex items-center gap-2">
								<Video
									className="size-4 shrink-0 text-hc-accent"
									aria-label="Where"
								/>
								<dd>{g.location ?? "Online"}</dd>
							</div>
						) : g.location ? (
							<div className="flex items-center gap-2">
								<MapPin
									className="size-4 shrink-0 text-hc-accent"
									aria-label="Where"
								/>
								<dd>{g.location}</dd>
							</div>
						) : null}
					</dl>
					{g.description ? (
						<p className="whitespace-pre-wrap border-border border-t pt-3 text-sm">
							{g.description}
						</p>
					) : null}
				</div>
			</article>

			{!g.enrollment.open ? (
				<p className="rounded-2xl bg-muted p-4 text-sm">{closedText}</p>
			) : guest === "1" ? (
				<section
					id="form"
					className="flex scroll-mt-6 flex-col gap-4 rounded-3xl border border-border bg-card p-5"
				>
					<div className="flex flex-wrap items-baseline justify-between gap-2">
						<h2 className="font-bold font-heading text-lg">Your details</h2>
						<Link
							href={`/sign-in?next=${encodeURIComponent(`/my/groups/${g.id}`)}`}
							className="text-hc-accent text-sm hover:underline"
						>
							Have an account? Log in
						</Link>
					</div>
					<GuestJoinForm groupId={g.id} />
				</section>
			) : (
				<GuestChoice
					loginNext={`/my/groups/${g.id}`}
					guestHref={`/join/${g.id}?guest=1#form`}
					loginText="One tap to join — your info is already there."
					guestText="No account? Just type your name and email."
				/>
			)}
		</main>
	);
}
