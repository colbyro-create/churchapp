import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { SignupDetail } from "@/modules/registrations/components/signup-detail";
import { getSignupPage } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign up" };

export default async function MySignupPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const s = await getSignupPage(user, id);
	if (!s) notFound();
	const { timezone } = await getChurchPlace();
	return (
		<SignupDetail
			imageUrl={await signedImageUrl(s.event.imageKey)}
			s={s}
			timezone={timezone}
			backHref="/my/events"
			backLabel="Events"
			selfHref={`/my/signups/${s.id}`}
			leaderLinks={null}
		/>
	);
}
