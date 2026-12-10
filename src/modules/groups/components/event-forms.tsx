"use client";

// Group event forms (docs/07 § 39): new/edit event, event defaults
// (Settings), and taking attendance. Used in both apps.

import { Check } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	type EventFormState,
	saveAttendanceFormAction,
	saveEventDefaultsFormAction,
	saveGroupEventFormAction,
} from "../event-actions";
import { REMINDER_CHOICES } from "../schema";
import { areaClass, checkClass, Field, selectClass } from "./fields";

function Alert({ text }: { text?: string }) {
	if (!text) return null;
	return (
		<p
			role="alert"
			className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
		>
			{text}
		</p>
	);
}

function Saved({ state }: { state: EventFormState }) {
	if (!state.saved || state.error) return null;
	return (
		<span
			key={state.saved}
			role="status"
			className="flex items-center gap-1 text-hc-teal-dark text-sm dark:text-hc-teal"
		>
			<Check className="size-4" aria-hidden /> Saved
		</span>
	);
}

function ReminderField({ days }: { days: number | null }) {
	return (
		<div className="flex flex-wrap items-center gap-2 text-sm">
			<label className="flex items-center gap-2">
				<input
					type="checkbox"
					name="reminderOn"
					defaultChecked={days !== null}
					className={checkClass}
				/>
				Email a reminder
			</label>
			<select
				name="reminderDaysBefore"
				defaultValue={String(days ?? 3)}
				className={selectClass.replace("w-full", "w-40")}
				aria-label="How many days before"
			>
				{REMINDER_CHOICES.map((d) => (
					<option key={d} value={d}>
						{d === 1 ? "1 day before" : `${d} days before`}
					</option>
				))}
			</select>
		</div>
	);
}

function RsvpFields({ ask, guests }: { ask: boolean; guests: boolean }) {
	return (
		<div className="flex flex-col gap-2 text-sm">
			<label className="flex items-center gap-2">
				<input
					type="checkbox"
					name="askRsvp"
					defaultChecked={ask}
					className={checkClass}
				/>
				Ask for RSVPs (Yes / Maybe / No)
			</label>
			<label className="ml-6 flex items-start gap-2">
				<input
					type="checkbox"
					name="allowGuests"
					defaultChecked={guests}
					className={`${checkClass} mt-0.5`}
				/>
				<span>
					Let people bring guests
					<span className="block text-muted-foreground text-xs">
						For “Yes” and “Maybe” answers.
					</span>
				</span>
			</label>
		</div>
	);
}

export type EventValues = {
	id?: string;
	name: string;
	description: string;
	date: string;
	start: string;
	end: string;
	location: string;
	askRsvp: boolean;
	allowGuests: boolean;
	reminderDaysBefore: number | null;
};

export function EventForm({
	groupId,
	app,
	v,
}: {
	groupId: string;
	app: "groups" | "my";
	v: EventValues;
}) {
	const [state, action, pending] = useActionState<EventFormState, FormData>(
		saveGroupEventFormAction,
		{ attempt: 0 },
	);
	return (
		<form action={action} className="flex flex-col gap-4">
			<input type="hidden" name="groupId" value={groupId} />
			<input type="hidden" name="app" value={app} />
			{v.id ? <input type="hidden" name="id" value={v.id} /> : null}
			<Alert text={state.error} />
			<Field id="ev-name" label="Name">
				<Input
					id="ev-name"
					name="name"
					required
					maxLength={120}
					defaultValue={v.name}
					aria-invalid={state.field === "name"}
				/>
			</Field>
			<div className="grid gap-3 sm:grid-cols-3">
				<Field id="ev-date" label="Date">
					<Input
						id="ev-date"
						name="date"
						type="date"
						required
						defaultValue={v.date}
						aria-invalid={state.field === "date"}
					/>
				</Field>
				<Field id="ev-start" label="Starts">
					<Input
						id="ev-start"
						name="start"
						type="time"
						required
						defaultValue={v.start}
						aria-invalid={state.field === "start"}
					/>
				</Field>
				<Field id="ev-end" label="Ends">
					<Input
						id="ev-end"
						name="end"
						type="time"
						required
						defaultValue={v.end}
						aria-invalid={state.field === "end"}
					/>
				</Field>
			</div>
			<Field id="ev-where" label="Where (optional)">
				<Input
					id="ev-where"
					name="location"
					maxLength={200}
					defaultValue={v.location}
				/>
			</Field>
			<Field id="ev-desc" label="Details (optional)">
				<textarea
					id="ev-desc"
					name="description"
					maxLength={2000}
					defaultValue={v.description}
					className={areaClass}
				/>
			</Field>
			<RsvpFields ask={v.askRsvp} guests={v.allowGuests} />
			<ReminderField days={v.reminderDaysBefore} />
			<div>
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : v.id ? "Save" : "Add event"}
				</Button>
			</div>
		</form>
	);
}

