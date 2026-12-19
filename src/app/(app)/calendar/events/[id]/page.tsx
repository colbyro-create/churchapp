import {
	CalendarDays,
	Clock,
	DoorOpen,
	Hourglass,
	Link2,
	MapPin,
	Pencil,
	Repeat,
	Share2,
	Ticket,
	UserRound,
	XCircle,
} from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrl } from "@/lib/storage/image-url";
import { isStorageConfigured } from "@/lib/storage/s3";
import {
	decideEventFormAction,
	deleteEventFormAction,
} from "@/modules/calendar/actions";
import { inkOn } from "@/modules/calendar/colors";
import { EventImagePicker } from "@/modules/calendar/components/event-image-picker";
import { dayOf } from "@/modules/calendar/grid";
import { getChurchPlace, getEvent } from "@/modules/calendar/queries";
import { describeRule, parseRule } from "@/modules/calendar/recurrence";
import { describeTiming } from "@/modules/calendar/timing";
import {
	ConnectionsIntro,
	EventConnections,
} from "@/modules/connections/components/panels";
import { getEventSignups } from "@/modules/registrations/queries";
import { WINDOW_MESSAGES } from "@/modules/registrations/rules";

export const dynamic = "force-dynamic";

export default async function EventPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "calendar.view")) notFound();
	const { id } = await params;
	const e = await getEvent(user, id);
	if (!e) notFound();
	if (e.servicePlanId) redirect(`/services/${e.servicePlanId}`);
	const { timezone } = await getChurchPlace();
	const month = dayOf(e.startsAt, timezone).slice(0, 7);
	const rule = e.seriesId && e.seriesRule ? parseRule(e.seriesRule) : null;
	const signups = await getEventSignups(e.id, new Date(), {
		includeDrafts: true,
	});
	const canManageSignups = can(user, "registration.manage");
	const imageUrl = await signedImageUrl(e.imageKey);
	const canPicture = can(user, "event.update");

	return (
		<main className="flex w-full flex-col gap-5">
			<BackLink href={`/calendar?month=${month}`}>Calendar</BackLink>
			{e.approvalStatus === "pending" ? (
				<div className="flex flex-col gap-3 rounded-3xl bg-hc-sun p-4 text-hc-deep">
					<p className="flex items-center gap-2 font-semibold">
						<Hourglass className="size-5 shrink-0" aria-hidden="true" />
						Waiting for approval
					</p>
					<p className="text-sm">
						{`${e.calendarName} needs approval. It shows as “Pending” until someone with manage access approves it.`}
					</p>
					{can(user, "event.approve") ? (
						<div className="flex flex-wrap items-start gap-2">
							<form action={decideEventFormAction}>
								<input type="hidden" name="id" value={e.id} />
								<input type="hidden" name="decision" value="approve" />
								<input type="hidden" name="back" value="event" />
								<Button
									type="submit"
									className="bg-hc-deep text-white hover:bg-hc-deep/90"
								>
									Approve{e.seriesId ? " all dates" : ""}
								</Button>
							</form>
							<details>
								<summary className="inline-flex h-11 cursor-pointer items-center rounded-full border border-hc-deep/30 px-4 font-medium text-base">
									Turn down…
								</summary>
								<form
									action={decideEventFormAction}
									className="mt-2 flex flex-col gap-2"
								>
									<input type="hidden" name="id" value={e.id} />
									<input type="hidden" name="decision" value="reject" />
									<input type="hidden" name="back" value="event" />
									<label htmlFor="reject-note" className="text-sm">
										Reason (optional)
									</label>
									<Input
										id="reject-note"
										name="note"
										maxLength={500}
										className="bg-white/60"
									/>
									<Button type="submit" variant="outline" className="w-fit">
										Turn down
									</Button>
								</form>
							</details>
						</div>
					) : null}
				</div>
			) : null}
			{e.approvalStatus === "rejected" ? (
				<div className="flex flex-col gap-1 rounded-3xl bg-hc-coral/20 p-4">
					<p className="flex items-center gap-2 font-semibold">
						<XCircle
							className="size-5 shrink-0 text-hc-coral"
							aria-hidden="true"
						/>
						Turned down{e.decidedBy ? ` by ${e.decidedBy}` : ""}
					</p>
					{e.approvalNote ? (
						<p className="text-sm">&ldquo;{e.approvalNote}&rdquo;</p>
					) : null}
					<p className="text-muted-foreground text-sm">
						It's off the calendar. Edit it to ask again.
					</p>
				</div>
			) : null}
			<article className="overflow-hidden rounded-3xl bg-hc-sand text-hc-deep shadow-lg">
				{imageUrl ? (
					// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
					<img
						src={imageUrl}
						alt=""
						className="aspect-video w-full object-cover"
					/>
				) : null}
				<div
					className="px-5 py-4"
					style={{ background: e.color, color: inkOn(e.color) }}
				>
					<p className="font-bold font-heading text-xs uppercase tracking-widest opacity-90">
						{e.calendarName}
					</p>
					<h1 className="mt-1 font-extrabold font-heading text-2xl leading-tight">
						{e.name}
					</h1>
				</div>
				<dl className="flex flex-col gap-3 p-5 text-sm">
					<div className="flex gap-3">
						<dt className="sr-only">Date</dt>
						<CalendarDays
							className="size-5 shrink-0 text-hc-teal-dark"
							aria-hidden="true"
						/>
						<dd>
							{formatInCampusTz(e.startsAt, timezone, "long").replace(
								/ at .*/,
								"",
							)}
						</dd>
					</div>
					<div className="flex gap-3">
						<dt className="sr-only">Time</dt>
						<Clock
							className="size-5 shrink-0 text-hc-teal-dark"
							aria-hidden="true"
						/>
						<dd>{describeTiming(e, timezone)}</dd>
					</div>
					{rule ? (
						<div className="flex gap-3">
							<dt className="sr-only">Repeats</dt>
							<Repeat
								className="size-5 shrink-0 text-hc-teal-dark"
								aria-hidden="true"
							/>
							<dd>{describeRule(rule)}</dd>
						</div>
					) : null}
					{e.resources.length ? (
						<div className="flex gap-3">
							<dt className="sr-only">Rooms &amp; equipment</dt>
							<DoorOpen
								className="size-5 shrink-0 text-hc-teal-dark"
								aria-hidden="true"
							/>
							<dd className="flex flex-wrap gap-1.5">
								{e.resources.map((r) => (
									<Link
										key={r.id}
										href={`/calendar/rooms/${r.id}`}
										className="rounded-full bg-hc-deep/10 px-2.5 py-0.5 font-medium hover:bg-hc-deep/15"
									>
										{r.name}
									</Link>
								))}
							</dd>
						</div>
					) : null}
					{e.location ? (
						<div className="flex gap-3">
							<dt className="sr-only">Location</dt>
							<MapPin
								className="size-5 shrink-0 text-hc-teal-dark"
								aria-hidden="true"
							/>
							<dd>{e.location}</dd>
						</div>
					) : null}
					<div className="flex gap-3">
						<dt className="sr-only">Added by</dt>
						<UserRound
							className="size-5 shrink-0 text-hc-teal-dark"
							aria-hidden="true"
						/>
						<dd className="text-hc-deep/70">Added by {e.createdBy}</dd>
					</div>
					{e.description ? (
						<div className="mt-2 whitespace-pre-wrap border-hc-deep/10 border-t pt-4 text-base">
							{e.description}
						</div>
					) : null}
				</dl>
			</article>
			{canPicture ? (
				<section className="flex flex-col gap-2 rounded-3xl border p-4">
					<h2 className="font-bold font-heading">Event picture</h2>
					{isStorageConfigured() ? (
						<EventImagePicker
							eventId={e.id}
							hasImage={!!e.imageKey}
							repeating={!!e.seriesId}
						/>
					) : (
						<p className="text-muted-foreground text-sm">
							Pictures turn on once file storage is set up. Until then events
							show their usual date-block look.
						</p>
					)}
				</section>
			) : null}
			{signups ? (
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
					<h2 className="flex items-center gap-2 font-bold font-heading">
						<Ticket className="size-5 text-hc-coral" aria-hidden="true" />
						Sign-ups · {signups.name}
					</h2>
					<p className="text-sm">
						{signups.capacity === null
							? `${signups.confirmed} signed up · no limit`
							: `${signups.confirmed} of ${signups.capacity} spots taken · ${signups.spotsLeft} left`}
						{signups.waitlisted ? ` · ${signups.waitlisted} waiting` : ""}
					</p>
					{signups.window.open ? null : (
						<p className="text-muted-foreground text-sm">
							{WINDOW_MESSAGES[signups.window.reason]}
						</p>
					)}
					<div className="flex flex-wrap gap-2">
						<Button asChild>
							<Link href={`/my/signups/${signups.id}`}>
								{signups.window.open ? "Sign up" : "Open sign-up page"}
							</Link>
						</Button>
						{can(user, "registration.view") ? (
							<Button asChild variant="outline">
								<Link href={`/registrations/${signups.id}`}>Registrations</Link>
							</Button>
						) : null}
						{canManageSignups ? (
							<Button asChild variant="outline">
								<Link
									href={`/registrations/${signups.id}/configuration/settings`}
								>
									Settings
								</Link>
							</Button>
						) : null}
					</div>
				</section>
			) : null}
			<div className="flex flex-wrap gap-2">
				<Button asChild variant="outline">
					<a href="#connections">
						<Link2 aria-hidden="true" /> Connections
					</a>
				</Button>
				{e.approvalStatus !== "rejected" ? (
					<Button asChild variant="outline">
						<Link href={`/calendar/events/${e.id}/share`}>
							<Share2 className="size-4" aria-hidden="true" /> Invite &amp;
							share
						</Link>
					</Button>
				) : null}
				{can(user, "event.update") ? (
					<Button asChild>
						<Link href={`/calendar/events/${e.id}/edit`}>
							<Pencil className="size-4" aria-hidden="true" /> Edit
						</Link>
					</Button>
				) : null}
				{can(user, "event.delete") && !rule ? (
					<form action={deleteEventFormAction}>
						<input type="hidden" name="id" value={e.id} />
						<input type="hidden" name="month" value={month} />
						<Button
							type="submit"
							variant="outline"
							className="text-destructive"
						>
							Delete
						</Button>
					</form>
				) : null}
			</div>
			{can(user, "event.delete") && rule ? (
				<details className="rounded-2xl border border-border bg-card p-4">
					<summary className="cursor-pointer font-medium text-destructive text-sm">
						Delete…
					</summary>
					<form
						action={deleteEventFormAction}
						className="mt-3 flex flex-col gap-2 text-sm"
					>
						<input type="hidden" name="id" value={e.id} />
						<input type="hidden" name="month" value={month} />
						<p className="font-medium">This event repeats. Delete…</p>
						{(
							[
								["one", "This event"],
								["following", "This and following events"],
								["all", "All events"],
							] as const
						).map(([val, text]) => (
							<label key={val} className="flex items-center gap-2">
								<input
									type="radio"
									name="scope"
									value={val}
									defaultChecked={val === "one"}
									className="size-4 accent-[var(--color-hc-teal)]"
								/>
								{text}
							</label>
						))}
						<Button
							type="submit"
							variant="outline"
							className="mt-1 w-fit text-destructive"
						>
							Delete
						</Button>
					</form>
				</details>
			) : null}
			{e.approvalStatus !== "rejected" ? (
				<section
					id="connections"
					className="flex scroll-mt-24 flex-col gap-4"
					aria-labelledby="connections-title"
				>
					<h2
						id="connections-title"
						className="flex items-center gap-2 font-bold font-heading text-2xl"
					>
						<Link2 className="size-6" aria-hidden="true" /> Connections
					</h2>
					<ConnectionsIntro what="event" />
					<EventConnections
						user={user}
						eventId={e.id}
						back={`/calendar/events/${e.id}#connections`}
					/>
				</section>
			) : null}
		</main>
	);
}
