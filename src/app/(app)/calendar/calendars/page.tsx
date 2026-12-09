import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	createCalendarFormAction,
	setCalendarActiveFormAction,
	setCalendarApprovalFormAction,
	updateCalendarFormAction,
} from "@/modules/calendar/actions";
import { CALENDAR_SWATCHES } from "@/modules/calendar/colors";
import { listCalendars } from "@/modules/calendar/queries";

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

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/calendar"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Calendar
			</Link>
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
			</div>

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
						<div className="mt-2 flex flex-wrap gap-2">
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
