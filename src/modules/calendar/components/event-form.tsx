"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type EventFormState, saveEventFormAction } from "../actions";

export type EventFormValues = {
	id?: string;
	name: string;
	calendarId: string;
	allDay: boolean;
	startDate: string;
	startTime: string;
	endDate: string;
	endTime: string;
	location: string;
	description: string;
};

const selectClass =
	"h-10 w-full rounded-xl border border-input bg-transparent px-3 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function EventForm(p: {
	initial: EventFormValues;
	calendars: { id: string; name: string; color: string }[];
	cancelHref: string;
}) {
	const [state, action, pending] = useActionState<EventFormState, FormData>(
		saveEventFormAction,
		{ attempt: 0 },
	);
	// After a failed save, keep what was typed.
	const v = state.values
		? { ...p.initial, ...state.values, allDay: state.values.allDay === "on" }
		: p.initial;
	return (
		<Fields
			key={state.attempt}
			v={v}
			state={state}
			action={action}
			pending={pending}
			calendars={p.calendars}
			cancelHref={p.cancelHref}
		/>
	);
}

function Fields(p: {
	v: EventFormValues;
	state: EventFormState;
	action: (f: FormData) => void;
	pending: boolean;
	calendars: { id: string; name: string; color: string }[];
	cancelHref: string;
}) {
	const { v, state } = p;
	const [allDay, setAllDay] = useState(v.allDay);
	const [calId, setCalId] = useState(v.calendarId);
	const color = p.calendars.find((c) => c.id === calId)?.color;
	const err = (f: string) =>
		state.field === f ? (
			<p className="text-destructive text-sm" role="alert">
				{state.error}
			</p>
		) : null;

	return (
		<form action={p.action} className="flex flex-col gap-4">
			{v.id ? <input type="hidden" name="id" value={v.id} /> : null}
			{state.error &&
			![
				"name",
				"calendarId",
				"startDate",
				"startTime",
				"endDate",
				"endTime",
			].includes(state.field ?? "") ? (
				<p
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
					role="alert"
				>
					{state.error}
				</p>
			) : null}

			<div className="flex flex-col gap-1">
				<label htmlFor="ev-name" className="sr-only">
					Event name
				</label>
				<input
					id="ev-name"
					name="name"
					required
					maxLength={200}
					defaultValue={v.name}
					placeholder="Add a title"
					className="border-input border-b-2 bg-transparent py-2 font-bold font-heading text-2xl outline-none placeholder:text-muted-foreground/60 focus:border-hc-teal"
				/>
				{err("name")}
			</div>

			<div className="flex flex-col gap-1">
				<label htmlFor="ev-cal" className="font-medium text-sm">
					Calendar
				</label>
				<div className="flex items-center gap-2">
					<span
						aria-hidden="true"
						className="size-4 shrink-0 rounded-full"
						style={{ background: color ?? "transparent" }}
					/>
					<select
						id="ev-cal"
						name="calendarId"
						required
						value={calId}
						onChange={(e) => setCalId(e.target.value)}
						className={selectClass}
					>
						{p.calendars.map((c) => (
							<option key={c.id} value={c.id}>
								{c.name}
							</option>
						))}
					</select>
				</div>
				{err("calendarId")}
			</div>

			<label className="flex w-fit items-center gap-2 text-sm">
				<input
					type="checkbox"
					name="allDay"
					checked={allDay}
					onChange={(e) => setAllDay(e.target.checked)}
					className="size-4 accent-[var(--color-hc-teal)]"
				/>
				All day
			</label>

			<fieldset className="grid grid-cols-2 gap-3">
				<legend className="sr-only">When</legend>
				<div className="flex flex-col gap-1">
					<label htmlFor="ev-sd" className="font-medium text-sm">
						{allDay ? "First day" : "Starts"}
					</label>
					<Input
						id="ev-sd"
						name="startDate"
						type="date"
						required
						defaultValue={v.startDate}
					/>
					{err("startDate")}
				</div>
				{allDay ? (
					<input type="hidden" name="startTime" value="" />
				) : (
					<div className="flex flex-col gap-1">
						<label htmlFor="ev-st" className="font-medium text-sm">
							Time
						</label>
						<Input
							id="ev-st"
							name="startTime"
							type="time"
							required
							defaultValue={v.startTime}
						/>
						{err("startTime")}
					</div>
				)}
				<div className="flex flex-col gap-1">
					<label htmlFor="ev-ed" className="font-medium text-sm">
						{allDay ? "Last day" : "Ends (date)"}
					</label>
					<Input
						id="ev-ed"
						name="endDate"
						type="date"
						defaultValue={v.endDate}
					/>
					{err("endDate")}
				</div>
				{allDay ? (
					<input type="hidden" name="endTime" value="" />
				) : (
					<div className="flex flex-col gap-1">
						<label htmlFor="ev-et" className="font-medium text-sm">
							Time (optional)
						</label>
						<Input
							id="ev-et"
							name="endTime"
							type="time"
							defaultValue={v.endTime}
						/>
						{err("endTime")}
					</div>
				)}
			</fieldset>

			<div className="flex flex-col gap-1">
				<label htmlFor="ev-loc" className="font-medium text-sm">
					Location (optional)
				</label>
				<Input
					id="ev-loc"
					name="location"
					maxLength={200}
					defaultValue={v.location}
					placeholder="Sanctuary"
				/>
			</div>

			<div className="flex flex-col gap-1">
				<label htmlFor="ev-desc" className="font-medium text-sm">
					Description (optional)
				</label>
				<textarea
					id="ev-desc"
					name="description"
					rows={4}
					maxLength={5000}
					defaultValue={v.description}
					className="rounded-xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
				/>
			</div>

			<div className="flex gap-2">
				<Button type="submit" disabled={p.pending}>
					{p.pending ? "Saving…" : "Save"}
				</Button>
				<Button type="button" variant="outline" asChild>
					<Link href={p.cancelHref}>Cancel</Link>
				</Button>
			</div>
		</form>
	);
}
