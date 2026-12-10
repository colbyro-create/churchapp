import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { siteOrigin } from "@/lib/site-origin";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import { getEventSignups } from "@/modules/registrations/queries";
import { EventDetail } from "@/modules/sharing/components/event-detail";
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
	return (
		<EventDetail
			imageUrl={await signedImageUrl(e.imageKey)}
			e={e}
			timezone={timezone}
			origin={origin}
			signups={signups}
			backHref="/events"
			signupHref={(rid) => `/registrations/${rid}`}
			signedIn={false}
		/>
	);
}