export function EventDefaultsCard({
	groupId,
	v,
}: {
	groupId: string;
	v: {
		reminderDaysBefore: number | null;
		askRsvp: boolean;
		allowGuests: boolean;
		attendanceReminder: boolean;
	};
}) {
	const [state, action, pending] = useActionState<EventFormState, FormData>(
		saveEventDefaultsFormAction,
		{ attempt: 0 },
	);
	return (
		<section className="rounded-3xl border border-border bg-card">
			<div className="border-border border-b px-5 py-3">
				<h3 className="font-bold font-heading">Event defaults</h3>
				<p className="text-muted-foreground text-xs">
					Used for new events. Change an existing event on its own page.
				</p>
			</div>
			<form action={action} className="flex flex-col gap-4 p-5">
				<input type="hidden" name="id" value={groupId} />
				<Alert text={state.error} />
				<ReminderField days={v.reminderDaysBefore} />
				<RsvpFields ask={v.askRsvp} guests={v.allowGuests} />
				<label className="flex items-start gap-2 text-sm">
					<input
						type="checkbox"
						name="attendanceReminder"
						defaultChecked={v.attendanceReminder}
						className={`${checkClass} mt-0.5`}
					/>
					<span>
						Ask leaders to take attendance
						<span className="block text-muted-foreground text-xs">
							Leaders get an email after a meeting if attendance isn&apos;t in.
						</span>
					</span>
				</label>
				<div className="flex items-center gap-3">
					<Button type="submit" disabled={pending}>
						{pending ? "Saving…" : "Save"}
					</Button>
					<Saved state={state} />
				</div>
			</form>
		</section>
	);
}

export function AttendanceForm({
	eventId,
	people,
	visitorCount,
	hiddenChildren,
}: {
	eventId: string;
	people: {
		personId: string;
		name: string;
		attended: boolean | null;
		response: string | null;
	}[];
	visitorCount: number;
	hiddenChildren: number;
}) {
	const [state, action, pending] = useActionState<EventFormState, FormData>(
		saveAttendanceFormAction,
		{ attempt: 0 },
	);
	return (
		<form action={action} className="flex flex-col gap-3">
			<input type="hidden" name="eventId" value={eventId} />
			<Alert text={state.error} />
			{people.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No one in the group yet.
				</p>
			) : (
				<ul className="flex flex-col divide-y divide-border">
					{people.map((p) => (
						<li key={p.personId}>
							<label className="flex items-center gap-3 py-2.5 text-sm">
								<input
									type="checkbox"
									name="present"
									value={p.personId}
									defaultChecked={p.attended ?? p.response === "yes"}
									className="size-5 accent-[#0197B2]"
								/>
								<span className="flex-1 font-medium">{p.name}</span>
								{p.response ? (
									<span className="text-muted-foreground text-xs">
										Said {p.response}
									</span>
								) : null}
							</label>
						</li>
					))}
				</ul>
			)}
			{hiddenChildren > 0 ? (
				<p className="text-muted-foreground text-xs">
					{hiddenChildren} {hiddenChildren === 1 ? "child" : "children"} not
					shown — staff take attendance for children.
				</p>
			) : null}
			<div className="flex flex-wrap items-center gap-2 text-sm">
				<label htmlFor="ev-visitors">Visitors (not on the list)</label>
				<Input
					id="ev-visitors"
					name="visitorCount"
					type="number"
					min={0}
					inputMode="numeric"
					defaultValue={visitorCount}
					className="w-24"
				/>
			</div>
			<div className="flex items-center gap-3">
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : "Save attendance"}
				</Button>
				<Saved state={state} />
			</div>
		</form>
	);
}
