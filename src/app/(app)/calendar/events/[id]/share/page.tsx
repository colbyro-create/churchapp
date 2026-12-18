import { Download, ExternalLink, Globe, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { siteOrigin } from "@/lib/site-origin";
import { getEvent } from "@/modules/calendar/queries";
import { CopyField, ShareLink } from "@/modules/sharing/components/share-link";
import {
	EVENT_IMAGE_FORMATS,
	type EventImageFormat,
} from "@/modules/sharing/event-image";
import { whyNotPublic } from "@/modules/sharing/public";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Share event" };

export default async function ShareEventPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "calendar.view")) notFound();
	const { id } = await params;
	const e = await getEvent(user, id);
	if (!e || e.approvalStatus === "rejected") notFound();
	const why = await whyNotPublic(id);
	const origin = await siteOrigin();
	const link = `${origin}/events/${e.id}`;
	const img = (f: EventImageFormat, download = false) =>
		`/events/${e.id}/image?format=${f}${download ? "&download=1" : ""}`;

	return (
		<main className="flex w-full flex-col gap-5">
			<BackLink href={`/calendar/events/${e.id}`}>{e.name}</BackLink>
			<h1 className="font-extrabold font-heading text-2xl">Share</h1>

			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				{why ? (
					<>
						<h2 className="flex items-center gap-2 font-bold font-heading">
							<Lock
								className="size-5 text-muted-foreground"
								aria-hidden="true"
							/>
							Not public yet
						</h2>
						<p className="text-sm">{why}</p>
						<p className="text-muted-foreground text-sm">
							You can still download the pictures below and post them.
						</p>
					</>
				) : (
					<>
						<h2 className="flex items-center gap-2 font-bold font-heading">
							<Globe className="size-5 text-hc-teal" aria-hidden="true" />
							Public page
						</h2>
						<p className="text-muted-foreground text-sm">
							Anyone with this link can see the event — no sign-in needed. When
							you paste it into a text or Facebook, the square picture shows
							with it.
							{e.visibility === "link"
								? " It's Link only, so it isn't listed in the members app, website or feeds."
								: ""}
						</p>
						<CopyField value={link} label="Public event link" />
						<div className="flex flex-wrap gap-2">
							<ShareLink url={link} title={e.name} />
							<Button asChild variant="outline">
								<a href={link} target="_blank" rel="noopener noreferrer">
									<ExternalLink className="size-4" aria-hidden="true" /> Open
									public page
								</a>
							</Button>
						</div>
					</>
				)}
			</section>

			<section className="flex flex-col gap-3">
				<h2 className="font-bold font-heading">Pictures for social media</h2>
				<div className="grid gap-4 sm:grid-cols-[3fr_2fr]">
					{(["square", "story"] as const).map((f) => (
						<figure key={f} className="flex flex-col gap-2">
							{/* biome-ignore lint/performance/noImgElement: generated PNG from our own route. */}
							<img
								src={img(f)}
								alt={`${e.name} — ${EVENT_IMAGE_FORMATS[f].label}`}
								width={EVENT_IMAGE_FORMATS[f].width}
								height={EVENT_IMAGE_FORMATS[f].height}
								loading="lazy"
								className="h-auto w-full rounded-2xl border border-border bg-hc-deep"
							/>
							<figcaption className="flex items-center justify-between gap-2 text-sm">
								<span>{EVENT_IMAGE_FORMATS[f].label}</span>
								<Button asChild variant="outline">
									<a href={img(f, true)} download>
										<Download className="size-4" aria-hidden="true" /> Save
									</a>
								</Button>
							</figcaption>
						</figure>
					))}
				</div>
				<p className="text-muted-foreground text-xs">
					For a whole month, use{" "}
					<Link href="/calendar/share" className="underline">
						Calendar → Share
					</Link>
					.
				</p>
			</section>
		</main>
	);
}
