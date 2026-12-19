// "Join us Sunday" — the next service (docs/07 § 111).
import type { Metadata } from "next";
import { getChurchPlace } from "@/modules/calendar/queries";
import { SundayPage } from "@/modules/invites/components/sunday-page";
import { getSundayInvite } from "@/modules/invites/sunday";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Join us Sunday · Heart City Church",
	description: "Come as you are. Sundays at Heart City Church in Angleton, TX.",
};

export default async function NextSundayPage() {
	const { timezone } = await getChurchPlace();
	const s = await getSundayInvite(null, new Date(), timezone);
	return <SundayPage s={s} timezone={timezone} />;
}
