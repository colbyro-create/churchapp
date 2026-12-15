// Members app — Invite (docs/07 § 50). Several ways to invite a friend,
// each a card: the next big event, a QR code to show in person, a Sunday
// invite, the Plan a Visit form, and the latest message.

import {
	CalendarHeart,
	ChevronRight,
	ClipboardCheck,
	MonitorPlay,
	QrCode,
	Share,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { churchLink } from "@/lib/church-links";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { siteOrigin } from "@/lib/site-origin";
import { signedImageUrls } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { ShareButton } from "@/modules/congregation/components/share-button";
import { buildLibrary, displayTitle } from "@/modules/media/library";
import { getSermons } from "@/modules/media/sermons";
import { isVideoId } from "@/modules/media/youtube";
import { listPublicEvents } from "@/modules/sharing/public";

export const metadata: Metadata = { title: "Invite" };
export const dynamic = "force-dynamic";

const DAY = 24 * 3600 * 1000;
const CARD =
	"hc-card relative flex w-full items-start gap-4 p-5 text-left transition hover:bg-accent";
const ICON = "mt-0.5 size-8 shrink-0";

function Body({
	title,
	text,
	children,
}: {
	title: string;
	text: string;
	children?: ReactNode;
}) {
	return (
		<span className="flex min-w-0 flex-1 flex-col gap-1">
			<span className="font-extrabold font-heading text-xl leading-tight">
				{title}
			</span>
			<span className="text-muted-foreground">{text}</span>
			{children}
		</span>
	);
}

export default async function InvitePage() {
	const now = new Date();
	const [events, sermons, { timezone }, origin] = await Promise.all([
		listPublicEvents(now, new Date(now.getTime() + 60 * DAY), { take: 40 }),
		getSermons(),
		getChurchPlace(),
		siteOrigin(),
	]);
	// The next event worth inviting to: one with a picture, else one taking
	// sign-ups.
	const featured =
		events.find((e) => e.imageKey) ??
		events.find((e) => e.registrationId) ??
		null;
	const [pic] = featured?.imageKey
		? [(await signedImageUrls([featured.imageKey])).get(featured.imageKey)]
		: [null];
	// Newest message, not a livestream replay (docs/07 § 99).
	const latest = buildLibrary(
		sermons.videos.filter((v) => isVideoId(v.id)),
	).latest;
	const planVisit = churchLink("PLAN_VISIT_URL");
	const website = `https://${CHURCH_INFO.website}`;
	const sunday = `Come to church with me! Heart City Church, ${CHURCH_INFO.serviceTimes}, ${CHURCH_INFO.address}, TX.`;

	return (
		<main className="flex flex-col gap-6">
			<header className="flex flex-col gap-3 pt-2 text-center">
				<h1 className="font-extrabold font-heading text-[clamp(2rem,9vw,2.75rem)] leading-[1.05] tracking-tight">
					Someone you know is <span className="text-hc-coral">one invite</span>{" "}
					away.
				</h1>
				<p className="text-lg text-muted-foreground">
					Most people come to church because a friend asked. Pick a way to
					invite someone to Heart City.
				</p>
			</header>

			<ul className="flex flex-col gap-3">
				{featured ? (
					<li>
						<ShareButton
							className={CARD}
							title={featured.name}
							text={`Join me at ${featured.name} at Heart City Church — ${formatInCampusTz(
								featured.startsAt,
								timezone,
								featured.allDay ? "date" : "datetime",
							)}.`}
							url={`${origin}/events/${featured.id}`}
						>
							{pic ? (
								// biome-ignore lint/performance/noImgElement: short-lived signed storage link
								<img
									src={pic}
									alt=""
									className="mt-0.5 size-14 shrink-0 rounded-xl object-cover"
								/>
							) : (
								<CalendarHeart
									className={`${ICON} text-hc-coral`}
									aria-hidden="true"
								/>
							)}
							<Body
								title={featured.name}
								text={`Share the details for ${formatInCampusTz(
									featured.startsAt,
									timezone,
									"date",
								).replace(/, \d{4}/, "")} with a friend.`}
							>
								<span className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-lg bg-hc-teal px-3 py-1.5 font-bold text-sm text-white">
									Coming up
								</span>
							</Body>
						</ShareButton>
					</li>
				) : null}
				<li>
					<Link href="/my/invite/card" className={CARD}>
						<QrCode className={ICON} aria-hidden="true" />
						<Body
							title="Digital invite card"
							text="Show a QR code to anyone you want to invite. They scan it with their phone's camera."
						/>
						<ChevronRight
							className="mt-1 size-5 shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
					</Link>
				</li>
				<li>
					<ShareButton className={CARD} text={sunday} url={website}>
						<Share className={ICON} aria-hidden="true" />
						<Body
							title="Invite to a Sunday"
							text="Send a text or post on social media to invite friends and family to a service."
						/>
					</ShareButton>
				</li>
				{planVisit ? (
					<li>
						<ShareButton
							className={CARD}
							title="Plan a visit to Heart City"
							text="Planning to visit Heart City Church? Let them know you're coming and they'll be ready for you:"
							url={planVisit}
						>
							<ClipboardCheck className={ICON} aria-hidden="true" />
							<Body
								title="Send the Plan a Visit form"
								text="Your friend tells us they're coming, and we'll be ready to welcome them."
							/>
						</ShareButton>
					</li>
				) : null}
				{latest ? (
					<li>
						<ShareButton
							className={CARD}
							title={displayTitle(latest.title)}
							text={`I think you'd like this message from Heart City Church: ${displayTitle(latest.title)}`}
							url={`https://www.youtube.com/watch?v=${latest.id}`}
						>
							<MonitorPlay className={ICON} aria-hidden="true" />
							<Body
								title="Share a message"
								text="Send this week's sermon to someone who'd be encouraged by it."
							/>
						</ShareButton>
					</li>
				) : null}
			</ul>
		</main>
	);
}
