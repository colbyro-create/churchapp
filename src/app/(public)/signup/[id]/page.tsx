// Public registration page (docs/07 §§ 55–56). Signed in → the members-app
// version. Otherwise the event page with Register, which offers "Log in"
// or "Continue as guest". Only events the public can see.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth/signed-in";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { RegistrationOverview } from "@/modules/registrations/components/registration-overview";
import { getGuestSignupPage } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Register · Heart City Church" };

export default async function PublicSignupPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	if (await isSignedIn()) redirect(`/my/signups/${id}`);
	const s = await getGuestSignupPage(id);
	if (!s) notFound();
	const [{ timezone }, imageUrl] = await Promise.all([
		getChurchPlace(),
		signedImageUrl(s.event.imageKey),
	]);
	return (
		<main className="flex flex-col gap-4">
			<Link
				href={`/events/${s.event.id}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← Event details
			</Link>
			<RegistrationOverview
				d={{
					...s,
					event: { ...s.event, color: s.event.color },
					opensAt: null,
					closesAt: null,
				}}
				timezone={timezone}
				imageUrl={imageUrl}
				registerHref={`/signup/${s.id}/register`}
			/>
		</main>
	);
}
