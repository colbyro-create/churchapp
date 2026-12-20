// Group event screens shared by the leader app and the members app
// (docs/07 § 39). Server components; forms post to server actions that
// re-check access.

import { CalendarClock, MapPin, Ticket, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import {
	addMeetingsFormAction,
	deleteGroupEventFormAction,
	rsvpFormAction,
	setEventCanceledFormAction,
} from "../event-actions";
import type { GroupEventDetail, GroupEventRow } from "../event-queries";
import { ConfirmSubmit } from "./confirm-submit";
import { AttendanceForm, EventForm } from "./event-forms";
import { selectClass } from "./fields";

const GUEST_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function whenText(startsAt: Date, endsAt: Date, timezone: string) {
	const day = formatInCampusTz(startsAt, timezone, "long").replace(
		/ at .*/,
		"",
	);
	return `${day} · ${formatInCampusTz(startsAt, timezone, "time")}–${formatInCampusTz(endsAt, timezone, "time")}`;
}

const plural = (n: number, one: string, many: string) =>
	`${n} ${n === 1 ? one : many}`;

function cameLine(present: number, visitors: number) {
	return `${present} came${visitors ? ` + ${plural(visitors, "visitor", "visitors")}` : ""}`;
}

function rsvpLine(e: GroupEventRow) {
	if (!e.askRsvp) return null;
	const parts = [`${e.rsvp.yes} yes`];
	if (e.rsvp.maybe) parts.push(`${e.rsvp.maybe} maybe`);
	if (e.rsvp.no) parts.push(`${e.rsvp.no} no`);
	if (e.rsvp.guests) parts.push(`+${plural(e.rsvp.guests, "guest", "guests")}`);
	return parts.join(" · ");
}

export function EventList({
	events,
	base,
	timezone,
	past,
}: {
	events: GroupEventRow[];
	base: string;
	timezone: string;
	past?: boolean;
}) {
	if (events.length === 0) {
		return (
			<p className="text-muted-foreground text-sm">
				{past ? "No past events yet." : "Nothing planned yet."}
			</p>
		);
	}
	return (
		<ul className="flex flex-col divide-y divide-border">
			{events.map((e) => (
				<li key={e.id}>
					<Link
						href={`${base}/events/${e.id}`}
						className="flex items-center gap-3 py-2.5 hover:opacity-80"
					>
						<span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-hc-teal/15 leading-none">
							<span className="font-bold text-[10px] text-hc-teal-dark uppercase tracking-widest dark:text-hc-teal">
								{e.startsAt.toLocaleString("en-US", {
									month: "short",
									timeZone: timezone,
								})}
							</span>
							<span className="font-extrabold font-heading text-lg">
								{e.startsAt.toLocaleString("en-US", {
									day: "numeric",
									timeZone: timezone,
								})}
							</span>
						</span>
						<span className="min-w-0 flex-1">
							<span
								className={`block truncate font-semibold ${e.canceled ? "line-through opacity-60" : ""}`}
							>
								{e.name}
							</span>
							<span className="block truncate text-muted-foreground text-xs">
								{formatInCampusTz(e.startsAt, timezone, "time")}
								{e.canceled
									? " · Canceled"
									: past
										? e.present === null
											? " · Attendance not taken"
											: ` · ${cameLine(e.present, e.visitorCount)}`
										: rsvpLine(e)
											? ` · ${rsvpLine(e)}`
											: ""}
							</span>
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}

/** "Add the next N meetings" from the group's schedule. */
export function AddMeetingsForm({
	groupId,
	app,
	scheduleText,
}: {
	groupId: string;
	app: "groups" | "my";
	scheduleText: string | null;
}) {
	return (
		<form
			action={addMeetingsFormAction}
			className="flex flex-wrap items-center gap-2 text-sm"
		>
			<input type="hidden" name="groupId" value={groupId} />
			<input type="hidden" name="app" value={app} />
			<span>Add the next</span>
			<select
				name="count"
				defaultValue="4"
				className={selectClass.replace("w-full", "w-20")}
				aria-label="How many meetings"
			>
				{[1, 2, 4, 6, 8, 12].map((n) => (
					<option key={n} value={n}>
						{n}
					</option>
				))}
			</select>
			<span>
				meetings
				{scheduleText ? ` (${scheduleText.replace(/^Meets /, "")})` : ""}
			</span>
			<Button type="submit" size="sm" variant="outline">
				Add
			</Button>
		</form>
	);
}

const RESPONSES = [
	["yes", "Yes"],
	["maybe", "Maybe"],
	["no", "No"],
] as const;

function RsvpPanel({ e }: { e: GroupEventDetail }) {
	return (
		<ul className="flex flex-col divide-y divide-border">
			{e.mine.map((p) => (
				<li key={p.personId} className="flex flex-col gap-2 py-3">
					<span className="font-medium">
						{p.isSelf ? "You" : p.name}
						{p.response ? (
							<span className="ml-2 font-normal text-muted-foreground text-sm">
								said {p.response}
								{p.guests ? ` (+${p.guests})` : ""}
							</span>
						) : null}
					</span>
					<form
						action={rsvpFormAction}
						className="flex flex-wrap items-center gap-2"
					>
						<input type="hidden" name="groupId" value={e.groupId} />
						<input type="hidden" name="eventId" value={e.id} />
						<input type="hidden" name="personId" value={p.personId} />
						{e.allowGuests ? (
							<label className="flex items-center gap-1 text-sm">
								Guests
								<select
									name="guests"
									defaultValue={p.guests}
									className={selectClass.replace("w-full", "w-16")}
								>
									{GUEST_CHOICES.map((n) => (
										<option key={n} value={n}>
											{n}
										</option>
									))}
								</select>
							</label>
						) : null}
						{RESPONSES.map(([value, label]) => (
							<Button
								key={value}
								type="submit"
								size="sm"
								name="response"
								value={value}
								variant={p.response === value ? "default" : "outline"}
							>
								{label}
							</Button>
						))}
					</form>
				</li>
			))}
		</ul>
	);
}

const card = "flex flex-col gap-3 rounded-3xl border border-border bg-card p-5";

export function EventDetailView({
	e,
	app,
	now,
	msg,
	connections,
	invite,
}: {
	e: GroupEventDetail;
	app: "groups" | "my";
	now: Date;
	msg?: string;
	/** Leader app: Connections + Invite sections (docs/07 § 112). */
	connections?: ReactNode;
	/** Members app: an Invite a friend button. */
	invite?: ReactNode;
}) {
	const base =
		app === "my" ? `/my/groups/${e.groupId}` : `/groups/${e.groupId}`;
	const started = e.startsAt <= now;
	const canRsvp = e.askRsvp && !e.canceled && !started && e.mine.length > 0;
	const cardCls = app === "my" ? "hc-card flex flex-col gap-3 p-5" : card;
	const tzKey = (d: Date) =>
		d.toLocaleDateString("en-CA", { timeZone: e.timezone });
	const tzTime = (d: Date) =>
		d.toLocaleTimeString("en-GB", {
			timeZone: e.timezone,
			hour: "2-digit",
			minute: "2-digit",
		});
	return (
		<div className="flex flex-col gap-5">
			<BackLink href={`${base}/events`}>{e.groupName} events</BackLink>
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			<article className={cardCls}>
				{e.canceled ? (
					<p className="rounded-xl bg-destructive/10 p-2 font-semibold text-destructive text-sm">
						This event was canceled.
					</p>
				) : null}
				<h1 className="font-extrabold font-heading text-2xl leading-tight">
					{e.name}
				</h1>
				<p className="flex items-center gap-2 text-sm">
					<CalendarClock
						className="size-4 shrink-0 text-hc-accent"
						aria-label="When"
					/>
					{whenText(e.startsAt, e.endsAt, e.timezone)}
				</p>
				{e.location ? (
					<p className="flex items-center gap-2 text-sm">
						<MapPin
							className="size-4 shrink-0 text-hc-accent"
							aria-label="Where"
						/>
						{e.location}
					</p>
				) : null}
				{e.present !== null || e.askRsvp ? (
					<p className="flex items-center gap-2 text-sm">
						<Users
							className="size-4 shrink-0 text-hc-accent"
							aria-label={e.present !== null ? "Attendance" : "RSVPs"}
						/>
						{e.present !== null
							? cameLine(e.present, e.visitorCount)
							: rsvpLine(e)}
					</p>
				) : null}
				{e.description ? (
					<p className="whitespace-pre-wrap border-border border-t pt-3 text-sm">
						{e.description}
					</p>
				) : null}
			</article>

			{canRsvp ? (
				<section className={cardCls}>
					<h2 className="font-extrabold font-heading text-lg">
						Are you coming?
					</h2>
					{e.outsider ? (
						<p className="text-muted-foreground text-sm">
							You&rsquo;re invited — you don&rsquo;t need to be in {e.groupName}{" "}
							to come.
						</p>
					) : null}
					<RsvpPanel e={e} />
				</section>
			) : null}

			{app === "my" && e.registrationId && !e.canceled ? (
				<Link
					href={`/my/signups/${e.registrationId}`}
					className={`${cardCls} flex-row! items-center gap-3 transition hover:bg-hc-teal/10`}
				>
					<Ticket className="size-6 shrink-0 text-hc-accent" aria-hidden />
					<span className="flex min-w-0 flex-1 flex-col">
						<span className="font-bold font-heading text-lg">Register</span>
						<span className="text-muted-foreground text-sm">
							This event takes sign-ups.
						</span>
					</span>
				</Link>
			) : null}

			{invite}
			{connections}

			{e.canLead ? (
				<>
					<section className={cardCls}>
						<h2 className="font-extrabold font-heading text-lg">
							{started ? "Attendance" : "Who's coming"}
						</h2>
						{started ? (
							<>
								{e.attendanceTaken ? (
									<p className="text-muted-foreground text-xs">
										Taken — {cameLine(e.present ?? 0, e.visitorCount)}. You can
										change it.
									</p>
								) : (
									<p className="text-muted-foreground text-xs">
										Tick everyone who came. People who said yes are ticked to
										start.
									</p>
								)}
								<AttendanceForm
									eventId={e.id}
									people={e.people}
									visitorCount={e.visitorCount}
									hiddenChildren={e.hiddenChildren}
								/>
							</>
						) : (
							<ul className="flex flex-col divide-y divide-border text-sm">
								{[
									...e.people,
									...e.outsiders.map((o) => ({
										...o,
										name: `${o.name} (invited)`,
									})),
								].map((p) => (
									<li
										key={p.personId}
										className="flex justify-between gap-3 py-2"
									>
										<span>{p.name}</span>
										<span className="text-muted-foreground">
											{p.response
												? `${p.response}${p.guests ? ` (+${p.guests})` : ""}`
												: "No answer"}
										</span>
									</li>
								))}
							</ul>
						)}
					</section>
					<details className={cardCls}>
						<summary className="cursor-pointer font-extrabold font-heading text-lg">
							Edit event
						</summary>
						<EventForm
							groupId={e.groupId}
							app={app}
							v={{
								id: e.id,
								name: e.name,
								description: e.description ?? "",
								date: tzKey(e.startsAt),
								start: tzTime(e.startsAt),
								end: tzTime(e.endsAt),
								location: e.location ?? "",
								askRsvp: e.askRsvp,
								allowGuests: e.allowGuests,
								reminderDaysBefore: e.reminderDaysBefore,
							}}
						/>
					</details>
					<div className="flex flex-wrap justify-end gap-2">
						<form action={setEventCanceledFormAction}>
							<input type="hidden" name="groupId" value={e.groupId} />
							<input type="hidden" name="eventId" value={e.id} />
							<input type="hidden" name="app" value={app} />
							<input
								type="hidden"
								name="canceled"
								value={e.canceled ? "false" : "true"}
							/>
							<ConfirmSubmit
								variant="outline"
								message={
									e.canceled
										? "Put this event back on?"
										: "Cancel this event? Members will see it's canceled."
								}
							>
								{e.canceled ? "Un-cancel" : "Cancel event"}
							</ConfirmSubmit>
						</form>
						<form action={deleteGroupEventFormAction}>
							<input type="hidden" name="groupId" value={e.groupId} />
							<input type="hidden" name="eventId" value={e.id} />
							<input type="hidden" name="app" value={app} />
							<ConfirmSubmit
								variant="destructive"
								message="Delete this event and its RSVPs and attendance?"
							>
								Delete
							</ConfirmSubmit>
						</form>
					</div>
				</>
			) : null}
		</div>
	);
}
