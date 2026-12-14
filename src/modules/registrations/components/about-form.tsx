"use client";

// A registration's own details (docs/07 § 79): name, description, place,
// and — when it isn't on the calendar — its dates and who can see it.
// The Set up steps (docs/07 § 97) each show one part: Basics, the dates
// (Date & calendar) and who can see it (Publish).

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	type AboutFormState,
	createStandaloneRegistrationFormAction,
	updateRegistrationAboutFormAction,
} from "../about-actions";
import type { AboutPart } from "../schema";

const areaClass =
	"min-h-32 rounded-xl border border-input bg-transparent px-3.5 py-2.5 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export type AboutValues = {
	id?: string;
	name: string;
	description: string;
	location: string;
	startDate: string;
	startTime: string;
	endDate: string;
	endTime: string;
	showInApp: boolean;
	guestsAllowed: boolean;
	featured: boolean;
};

function Field(p: {
	id: string;
	label: string;
	hint?: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex min-w-0 flex-col gap-1.5">
			<label htmlFor={p.id} className="font-semibold text-base">
				{p.label}
			</label>
			{p.children}
			{p.hint ? (
				<p className="text-muted-foreground text-sm">{p.hint}</p>
			) : null}
		</div>
	);
}

function Check(p: {
	name: string;
	defaultChecked: boolean;
	label: string;
	hint: string;
}) {
	return (
		<label className="flex items-start gap-3 rounded-2xl bg-muted/60 p-3">
			<input
				type="checkbox"
				name={p.name}
				defaultChecked={p.defaultChecked}
				className="mt-1 size-5 accent-hc-teal"
			/>
			<span>
				<span className="block font-semibold">{p.label}</span>
				<span className="block text-muted-foreground text-sm">{p.hint}</span>
			</span>
		</label>
	);
}

export function AboutForm({
	initial,
	connectedEvent,
	parts = ["basics", "dates", "visibility"],
	back,
	submitLabel,
}: {
	initial: AboutValues;
	/** Connected calendar event's name: dates + visibility come from it. */
	connectedEvent?: string | null;
	/** Which parts to show and save (docs/07 § 97). */
	parts?: AboutPart[];
	/** Set up page to come back to after saving. */
	back?: string;
	submitLabel?: string;
}) {
	const show = (p: AboutPart) => parts.includes(p);
	const isNew = !initial.id;
	const [state, action, pending] = useActionState<AboutFormState, FormData>(
		isNew
			? createStandaloneRegistrationFormAction
			: updateRegistrationAboutFormAction,
		{ attempt: 0 },
	);
	const kept = state.values;
	const text = (k: keyof AboutValues) =>
		kept ? (kept[k] ?? "") : String(initial[k] ?? "");
	const box = (k: "showInApp" | "guestsAllowed" | "featured") =>
		kept ? kept[k] === "on" : initial[k];
	const bad = (f: string) => state.field === f || undefined;

	return (
		<form key={state.attempt} action={action} className="flex flex-col gap-5">
			{initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
			{initial.id ? (
				<input type="hidden" name="parts" value={parts.join(",")} />
			) : null}
			{back ? <input type="hidden" name="back" value={back} /> : null}
			{isNew && !show("visibility") ? (
				// New ones are listed in the members app once published.
				<input type="hidden" name="showInApp" value="on" />
			) : null}
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}

			{show("basics") ? (
				<>
					<Field
						id="ra-name"
						label="Name"
						hint={
							connectedEvent
								? `Leave blank to use the event's name (${connectedEvent}).`
								: undefined
						}
					>
						<Input
							id="ra-name"
							name="name"
							defaultValue={text("name")}
							placeholder={connectedEvent ?? "Summer Camp 2027"}
							maxLength={160}
							required={!connectedEvent}
							aria-invalid={bad("name")}
						/>
					</Field>

					<Field
						id="ra-desc"
						label="Description"
						hint="Shown on the sign-up page. What is it, who is it for, what to bring."
					>
						<textarea
							id="ra-desc"
							name="description"
							defaultValue={text("description")}
							maxLength={5000}
							className={areaClass}
						/>
					</Field>

					<Field id="ra-loc" label="Location">
						<Input
							id="ra-loc"
							name="location"
							defaultValue={text("location")}
							placeholder="Heart City Church"
							maxLength={300}
						/>
					</Field>
				</>
			) : null}

			{connectedEvent ? (
				show("dates") || show("visibility") ? (
					<p className="rounded-2xl bg-hc-teal/10 p-3 text-sm">
						Dates, the picture and who can see it come from the calendar event{" "}
						<strong>{connectedEvent}</strong>. Change those on the event, or
						disconnect it under Date &amp; calendar.
					</p>
				) : null
			) : (
				<>
					{show("dates") ? (
						<fieldset className="flex min-w-0 flex-col gap-3">
							<legend className="mb-1 font-semibold text-base">
								Dates and times{" "}
								<span className="font-normal text-muted-foreground">
									(optional)
								</span>
							</legend>
							<div className="grid gap-3 sm:grid-cols-2">
								<Field id="ra-sd" label="First day">
									<Input
										id="ra-sd"
										type="date"
										name="startDate"
										defaultValue={text("startDate")}
										aria-invalid={bad("startDate")}
									/>
								</Field>
								<Field id="ra-st" label="Start time" hint="Blank = all day.">
									<Input
										id="ra-st"
										type="time"
										name="startTime"
										defaultValue={text("startTime")}
										aria-invalid={bad("startTime")}
									/>
								</Field>
								<Field id="ra-ed" label="Last day" hint="Blank = same day.">
									<Input
										id="ra-ed"
										type="date"
										name="endDate"
										defaultValue={text("endDate")}
										aria-invalid={bad("endDate")}
									/>
								</Field>
								<Field id="ra-et" label="End time">
									<Input
										id="ra-et"
										type="time"
										name="endTime"
										defaultValue={text("endTime")}
										aria-invalid={bad("endTime")}
									/>
								</Field>
							</div>
							<p className="text-muted-foreground text-sm">
								These show on the sign-up page. To put it on the church
								calendar, connect or make a calendar event above.
							</p>
						</fieldset>
					) : null}

					{show("visibility") ? (
						<fieldset className="flex min-w-0 flex-col gap-3">
							<legend className="mb-1 font-semibold text-base">
								Who can see it
							</legend>
							<Check
								name="showInApp"
								defaultChecked={box("showInApp")}
								label="Show it in the members app"
								hint="Listed under sign-ups in my.heartcitychurch. Off = only people with the link."
							/>
							<Check
								name="guestsAllowed"
								defaultChecked={box("guestsAllowed")}
								label="Guests can sign up"
								hint="People without an account can register with the link (adults only)."
							/>
						</fieldset>
					) : null}
				</>
			)}

			{show("visibility") ? (
				<label className="flex items-start gap-3 rounded-2xl border border-hc-sun/40 bg-hc-sun/10 p-4">
					<input
						type="checkbox"
						name="featured"
						defaultChecked={box("featured")}
						className="mt-1 size-5 shrink-0 accent-hc-teal"
					/>
					<span className="flex flex-col gap-0.5">
						<span className="font-semibold">Featured</span>
						<span className="text-muted-foreground text-sm">
							Show it on the members app Home under "Featured".
						</span>
					</span>
				</label>
			) : null}

			<div>
				<Button type="submit" size="lg" disabled={pending}>
					{pending
						? "Saving…"
						: (submitLabel ?? (isNew ? "Create registration" : "Save"))}
				</Button>
			</div>
		</form>
	);
}
