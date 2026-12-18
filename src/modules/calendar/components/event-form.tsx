"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	VisibilityChoice,
	type VisibilityValue,
} from "@/components/visibility-choice";
import { type EventFormState, saveEventFormAction } from "../actions";
import { addDays, isYmd } from "../grid";
import { type RepeatChoice, repeatOptions } from "../recurrence";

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
	repeat: RepeatChoice;
	days: number[];
	ends: "until" | "count";
	until: string;
	count: string;
	/** Set when editing one event of a repeating series. */
	seriesRule?: string;
	resourceIds: string[];
	hideFromPublic?: boolean;
	/** Private / Link only / Public (docs/07 § 108). Unset on a new event =
	 * follow the chosen calendar. */
	visibility?: VisibilityValue;
	/** In "Featured" on the members app Home (docs/07 § 85). */
	featured?: boolean;
};

export type FormCalendar = {
	id: string;
	name: string;
	color: string;
	requiresApproval?: boolean;
	isPublic?: boolean;
};
export type FormResource = {
	id: string;
	name: string;
	kind: "room" | "equipment";
	capacity: number | null;
};

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
const DAY_NAMES = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
];

const selectClass =
	"h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function EventForm(p: {
	initial: EventFormValues;
	calendars: FormCalendar[];
	resources?: FormResource[];
	/** Can approve events (their events skip the approval wait). */
	canApprove?: boolean;
	/** Can make events Public on a calendar that isn't public. */
	canPublish?: boolean;
	/** Can turn on sign-ups (registration.manage) — new events only. */
	canTakeSignups?: boolean;
	/** Registration picked to start with: "", "new" or a registration id. */
	registration?: string;
	/** Registrations not on the calendar, to connect (docs/07 § 79). */
	registrations?: { id: string; label: string }[];
	cancelHref: string;
}) {
	const [state, action, pending] = useActionState<EventFormState, FormData>(
		saveEventFormAction,
		{ attempt: 0 },
	);
	// After a failed save, keep what was typed.
	const sv = state.values;
	const v: EventFormValues & { scope?: string } = sv
		? {
				...p.initial,
				...sv,
				allDay: sv.allDay === "on",
				repeat: (sv.repeat || "none") as RepeatChoice,
				ends: sv.ends === "count" ? "count" : "until",
				days: sv.days ? sv.days.split(",").map(Number) : [],
				resourceIds: sv.resourceIds ? sv.resourceIds.split(",") : [],
				hideFromPublic: sv.hideFromPublic === "on",
				visibility:
					sv.visibility === "private" ||
					sv.visibility === "link" ||
					sv.visibility === "public"
						? sv.visibility
						: p.initial.visibility,
				featured: sv.featured === "on",
			}
		: p.initial;
	return (
		<Fields
			key={state.attempt}
			v={v}
			state={state}
			action={action}
			pending={pending}
			calendars={p.calendars}
			resources={p.resources ?? []}
			canApprove={p.canApprove ?? false}
			canPublish={p.canPublish ?? false}
			canTakeSignups={p.canTakeSignups ?? false}
			registration={p.registration ?? ""}
			registrations={p.registrations ?? []}
			cancelHref={p.cancelHref}
		/>
	);
}

