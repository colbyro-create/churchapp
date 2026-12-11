// One facility request (docs/07 § 52): the details, room clashes, and the
// approve (→ calendar event) / decline forms.

import { AlertTriangle, CalendarCheck, Mail, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace, listCalendars } from "@/modules/calendar/queries";
import { listResources } from "@/modules/calendar/rooms/queries";
import {
	approveFacilityFormAction,
	declineFacilityFormAction,
} from "@/modules/facility/actions";
import { getFacilityRequest } from "@/modules/facility/queries";
import { describeWhen } from "@/modules/facility/rules";

export const metadata: Metadata = { title: "Facility request" };
export const dynamic = "force-dynamic";

const textarea =
	"min-h-20 w-full rounded-xl border border-input bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const select =
	"h-10 w-full rounded-xl border border-input bg-transparent px-3 text-sm shadow-xs";

function Row({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div className="grid gap-0.5 sm:grid-cols-[9rem_1fr]">
			<dt className="text-muted-foreground text-sm">{label}</dt>
			<dd className="whitespace-pre-line text-sm">{children}</dd>
		</div>
	);
}

export default async function FacilityRequestPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "facility.review")) notFound();
	const [{ id }, { msg }] = await Promise.all([params, searchParams]);
	const r = await getFacilityRequest(user, id);
	if (!r) notFound();
	const [calendars, rooms, { timezone }] = await Promise.all([
		listCalendars(user),
		listResources(user),
		getChurchPlace(),
	]);
	const roomName = new Map(rooms.map((x) => [x.id, x.name]));
	const asked = r.resourceIds.map(
		(x) => roomName.get(x) ?? "A room no longer listed",
	);
	const defaultCal =
		calendars.find((c) => /rent|facilit|building/i.test(c.name)) ??
		calendars.find((c) => !c.isPublic) ??
		calendars[0];
	const decider = r.decidedBy
		? `${r.decidedBy.firstName} ${r.decidedBy.lastName}`.trim() ||
			r.decidedBy.email
		: null;

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/calendar/requests"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Facility requests
			</Link>
			<div className="flex flex-col gap-1">
				<p className="font-bold font-heading text-muted-foreground text-xs uppercase tracking-widest">
					{r.status === "pending"
						? "Waiting for a decision"
						: r.status === "approved"
							? "Approved"
							: "Declined"}
				</p>
				<h1 className="font-bold font-heading text-2xl">{r.eventName}</h1>
				<p>{describeWhen(r)}</p>
			</div>
			{msg ? (
				<p
					role="alert"
					className="rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-sm"
				>
					{msg}
				</p>
			) : null}

			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
				<dl className="flex flex-col gap-2.5">
					<Row label="Name">
						{r.name}
						{r.organization ? ` (${r.organization})` : ""}
					</Row>
					<Row label="Contact">
						<span className="flex flex-wrap gap-x-4 gap-y-1">
							<a
								href={`tel:${r.phone}`}
								className="inline-flex items-center gap-1 text-hc-teal-dark underline dark:text-hc-teal"
							>
								<Phone className="size-3.5" aria-hidden="true" />
								{r.phone}
							</a>
							<a
								href={`mailto:${r.email}`}
								className="inline-flex items-center gap-1 text-hc-teal-dark underline dark:text-hc-teal"
							>
								<Mail className="size-3.5" aria-hidden="true" />
								{r.email}
							</a>
						</span>
					</Row>
					{r.description ? (
						<Row label="What it's for">{r.description}</Row>
					) : null}
					{r.expectedCount ? (
						<Row label="Expected people">{r.expectedCount}</Row>
					) : null}
					<Row label="Rooms asked for">
						{asked.length ? asked.join(", ") : "Not sure"}
					</Row>
					{r.notes ? <Row label="Notes">{r.notes}</Row> : null}
					<Row label="Sent">
						{formatInCampusTz(r.createdAt, timezone, "datetime")}
					</Row>
					{decider && r.decidedAt ? (
						<Row label="Decided">
							{decider}, {formatInCampusTz(r.decidedAt, timezone, "datetime")}
						</Row>
					) : null}
					{r.decisionNote ? (
						<Row label="Note to them">{r.decisionNote}</Row>
					) : null}
				</dl>
				{r.event && !r.event.deletedAt ? (
					<Link
						href={`/calendar/events/${r.event.id}`}
						className="inline-flex w-fit items-center gap-1.5 font-semibold text-hc-teal-dark text-sm underline dark:text-hc-teal"
					>
						<CalendarCheck className="size-4" aria-hidden="true" />
						Open the calendar event
					</Link>
				) : null}
			</section>

			{r.status === "pending" ? (
				<>
					{r.conflicts.length ? (
						<div className="flex gap-3 rounded-2xl border border-hc-sun bg-hc-sun/15 p-4 text-sm">
							<AlertTriangle
								className="size-5 shrink-0 text-hc-sun"
								aria-hidden="true"
							/>
							<div>
								<p className="font-semibold">Already booked then:</p>
								<ul className="list-disc pl-5">
									{r.conflicts.map((c) => (
										<li key={c}>{c}</li>
									))}
								</ul>
							</div>
						</div>
					) : null}
					<form
						action={approveFacilityFormAction}
						className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5"
					>
						<input type="hidden" name="id" value={r.id} />
						<h2 className="font-bold font-heading text-lg">Approve</h2>
						<label
							htmlFor="fr-eventName"
							className="flex flex-col gap-1 text-sm"
						>
							Name on the calendar
							<Input
								id="fr-eventName"
								name="eventName"
								defaultValue={r.eventName}
								maxLength={200}
								required
							/>
						</label>
						<label className="flex flex-col gap-1 text-sm">
							Calendar
							<select
								name="calendarId"
								defaultValue={defaultCal?.id}
								className={select}
								required
							>
								{calendars.map((c) => (
									<option key={c.id} value={c.id}>
										{c.name}
										{c.isPublic ? " (public calendar)" : ""}
									</option>
								))}
							</select>
						</label>
						<fieldset className="flex flex-col gap-2 text-sm">
							<legend className="mb-1">Rooms</legend>
							{rooms.map((room) => (
								<label key={room.id} className="flex items-center gap-2">
									<input
										type="checkbox"
										name="resourceId"
										value={room.id}
										defaultChecked={r.resourceIds.includes(room.id)}
										className="size-4"
									/>
									{room.name}
								</label>
							))}
						</fieldset>
						<label className="flex items-start gap-2 text-sm">
							<input
								type="checkbox"
								name="isPublic"
								className="mt-0.5 size-4"
							/>
							<span>
								<span className="font-semibold">
									Show on the public calendar
								</span>
								<span className="block text-muted-foreground">
									Off: only staff and leaders see it. On: it shows on the public
									events page if that calendar is public.
								</span>
							</span>
						</label>
						{r.conflicts.length ? (
							<label className="flex items-center gap-2 text-sm">
								<input
									type="checkbox"
									name="allowConflicts"
									className="size-4"
								/>
								Book anyway, even though a room is taken
							</label>
						) : null}
						<label className="flex flex-col gap-1 text-sm">
							Note to {r.name.split(" ")[0]} (optional — goes in the email)
							<textarea name="note" maxLength={2000} className={textarea} />
						</label>
						<div>
							<Button type="submit">Approve and add to calendar</Button>
						</div>
					</form>
					<details className="rounded-3xl border border-border bg-card p-5">
						<summary className="cursor-pointer font-bold font-heading">
							Decline…
						</summary>
						<form
							action={declineFacilityFormAction}
							className="mt-3 flex flex-col gap-3"
						>
							<input type="hidden" name="id" value={r.id} />
							<label className="flex flex-col gap-1 text-sm">
								Reason (optional — they&rsquo;ll see it in the email)
								<textarea name="note" maxLength={2000} className={textarea} />
							</label>
							<div>
								<Button type="submit" variant="outline">
									Decline request
								</Button>
							</div>
						</form>
					</details>
				</>
			) : null}
		</main>
	);
}
