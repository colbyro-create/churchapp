// "Join us Sunday" — one service, from its invite link (docs/07 § 111).
// Once that Sunday has passed, it shows the next one instead.
import type { Metadata } from "next";
import { getChurchPlace } from "@/modules/calendar/queries";
import { SundayPage } from "@/modules/invites/components/sunday-page";
import { getSundayInvite } from "@/modules/invites/sunday";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Join us Sunday · Heart City Church",
	description: "Come as you are. Sundays at Heart City Church in Angleton, TX.",
};

export default async function PlanSundayPage({
	params,
}: {
	params: Promise<{ planId: string }>;
}) {
	const { planId } = await params;
	const { timezone } = await getChurchPlace();
	const s = await getSundayInvite(planId.slice(0, 64), new Date(), timezone);
	return <SundayPage s={s} timezone={timezone} />;
}
