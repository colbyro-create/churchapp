// "Join us Sunday" public page (docs/07 § 111). No sign-in.
import { Baby, CalendarDays, Clock, MapPin, MonitorPlay } from "lucide-react";
import { HcMark } from "@/components/brand/hc-mark";
import { churchLink } from "@/lib/church-links";
import { signedImageUrl } from "@/lib/storage/image-url";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { serviceTime } from "@/modules/congregation/home-rules";
import { YOUTUBE } from "@/modules/media/links";
import type { SundayInvite } from "../sunday";

const DIRECTIONS = `https://maps.apple.com/?q=${encodeURIComponent(`${CHURCH_INFO.address}, TX`)}`;

export async function SundayPage({
	s,
	timezone,
}: {
	s: SundayInvite;
	timezone: string;
}) {
	const art = await signedImageUrl(s.seriesImageKey);
	const plan = churchLink("PLAN_VISIT_URL");
	const day = s.startsAt.toLocaleDateString("en-US", {
		weekday: "long",
		month: "long",
		day: "numeric",
		timeZone: timezone,
	});
	return (
		<main className="flex flex-col gap-6">
			<section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-hc-deep to-hc-teal-dark p-6 text-white sm:p-8">
				<HcMark
					className="-right-6 -bottom-8 absolute h-48 text-white/10"
					title=""
				/>
				<p className="font-bold font-heading text-hc-teal text-sm uppercase tracking-widest">
					You&rsquo;re invited
				</p>
				<h1 className="mt-1 font-extrabold font-heading text-4xl leading-tight tracking-tight sm:text-5xl">
					Join us Sunday
				</h1>
				<p className="mt-3 flex items-center gap-2 font-semibold text-lg">
					<CalendarDays className="size-5" aria-hidden="true" />
					{day}
				</p>
				<p className="flex items-center gap-2 font-semibold text-lg">
					<Clock className="size-5" aria-hidden="true" />
					{serviceTime(s.startsAt, timezone)}
				</p>
				<div className="mt-5 flex flex-wrap gap-2">
					{plan ? (
						<a
							href={plan}
							target="_blank"
							rel="noopener noreferrer"
							className="inline-flex h-12 items-center rounded-full bg-hc-coral px-6 font-semibold text-hc-deep"
						>
							Plan your visit
						</a>
					) : null}
					<a
						href={DIRECTIONS}
						target="_blank"
						rel="noopener noreferrer"
						className="inline-flex h-12 items-center gap-2 rounded-full bg-white/15 px-6 font-semibold text-white hover:bg-white/25"
					>
						<MapPin className="size-5" aria-hidden="true" />
						Directions
					</a>
				</div>
			</section>

			{s.seriesTitle || s.topic ? (
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5 sm:flex-row sm:items-center">
					{art ? (
						// biome-ignore lint/performance/noImgElement: signed storage link
						<img
							src={art}
							alt=""
							className="aspect-video w-full rounded-2xl object-cover sm:w-56"
						/>
					) : null}
					<div className="min-w-0">
						<p className="text-muted-foreground text-sm">This Sunday</p>
						{s.seriesTitle ? (
							<p className="font-extrabold font-heading text-2xl leading-tight">
								{s.seriesTitle}
							</p>
						) : null}
						{s.topic ? <p className="text-lg">{s.topic}</p> : null}
					</div>
				</section>
			) : null}

			<section className="grid gap-4 sm:grid-cols-3">
				<div className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-5">
					<MapPin className="size-6 text-hc-accent" aria-hidden="true" />
					<p className="font-bold">Where</p>
					<p className="text-muted-foreground text-sm">
						{CHURCH_INFO.address}, TX
					</p>
				</div>
				<div className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-5">
					<Baby className="size-6 text-hc-accent" aria-hidden="true" />
					<p className="font-bold">Kids</p>
					<p className="text-muted-foreground text-sm">
						Bring the whole family. We&rsquo;ll help you check your kids in when
						you arrive.
					</p>
				</div>
				<div className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-5">
					<MonitorPlay className="size-6 text-hc-accent" aria-hidden="true" />
					<p className="font-bold">Can&rsquo;t make it?</p>
					<a
						href={YOUTUBE.liveUrl}
						target="_blank"
						rel="noopener noreferrer"
						className="font-semibold text-hc-accent text-sm underline"
					>
						Watch live on YouTube
					</a>
				</div>
			</section>
		</main>
	);
}
