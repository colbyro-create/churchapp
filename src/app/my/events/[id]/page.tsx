import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { siteOrigin } from "@/lib/site-origin";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { getEventSignups } from "@/modules/registrations/queries";
import { EventDetail } from "@/modules/sharing/components/event-detail";
import { getPublicEvent } from "@/modules/sharing/public";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const e = await getPublicEvent((await params).id);
	return { title: e?.name ?? "Event" };
}

// Only events on public calendars — the congregation app never shows
// internal events (docs/07 § 33).
export default async function MyEventPage({ params }: Props) {
	const e = await getPublicEvent((await params).id);
	if (!e) notFound();
	const [{ timezone }, origin, signups] = await Promise.all([
		getChurchPlace(),
		siteOrigin(),
		e.registrationId ? getEventSignups(e.id) : null,
	]);
	return (
		<EventDetail
			imageUrl={await signedImageUrl(e.imageKey)}
			e={e}
			timezone={timezone}
			origin={origin}
			signups={signups}
			backHref="/my/events"
			signupHref={(rid) => `/my/signups/${rid}`}
			signedIn
		/>
	);
}
