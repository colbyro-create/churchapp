// Set up → Basics (docs/07 §§ 56, 79, 97): the registration's name,
// description and place. Connected to a calendar event, the event's
// picture and dates are shown beside it (changed on the event). Dates are
// the next step; who can see it is on Publish.

import { CalendarDays, CheckCircle2, ImageIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import { AboutForm } from "@/modules/registrations/components/about-form";
import { getRegistrationConfig } from "@/modules/registrations/queries";
import { whenFields } from "@/modules/registrations/when";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "About · Registration" };

export default async function AboutPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ saved?: string; new?: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const { saved, new: isNew } = await searchParams;
	const r = await getRegistrationConfig(user, id);
	if (!r) notFound();
	const { info } = r;
	const [imageUrl, { timezone }] = await Promise.all([
		signedImageUrl(info.imageKey),
		getChurchPlace(),
	]);
	const when = whenFields(
		{ startsAt: r.startsAt, endsAt: r.endsAt, allDay: r.allDay },
		timezone,
	);

	return (
		<>
			{isNew ? (
				<p className="rounded-2xl bg-hc-teal/15 p-3 text-sm">
					It's saved as a <strong>draft</strong> — only leaders can see it. Work
					through the steps, then publish it to the members app on the last
					step.
				</p>
			) : null}
			{saved ? (
				<p
					role="status"
					className="flex items-center gap-2 rounded-2xl bg-hc-teal/15 p-3 text-sm"
				>
					<CheckCircle2 className="size-4" aria-hidden /> Saved.
				</p>
			) : null}
			<div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
				<section className="min-w-0">
					<AboutForm
						parts={["basics"]}
						back={`/registrations/${r.id}/configuration`}
						connectedEvent={r.event ? r.event.name : null}
						initial={{
							id: r.id,
							name: r.name ?? "",
							description: r.description ?? "",
							location: r.location ?? "",
							...when,
							showInApp: r.showInApp,
							guestsAllowed: r.guestsAllowed,
							featured: r.featured,
						}}
					/>
				</section>
				{r.event ? (
					<div className="flex flex-col gap-4">
						<section className="flex flex-col gap-3 rounded-3xl bg-muted/50 p-4">
							<h3 className="font-bold font-heading">
								From the calendar event
							</h3>
							{imageUrl ? (
								// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
								<img
									src={imageUrl}
									alt=""
									className="aspect-video w-full rounded-2xl object-cover"
								/>
							) : (
								<p className="flex items-center gap-2 rounded-2xl bg-muted p-4 text-muted-foreground text-sm">
									<ImageIcon className="size-5" aria-hidden /> No picture. Add
									one on the event page — it shows at the top of the sign-up
									page.
								</p>
							)}
							<p className="flex items-start gap-2 rounded-2xl bg-muted/60 p-3 text-sm">
								<CalendarDays className="mt-0.5 size-4 shrink-0" aria-hidden />
								<span>
									{formatInCampusTz(r.event.startsAt, timezone, "long").replace(
										/ at .*/,
										"",
									)}
									<span className="block text-muted-foreground">
										{describeTiming(r.event, timezone)}
										{r.event.calendar ? ` · ${r.event.calendar.name}` : ""}
									</span>
								</span>
							</p>
							{can(user, "calendar.view") ? (
								<Link
									href={`/calendar/events/${r.event.id}`}
									className="inline-flex h-11 items-center justify-center rounded-full border border-border px-5 font-semibold hover:bg-muted"
								>
									Open the event
								</Link>
							) : null}
						</section>
					</div>
				) : null}
			</div>
		</>
	);
}
