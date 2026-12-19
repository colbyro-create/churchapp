import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PreviewBanner } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { siteOrigin } from "@/lib/site-origin";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import { InviteButton } from "@/modules/invites/components/invite-button";
import { memberInvite } from "@/modules/invites/links";
import { INVITE_KICKER } from "@/modules/invites/rules";
import { getEventSignups } from "@/modules/registrations/queries";
import { EventDetail } from "@/modules/sharing/components/event-detail";
import { getEventPreview, getPublicEvent } from "@/modules/sharing/public";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const e = await getPublicEvent((await params).id);
	return { title: e?.name ?? "Event" };
}

// Public and Link only events (docs/07 § 108). Leaders who can see the
// calendar may also open Private ones, with a banner, to look them over.
export default async function MyEventPage({ params }: Props) {
	const id = (await params).id;
	const user = await getCurrentUser();
	const preview = can(user, "calendar.view") ? await getEventPreview(id) : null;
	const e = preview?.event ?? (await getPublicEvent(id));
	if (!e) notFound();
	const isPrivate = preview?.visibility === "private";
	const [{ timezone }, origin, signups, invite] = await Promise.all([
		getChurchPlace(),
		siteOrigin(),
		e.registrationId ? getEventSignups(e.id) : null,
		isPrivate ? null : memberInvite("event", e.id),
	]);
	const detail = (
		<EventDetail
			imageUrl={await signedImageUrl(e.imageKey)}
			e={e}
			timezone={timezone}
			origin={origin}
			signups={signups}
			backHref="/my/events"
			signupHref={(rid) => `/my/signups/${rid}`}
			signedIn
			invite={
				invite ? (
					<InviteButton
						{...invite}
						title={e.name}
						kicker={INVITE_KICKER.event}
						detail={describeTiming(e, timezone)}
					/>
				) : undefined
			}
		/>
	);
	if (!preview || preview.visibility === "public") return detail;
	return (
		<div className="flex flex-col gap-4">
			<PreviewBanner value={preview.visibility} what="this event" />
			{detail}
		</div>
	);
}
