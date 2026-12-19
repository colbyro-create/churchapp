// Registration → Invite (docs/07 § 111): link + QR code to its sign-up page.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { InviteSection } from "@/modules/invites/components/invite-section";
import { getRegistrationHeader } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invite · Registration" };

export default async function RegistrationInvitePage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.view")) notFound();
	const { id } = await params;
	const [h, { timezone }] = await Promise.all([
		getRegistrationHeader(user, id),
		getChurchPlace(),
	]);
	if (!h) notFound();
	const when = h.startsAt
		? formatInCampusTz(h.startsAt, timezone, h.allDay ? "date" : "datetime")
		: null;
	return (
		<InviteSection
			kind="signup"
			id={h.id}
			title={h.eventName}
			detail={when}
			note={
				h.isPublic
					? "It opens the sign-up page. People without the app can sign up as a guest."
					: "It opens the sign-up page. People need to log in to sign up."
			}
			blocked={
				h.archivedAt
					? "This registration is archived, so it can't be shared."
					: h.draft
						? "This registration is still a Private draft. Publish it (Set up → Publish) as Link only or Public to share it."
						: null
			}
		/>
	);
}
