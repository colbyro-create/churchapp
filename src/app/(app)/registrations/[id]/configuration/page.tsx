// Configuration → About (docs/07 § 56): the event's picture, description,
// date and place. They belong to the calendar event, so Edit goes there.

import { CalendarDays, ImageIcon, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import { getRegistrationConfig } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "About · Registration" };

function Card(p: {
	title: string;
	edit?: string | null;
	children: React.ReactNode;
}) {
	return (
		<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
			<div className="flex items-center justify-between gap-2">
				<h3 className="font-bold font-heading">{p.title}</h3>
				{p.edit ? (
					<Link
						href={p.edit}
						className="rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-accent"
					>
						Edit
					</Link>
				) : null}
			</div>
			{p.children}
		</section>
	);
}

export default async function AboutPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const r = await getRegistrationConfig(user, id);
	if (!r) notFound();
	const [imageUrl, { timezone }] = await Promise.all([
		signedImageUrl(r.event.imageKey),
		getChurchPlace(),
	]);
	const edit = can(user, "event.update")
		? `/calendar/events/${r.event.id}/edit`
		: null;
	const day = formatInCampusTz(r.event.startsAt, timezone, "long").replace(
		/ at .*/,
		"",
	);

	return (
		<>
			<h2 className="font-bold font-heading text-xl">{r.event.name}</h2>
			<div className="grid gap-4 lg:grid-cols-2">
				<div className="flex flex-col gap-4">
					<Card
						title="Picture"
						edit={
							can(user, "event.update")
								? `/calendar/events/${r.event.id}`
								: null
						}
					>
						{imageUrl ? (
							// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
							<img
								src={imageUrl}
								alt=""
								className="aspect-video w-full rounded-2xl object-cover"
							/>
						) : (
							<p className="flex items-center gap-2 rounded-2xl bg-muted p-4 text-muted-foreground text-sm">
								<ImageIcon className="size-5" aria-hidden /> No picture. Add one
								on the event page — it shows at the top of the sign-up page.
							</p>
						)}
					</Card>
					<Card title="Description" edit={edit}>
						<p className="whitespace-pre-wrap text-sm">
							{r.event.description || (
								<span className="text-muted-foreground">
									Add a description to tell people what this is about.
								</span>
							)}
						</p>
					</Card>
				</div>
				<div className="flex flex-col gap-4">
					<Card title="Dates and times" edit={edit}>
						<p className="flex items-start gap-2 rounded-2xl bg-muted/60 p-3 text-sm">
							<CalendarDays className="mt-0.5 size-4 shrink-0" aria-hidden />
							<span>
								{day}
								<span className="block text-muted-foreground">
									{describeTiming(r.event, timezone)}
								</span>
							</span>
						</p>
					</Card>
					<Card title="Location" edit={edit}>
						<p className="flex items-start gap-2 rounded-2xl bg-muted/60 p-3 text-sm">
							<MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
							{r.event.location || (
								<span className="text-muted-foreground">Not specified</span>
							)}
						</p>
					</Card>
					<Card title="Calendar">
						<p className="text-sm">{r.event.calendar?.name ?? "—"}</p>
					</Card>
				</div>
			</div>
		</>
	);
}