function Fields(p: {
	v: EventFormValues & { scope?: string };
	state: EventFormState;
	action: (f: FormData) => void;
	pending: boolean;
	calendars: FormCalendar[];
	resources: FormResource[];
	canApprove: boolean;
	canPublish: boolean;
	canTakeSignups: boolean;
	registration: string;
	registrations: { id: string; label: string }[];
	cancelHref: string;
}) {
	const { v, state } = p;
	const [allDay, setAllDay] = useState(v.allDay);
	const [calId, setCalId] = useState(v.calendarId);
	const chosen = p.calendars.find((c) => c.id === calId);
	const color = chosen?.color;
	// New events follow the calendar (public calendar → Public, else
	// Private) until someone picks a choice by hand.
	const calDefault = (c?: FormCalendar): VisibilityValue =>
		c?.isPublic ? "public" : "private";
	const [visTouched, setVisTouched] = useState(v.visibility !== undefined);
	const [vis, setVis] = useState<VisibilityValue>(
		v.visibility ?? calDefault(chosen),
	);
	const startVis = p.v.visibility;
	const publishOff =
		!p.canPublish && !chosen?.isPublic && startVis !== "public"
			? [
					{
						value: "public" as const,
						why: "This calendar isn't public. Ask an admin or staff member to make it Public.",
					},
				]
			: [];
	const [start, setStart] = useState(v.startDate);
	const [repeat, setRepeat] = useState<RepeatChoice>(v.repeat);
	const [ends, setEnds] = useState(v.ends);
	const isSeries = Boolean(v.id && v.seriesRule);
	const [scope, setScope] = useState(v.scope || "one");
	const showRepeat = !isSeries || scope !== "one";
	const options = repeatOptions(isYmd(start) ? start : v.startDate);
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
				"until",
				"count",
				"days",
				"conflicts",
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
						onChange={(e) => {
							setCalId(e.target.value);
							if (!visTouched)
								setVis(
									calDefault(p.calendars.find((c) => c.id === e.target.value)),
								);
						}}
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
				{chosen?.requiresApproval && !p.canApprove ? (
					<p className="text-muted-foreground text-xs">
						This calendar needs approval — your event will show as
						&ldquo;Pending&rdquo; until it&rsquo;s approved.
					</p>
				) : null}
				<div className="mt-2">
					<VisibilityChoice
						name="visibility"
						value={publishOff.length > 0 && vis === "public" ? "private" : vis}
						onChange={(x) => {
							setVis(x);
							setVisTouched(true);
						}}
						disabled={publishOff}
						help={{
							public:
								"Listed in the members app, on the website and in calendar feeds.",
						}}
					/>
				</div>
			</div>

			<FeaturedBox defaultChecked={v.featured} />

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
						onChange={(e) => setStart(e.target.value)}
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

			{isSeries ? (
				<fieldset className="flex flex-col gap-2 rounded-2xl border border-hc-teal/40 bg-hc-teal/5 p-3">
					<legend className="px-1 font-medium text-sm">
						This event repeats. Change…
					</legend>
					{(
						[
							["one", "This event"],
							["following", "This and following events"],
							["all", "All events"],
						] as const
					).map(([val, text]) => (
						<label key={val} className="flex items-center gap-2 text-sm">
							<input
								type="radio"
								name="scope"
								value={val}
								checked={scope === val}
								onChange={() => setScope(val)}
								className="size-4 accent-[var(--color-hc-teal)]"
							/>
							{text}
						</label>
					))}
				</fieldset>
			) : null}

			{showRepeat ? (
				<div className="flex flex-col gap-3">
					<div className="flex flex-col gap-1">
						<label htmlFor="ev-repeat" className="font-medium text-sm">
							Repeat
						</label>
						<select
							id="ev-repeat"
							name="repeat"
							value={repeat}
							onChange={(e) => setRepeat(e.target.value as RepeatChoice)}
							className={selectClass}
						>
							{options.map((o) => (
								<option key={o.value} value={o.value}>
									{o.label}
								</option>
							))}
						</select>
					</div>
					{repeat === "custom" ? (
						<fieldset className="flex flex-col gap-1">
							<legend className="mb-1 font-medium text-sm">
								On these days
							</legend>
							<div className="flex gap-1.5">
								{DAY_LETTERS.map((l, i) => (
									<label key={DAY_NAMES[i]} className="cursor-pointer">
										<input
											type="checkbox"
											name="days"
											value={i}
											defaultChecked={v.days.includes(i)}
											className="peer sr-only"
										/>
										<span
											title={DAY_NAMES[i]}
											className="flex size-10 items-center justify-center rounded-full border border-border font-bold font-heading text-sm peer-checked:border-hc-teal peer-checked:bg-hc-teal peer-checked:text-hc-deep peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50"
										>
											{l}
											<span className="sr-only">{DAY_NAMES[i]}</span>
										</span>
									</label>
								))}
							</div>
							{err("days")}
						</fieldset>
					) : null}
					{repeat !== "none" ? (
						<fieldset className="flex flex-col gap-2">
							<legend className="mb-1 font-medium text-sm">Ends</legend>
							<div className="flex flex-wrap items-center gap-2 text-sm">
								<label className="flex items-center gap-2">
									<input
										type="radio"
										name="ends"
										value="until"
										checked={ends === "until"}
										onChange={() => setEnds("until")}
										className="size-4 accent-[var(--color-hc-teal)]"
									/>
									On
								</label>
								<Input
									name="until"
									type="date"
									aria-label="Last date"
									disabled={ends !== "until"}
									defaultValue={
										v.until || (isYmd(start) ? addDays(start, 364) : "")
									}
									className="w-auto"
								/>
							</div>
							{err("until")}
							<div className="flex flex-wrap items-center gap-2 text-sm">
								<label className="flex items-center gap-2">
									<input
										type="radio"
										name="ends"
										value="count"
										checked={ends === "count"}
										onChange={() => setEnds("count")}
										className="size-4 accent-[var(--color-hc-teal)]"
									/>
									After
								</label>
								<Input
									name="count"
									type="number"
									min={1}
									max={200}
									aria-label="Number of times"
									disabled={ends !== "count"}
									defaultValue={v.count || "10"}
									className="w-20"
								/>
								<span>times</span>
							</div>
							{err("count")}
							<p className="text-muted-foreground text-xs">
								Up to 200 times or 2 years.
							</p>
						</fieldset>
					) : null}
				</div>
			) : (
				<input type="hidden" name="repeat" value="none" />
			)}

			{p.resources.length ? (
				<fieldset className="flex flex-col gap-2">
					<legend className="mb-1 font-medium text-sm">
						Rooms &amp; equipment (optional)
					</legend>
					<div className="flex flex-wrap gap-2">
						{p.resources.map((r) => (
							<label key={r.id} className="cursor-pointer">
								<input
									type="checkbox"
									name="resourceIds"
									value={r.id}
									defaultChecked={v.resourceIds.includes(r.id)}
									className="peer sr-only"
								/>
								<span className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm peer-checked:border-hc-teal peer-checked:bg-hc-teal peer-checked:text-hc-deep peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50">
									{r.name}
									{r.capacity ? (
										<span className="text-xs opacity-70">· {r.capacity}</span>
									) : null}
								</span>
							</label>
						))}
					</div>
				</fieldset>
			) : null}

			{state.field === "conflicts" && state.conflicts?.length ? (
				<div
					role="alert"
					className="flex flex-col gap-2 rounded-2xl border border-hc-coral bg-hc-coral/10 p-3 text-sm"
				>
					<p className="font-semibold">{state.error}</p>
					<ul className="list-disc pl-5">
						{state.conflicts.map((c) => (
							<li key={c}>{c}</li>
						))}
					</ul>
					<p>
						Pick another room or time — or, if you've worked it out with them:
					</p>
					<label className="flex w-fit items-center gap-2 font-medium">
						<input
							type="checkbox"
							name="allowConflicts"
							className="size-4 accent-[var(--color-hc-coral)]"
						/>
						Book anyway
					</label>
				</div>
			) : null}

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

			{p.canTakeSignups && !v.id ? (
				<div className="flex flex-col gap-1.5 rounded-2xl border border-border bg-card p-3">
					<label htmlFor="ev-registration" className="font-semibold text-base">
						Registration
					</label>
					<select
						id="ev-registration"
						name="registration"
						defaultValue={state.values?.registration ?? p.registration}
						className="h-11 w-full min-w-0 rounded-xl border border-input bg-transparent px-3 text-base"
					>
						<option value="">None</option>
						<option value="new">Make a new registration</option>
						{p.registrations.length ? (
							<optgroup label="Connect one you've made">
								{p.registrations.map((r) => (
									<option key={r.id} value={r.id}>
										{r.label}
									</option>
								))}
							</optgroup>
						) : null}
					</select>
					<span className="text-muted-foreground text-sm">
						{repeat !== "none" ? "People sign up for the first date. " : ""}
						You can also connect one later from the event&rsquo;s Connections.
					</span>
				</div>
			) : null}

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

/** "Feature on the members app Home" (docs/07 § 85). */
function FeaturedBox({ defaultChecked }: { defaultChecked?: boolean }) {
	return (
		<label className="flex items-start gap-3 rounded-2xl border border-hc-sun/60 bg-hc-sun/10 p-4 text-sm">
			<input
				type="checkbox"
				name="featured"
				defaultChecked={defaultChecked}
				className="mt-0.5 size-5 accent-[var(--color-hc-teal)]"
			/>
			<span>
				<span className="font-semibold">Featured event</span>
				<span className="block text-muted-foreground text-xs">
					Show it on the members app Home under &ldquo;Featured&rdquo;. Only
					events people can see (public calendars, approved) show there.
				</span>
			</span>
		</label>
	);
}
