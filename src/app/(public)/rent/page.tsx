// Public facility request form (docs/07 § 52): anyone asks to use the
// church building — no sign-in. Staff approve it in the leader app, which
// puts it on the church calendar.

import type { Metadata } from "next";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { FacilityRequestForm } from "@/modules/facility/components/request-form";
import { listBookableRooms } from "@/modules/facility/queries";
import { churchTodayKey } from "@/modules/groups/queries";

export const metadata: Metadata = {
	title: "Use our building · Heart City Church",
	description:
		"Ask to use Heart City Church's building for your event in Angleton, TX.",
};
export const dynamic = "force-dynamic";

export default async function RentPage() {
	const [rooms, today] = await Promise.all([
		listBookableRooms(),
		churchTodayKey(),
	]);
	return (
		<main className="flex flex-col gap-6">
			<header className="flex flex-col gap-2">
				<h1 className="font-extrabold font-heading text-3xl tracking-tight sm:text-4xl">
					Use our <span className="text-hc-coral">building</span>
				</h1>
				<p className="text-muted-foreground">
					Planning a shower, meeting, class or celebration? Tell us about it and
					our staff will get back to you, usually within a few days. Sending
					this form doesn&rsquo;t reserve the space until we confirm by email.
				</p>
				<p className="text-muted-foreground text-sm">
					Heart City Church · {CHURCH_INFO.address}, TX
				</p>
			</header>
			<FacilityRequestForm rooms={rooms} today={today} />
		</main>
	);
}
