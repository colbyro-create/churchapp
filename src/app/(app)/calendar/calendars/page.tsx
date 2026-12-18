import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { siteOrigin } from "@/lib/site-origin";
import {
	createCalendarFormAction,
	setCalendarActiveFormAction,
	setCalendarApprovalFormAction,
	setCalendarPublicFormAction,
	updateCalendarFormAction,
} from "@/modules/calendar/actions";
import { CALENDAR_SWATCHES } from "@/modules/calendar/colors";
import { listCalendars } from "@/modules/calendar/queries";
import { CopyField } from "@/modules/sharing/components/share-link";

export const dynamic = "force-dynamic";

function Swatches({ name, selected }: { name: string; selected: string }) {
	return (
		<fieldset className="flex flex-wrap gap-2">
			<legend className="sr-only">Color</legend>
			{CALENDAR_SWATCHES.map((s) => (
				<label key={s.hex} className="cursor-pointer" title={s.name}>
					<input
						type="radio"
						name={name}
						value={s.hex}
						required
						defaultChecked={s.hex === selected.toUpperCase()}
						className="peer sr-only"
					/>
					<span
						className="block size-8 rounded-full ring-2 ring-transparent ring-offset-2 ring-offset-card peer-checked:ring-foreground peer-focus-visible:ring-hc-teal"
						style={{ background: s.hex }}
					/>
					<span className="sr-only">{s.name}</span>
				</label>
			))}
		</fieldset>
	);
}

export default async function CalendarsPage() {
	const user = await getCurrentUser();
	if (!can(user, "calendar.manage")) notFound();
	const calendars = await listCalendars(user, { includeArchived: true });
	const canSetApproval = can(user, "calendar.require_approval");
	const canPublish = can(user, "calendar.publish");
	const origin = await siteOrigin();
	const anyPublic = calendars.some((c) => c.isPublic && c.isActive);

	return (
		<main className="flex w-full flex-col gap-5">
			<BackLink href="/calendar">Calendar</BackLink>
			<div>
				<h1 className="font-bold font-heading text-2xl">Calendars</h1>
				<p className="text-muted-foreground text-sm">
					Each calendar has its own color, like &ldquo;Services&rdquo; or
					&ldquo;Youth&rdquo;. Archiving hides a calendar and its events but
					keeps them. On a calendar that <strong>needs approval</strong>, events
					added by people without manage access wait in{" "}
					<Link href="/calendar/approvals" className="underline">
						Approvals
					</Link>{" "}
					until someone approves them.
				</p>
				<p className="mt-2 text-muted-foreground text-sm">
					<strong>Public</strong> calendars show on the{" "}
					<Link href="/events" className="underline">
						public events page
					</Link>{" "}
					and in a calendar feed people can subscribe to. Each event picks
					Private, Link only or Public; on a public calendar new events start
					Public, otherwise Private. Only approved events go public.
				</p>
			</div>

			{anyPublic ? (
				<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4 text-sm">
					<h2 className="font-semibold">Share with the church</h2>
					<p className="text-muted-foreground">
						Public events page (link it from the website):
					</p>
					<CopyField value={`${origin}/events`} label="Public events page" />
					<p className="text-muted-foreground">
						Calendar feed with every public calendar (subscribe on a phone, or
						add “From URL” in Google Calendar):
					</p>
					<CopyField
						value={`${origin}/feeds/church.ics`}
						label="Calendar feed for all public calendars"
					/>
				</section>
			) : null}

			<form
				action={createCalendarFormAction}
				className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4"
			>
				<label htmlFor="new-cal" className="font-semibold text-sm">
					New calendar
				</label>
				<Input
					id="new-cal"
					name="name"
					required
					maxLength={60}
					placeholder="Calendar name"
				/>
				<Swatches name="color" selected={CALENDAR_SWATCHES[2].hex} />
				<Button type="submit" className="w-fit">
					Add calendar
				</Button>
			</form>

			<ul className="flex flex-col gap-3">
				{calendars.map((c) => (
					<li
						key={c.id}
						className={`rounded-3xl border border-border bg-card p-4 ${c.isActive ? "" : "opacity-70"}`}
					>
						<form
							action={updateCalendarFormAction}
							className="flex flex-col gap-3"
						>
							<input type="hidden" name="id" value={c.id} />
							<div className="flex items-center gap-3">
								<span
									aria-hidden="true"
									className="size-4 shrink-0 rounded-full"
									style={{ background: c.color }}
								/>
								<label htmlFor={`cal-${c.id}`} className="sr-only">
									Name
								</label>
								<Input
									id={`cal-${c.id}`}
									name="name"
									required
									maxLength={60}
									defaultValue={c.name}
									className="flex-1"
								/>
								{c.isPublic ? (
									<span className="shrink-0 rounded-full bg-hc-teal px-2 py-0.5 font-semibold text-hc-deep text-xs">
										Public
									</span>
								) : null}
								{c.requiresApproval ? (
									<span className="shrink-0 rounded-full bg-hc-sun px-2 py-0.5 font-semibold text-hc-deep text-xs">
										Needs approval
									</span>
								) : null}
								<span className="shrink-0 text-muted-foreground text-xs">
									{c.eventCount} {c.eventCount === 1 ? "event" : "events"}
								</span>
							</div>
							<Swatches name="color" selected={c.color} />
							<div className="flex gap-2">
								<Button type="submit" size="sm">
									Save
								</Button>
							</div>
						</form>
						{c.isPublic && c.isActive ? (
							<div className="mt-3 flex flex-col gap-1">
								<p className="text-muted-foreground text-xs">
									Feed for just this calendar:
								</p>
								<CopyField
									value={`${origin}/feeds/${c.id}.ics`}
									label={`Calendar feed for ${c.name}`}
								/>
							</div>
						) : null}
						<div className="mt-2 flex flex-wrap gap-2">
							{canPublish && c.isActive ? (
								<form action={setCalendarPublicFormAction}>
									<input type="hidden" name="id" value={c.id} />
									<input
										type="hidden"
										name="isPublic"
										value={c.isPublic ? "false" : "true"}
									/>
									<div className="flex flex-wrap items-center gap-3">
										<Button type="submit" size="sm" variant="outline">
											{c.isPublic ? "Make private" : "Make public"}
										</Button>
										<label className="flex items-center gap-2 text-sm">
											<input
												type="checkbox"
												name="alsoUpcoming"
												defaultChecked={c.isPublic}
												className="size-4 accent-[var(--color-hc-teal)]"
											/>
											{c.isPublic
												? "Also make its upcoming public events Private"
												: "Also make its upcoming private events Public"}
										</label>
									</div>
								</form>
							) : null}
							{canSetApproval && c.isActive ? (
								<form action={setCalendarApprovalFormAction}>
									<input type="hidden" name="id" value={c.id} />
									<input
										type="hidden"
										name="requiresApproval"
										value={c.requiresApproval ? "false" : "true"}
									/>
									<Button type="submit" size="sm" variant="outline">
										{c.requiresApproval
											? "Stop requiring approval"
											: "Require approval"}
									</Button>
								</form>
							) : null}
							<form action={setCalendarActiveFormAction}>
								<input type="hidden" name="id" value={c.id} />
								<input
									type="hidden"
									name="isActive"
									value={c.isActive ? "false" : "true"}
								/>
								<Button type="submit" size="sm" variant="outline">
									{c.isActive ? "Archive" : "Restore"}
								</Button>
							</form>
						</div>
					</li>
				))}
			</ul>
		</main>
	);
}
