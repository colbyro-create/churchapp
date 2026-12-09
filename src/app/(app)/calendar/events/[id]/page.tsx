import {
	CalendarDays,
	Clock,
	MapPin,
	Pencil,
	Repeat,
	UserRound,
} from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { deleteEventFormAction } from "@/modules/calendar/actions";
import { inkOn } from "@/modules/calendar/colors";
import { dayOf } from "@/modules/calendar/grid";
import { getChurchPlace, getEvent } from "@/modules/calendar/queries";
import { describeRule, parseRule } from "@/modules/calendar/recurrence";
import { describeTiming } from "@/modules/calendar/timing";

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

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-5">
			<Link
				href={`/calendar?month=${month}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← Calendar
			</Link>
			<article className="overflow-hidden rounded-3xl bg-hc-sand text-hc-deep shadow-lg">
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
			<div className="flex flex-wrap gap-2">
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
		</main>
	);
}
