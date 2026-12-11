"use client";

// Registrations part 3 forms (docs/07 § 58): assignment kinds and places,
// putting people in places, forms (waivers), reminders, automations, email
// everyone and the spreadsheet download.

import { Download } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	addAgreementFormAction,
	addAssignmentOptionFormAction,
	addAssignmentTypeFormAction,
	addReminderFormAction,
	assignFormAction,
	type EmailEveryoneState,
	emailEveryoneFormAction,
	exportRosterAction,
	saveAutomationsFormAction,
	updateAgreementFormAction,
	updateAssignmentOptionFormAction,
	updateAssignmentTypeFormAction,
	updateReminderFormAction,
} from "../extras-actions";
import { AUDIENCE_LABEL, reminderLabel } from "../extras-rules";
import type { RegFormState } from "../form-helpers";
import { areaClass, Field, Status, selectClass } from "./money-forms";

const init: RegFormState = { attempt: 0 };

// ─── Assignment set-up ─────────────────────────────────────────────────────

export function AssignmentTypeForm(p: {
	registrationId: string;
	initial?: { id: string; name: string; visibleToAttendees: boolean };
}) {
	const editing = Boolean(p.initial);
	const [state, action, pending] = useActionState(
		editing ? updateAssignmentTypeFormAction : addAssignmentTypeFormAction,
		init,
	);
	const k = p.initial?.id ?? "new-type";
	return (
		<form
			key={editing ? "edit" : state.error ? "err" : state.attempt}
			action={action}
			className="flex flex-col gap-3"
		>
			{p.initial ? (
				<input type="hidden" name="id" value={p.initial.id} />
			) : null}
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<Status state={state} saved={editing ? "Saved." : undefined} />
			<Field id={`${k}-name`} label="Kind of assignment">
				<Input
					id={`${k}-name`}
					name="name"
					required
					maxLength={60}
					defaultValue={p.initial?.name}
					placeholder="e.g. Cabin, Bus, Small group"
				/>
			</Field>
			<label className="flex items-center gap-3 text-sm">
				<input
					type="checkbox"
					name="visibleToAttendees"
					defaultChecked={p.initial?.visibleToAttendees}
					className="size-5 accent-[var(--color-hc-teal)]"
				/>
				Show families where they're placed on the event page
			</label>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : editing ? "Save" : "Add kind"}
			</Button>
		</form>
	);
}

export function AssignmentOptionForm(p: {
	registrationId: string;
	typeId: string;
	initial?: { id: string; name: string; capacity: string };
}) {
	const editing = Boolean(p.initial);
	const [state, action, pending] = useActionState(
		editing ? updateAssignmentOptionFormAction : addAssignmentOptionFormAction,
		init,
	);
	const k = p.initial?.id ?? `new-opt-${p.typeId}`;
	return (
		<form
			key={editing ? "edit" : state.error ? "err" : state.attempt}
			action={action}
			className="flex flex-col gap-2"
		>
			{p.initial ? (
				<input type="hidden" name="id" value={p.initial.id} />
			) : null}
			<input type="hidden" name="typeId" value={p.typeId} />
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<Status state={state} saved={editing ? "Saved." : undefined} />
			<div className="flex flex-wrap items-end gap-2">
				<Field id={`${k}-name`} label="Place">
					<Input
						id={`${k}-name`}
						name="name"
						required
						maxLength={80}
						defaultValue={p.initial?.name}
						placeholder="e.g. Cabin A"
						className="w-48"
					/>
				</Field>
				<Field id={`${k}-cap`} label="Spots">
					<Input
						id={`${k}-cap`}
						name="capacity"
						inputMode="numeric"
						defaultValue={p.initial?.capacity}
						placeholder="No limit"
						className="w-28"
					/>
				</Field>
				<Button type="submit" disabled={pending} variant="outline">
					{pending ? "Saving…" : editing ? "Save" : "Add place"}
				</Button>
			</div>
		</form>
	);
}

// ─── Putting people in places ──────────────────────────────────────────────

type PlaceType = {
	id: string;
	name: string;
	options: { id: string; name: string; left: number | null }[];
};

/** One person's place for one kind; saves when changed. */
export function PlaceSelect(p: {
	registrationId: string;
	registrantId: string;
	type: PlaceType;
	value: string;
	label: string;
}) {
	const [state, action, pending] = useActionState(assignFormAction, init);
	const ref = useRef<HTMLFormElement>(null);
	return (
		<form ref={ref} action={action} className="flex flex-col gap-1">
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<input type="hidden" name="typeId" value={p.type.id} />
			<input type="hidden" name="pick" value={p.registrantId} />
			<select
				name="optionId"
				aria-label={p.label}
				defaultValue={p.value}
				key={`${p.value}-${state.attempt}`}
				disabled={pending}
				onChange={() => ref.current?.requestSubmit()}
				className={`${selectClass} min-w-32`}
			>
				<option value="">—</option>
				{p.type.options.map((o) => (
					<option
						key={o.id}
						value={o.id}
						disabled={o.left === 0 && o.id !== p.value}
					>
						{o.name}
						{o.left === 0 && o.id !== p.value ? " (full)" : ""}
					</option>
				))}
			</select>
			{state.error ? (
				<span role="alert" className="text-destructive text-xs">
					{state.error}
				</span>
			) : null}
		</form>
	);
}

/** "Put the ticked people in …" — checkboxes use form="bulk-place". */
export function BulkPlaceForm(p: {
	registrationId: string;
	types: PlaceType[];
}) {
	const [state, action, pending] = useActionState(assignFormAction, init);
	const [typeId, setTypeId] = useState(p.types[0]?.id ?? "");
	const type = p.types.find((t) => t.id === typeId);
	return (
		<form
			id="bulk-place"
			action={action}
			className="flex flex-wrap items-end gap-2 rounded-2xl bg-muted/60 p-3"
		>
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<span className="self-center text-sm">Put ticked people in</span>
			{p.types.length > 1 ? (
				<select
					name="typeId"
					aria-label="Kind"
					value={typeId}
					onChange={(e) => setTypeId(e.target.value)}
					className={selectClass}
				>
					{p.types.map((t) => (
						<option key={t.id} value={t.id}>
							{t.name}
						</option>
					))}
				</select>
			) : (
				<input type="hidden" name="typeId" value={typeId} />
			)}
			<select
				name="optionId"
				aria-label="Place"
				className={selectClass}
				key={typeId}
			>
				{type?.options.map((o) => (
					<option key={o.id} value={o.id} disabled={o.left === 0}>
						{o.name}
						{o.left === null ? "" : ` (${o.left} left)`}
					</option>
				))}
				<option value="">No {type?.name.toLowerCase() ?? "place"}</option>
			</select>
			<Button type="submit" size="sm" disabled={pending}>
				{pending ? "Saving…" : "Move"}
			</Button>
			{state.error ? (
				<span role="alert" className="w-full text-destructive text-sm">
					{state.error}
				</span>
			) : null}
		</form>
	);
}

// ─── Forms (waivers) ───────────────────────────────────────────────────────

export function AgreementForm(p: {
	registrationId: string;
	initial?: { id: string; title: string; body: string; isActive: boolean };
}) {
	const editing = Boolean(p.initial);
	const [state, action, pending] = useActionState(
		editing ? updateAgreementFormAction : addAgreementFormAction,
		init,
	);
	const k = p.initial?.id ?? "new-form";
	return (
		<form
			key={editing ? "edit" : state.error ? "err" : state.attempt}
			action={action}
			className="flex flex-col gap-3"
		>
			{p.initial ? (
				<input type="hidden" name="id" value={p.initial.id} />
			) : null}
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<Status state={state} saved={editing ? "Saved." : undefined} />
			<Field id={`${k}-title`} label="Title">
				<Input
					id={`${k}-title`}
					name="title"
					required
					maxLength={120}
					defaultValue={p.initial?.title}
					placeholder="e.g. Medical release"
				/>
			</Field>
			<Field id={`${k}-body`} label="What people agree to">
				<textarea
					id={`${k}-body`}
					name="body"
					required
					rows={8}
					maxLength={20000}
					defaultValue={p.initial?.body}
					placeholder="Paste the full wording of your waiver or release here."
					className={areaClass}
				/>
			</Field>
			{editing ? (
				<label className="flex items-center gap-3 text-sm">
					<input
						type="checkbox"
						name="isActive"
						defaultChecked={p.initial?.isActive}
						className="size-5 accent-[var(--color-hc-teal)]"
					/>
					Ask people to sign this
				</label>
			) : null}
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : editing ? "Save" : "Add form"}
			</Button>
		</form>
	);
}

// ─── Reminders ─────────────────────────────────────────────────────────────

const DAY_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30];

export function ReminderForm(p: {
	registrationId: string;
	initial?: { id: string; daysBefore: number; message: string };
}) {
	const editing = Boolean(p.initial);
	const [state, action, pending] = useActionState(
		editing ? updateReminderFormAction : addReminderFormAction,
		init,
	);
	const k = p.initial?.id ?? "new-reminder";
	return (
		<form
			key={
				editing
					? `edit-${p.initial?.daysBefore}`
					: state.error
						? "err"
						: state.attempt
			}
			action={action}
			className="flex flex-col gap-3"
		>
			{p.initial ? (
				<input type="hidden" name="id" value={p.initial.id} />
			) : null}
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<Status state={state} saved={editing ? "Saved." : undefined} />
			<Field id={`${k}-days`} label="When">
				<select
					id={`${k}-days`}
					name="daysBefore"
					defaultValue={String(p.initial?.daysBefore ?? 2)}
					className={`${selectClass} w-fit`}
				>
					{DAY_CHOICES.map((d) => (
						<option key={d} value={d}>
							{reminderLabel(d)}
						</option>
					))}
				</select>
			</Field>
			<Field id={`${k}-msg`} label="Extra note" hint="(optional)">
				<textarea
					id={`${k}-msg`}
					name="message"
					rows={3}
					maxLength={2000}
					defaultValue={p.initial?.message}
					placeholder="e.g. Bring a sleeping bag and a water bottle."
					className={areaClass}
				/>
			</Field>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : editing ? "Save" : "Add reminder"}
			</Button>
		</form>
	);
}

// ─── Automations ───────────────────────────────────────────────────────────

export function AutomationsForm(p: {
	registrationId: string;
	confirmTagId: string;
	alertEmails: string;
	tags: { id: string; name: string }[];
	canTag: boolean;
}) {
	const [state, action, pending] = useActionState(
		saveAutomationsFormAction,
		init,
	);
	return (
		<form
			// Re-mount with the saved values: a <select> keeps its first default.
			key={`${p.confirmTagId}|${p.alertEmails}|${state.error ? state.attempt : ""}`}
			action={action}
			className="flex flex-col gap-5"
		>
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<Status state={state} saved="Saved." />
			<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Tag people who register</h3>
				<p className="text-muted-foreground text-sm">
					Everyone confirmed gets this tag in People. It comes off if they
					cancel. Tags you gave by hand are never removed.
				</p>
				<select
					name="confirmTagId"
					aria-label="Tag"
					defaultValue={p.confirmTagId}
					disabled={!p.canTag}
					className={`${selectClass} w-fit min-w-56`}
				>
					<option value="">No tag</option>
					{p.tags.map((t) => (
						<option key={t.id} value={t.id}>
							{t.name}
						</option>
					))}
				</select>
				{!p.canTag ? (
					<>
						<input type="hidden" name="confirmTagId" value={p.confirmTagId} />
						<span className="text-muted-foreground text-xs">
							Only people who can tag in People can change this.
						</span>
					</>
				) : null}
			</section>
			<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">
					Tell staff about new registrations
				</h3>
				<p className="text-muted-foreground text-sm">
					Email these addresses each time someone registers (up to 5, separated
					by commas). Children are counted, never named.
				</p>
				<Input
					name="alertEmails"
					aria-label="Staff emails"
					defaultValue={p.alertEmails}
					placeholder="info@heartcitychurch.net"
					maxLength={1200}
				/>
			</section>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : "Save automations"}
			</Button>
		</form>
	);
}

// ─── Email everyone ────────────────────────────────────────────────────────

export function EmailEveryoneForm(p: {
	registrationId: string;
	counts: { confirmed: number; waitlisted: number };
	emailOn: boolean;
}) {
	const [state, action, pending] = useActionState<EmailEveryoneState, FormData>(
		emailEveryoneFormAction,
		init,
	);
	return (
		<form
			key={state.sent ? `sent-${state.attempt}` : "draft"}
			action={action}
			className="flex flex-col gap-4"
		>
			<input type="hidden" name="registrationId" value={p.registrationId} />
			{state.sent ? (
				<p role="status" className="rounded-xl bg-hc-teal/15 p-3 text-sm">
					Sent to {state.sent} {state.sent === 1 ? "family" : "families"}.
				</p>
			) : (
				<Status state={state} />
			)}
			{!p.emailOn ? (
				<p className="rounded-xl bg-hc-sun/30 p-3 text-sm">
					Email isn't set up yet. An admin adds the Resend key in Vercel, then
					this works.
				</p>
			) : null}
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-1 font-medium text-sm">Send to</legend>
				{(["confirmed", "waitlisted", "everyone"] as const).map((a) => (
					<label key={a} className="flex items-center gap-3 text-sm">
						<input
							type="radio"
							name="audience"
							value={a}
							defaultChecked={a === "confirmed"}
							className="size-4 accent-[var(--color-hc-teal)]"
						/>
						{AUDIENCE_LABEL[a]}{" "}
						<span className="text-muted-foreground">
							(
							{a === "confirmed"
								? p.counts.confirmed
								: a === "waitlisted"
									? p.counts.waitlisted
									: p.counts.confirmed + p.counts.waitlisted}{" "}
							people)
						</span>
					</label>
				))}
			</fieldset>
			<Field id="em-subject" label="Subject">
				<Input id="em-subject" name="subject" required maxLength={150} />
			</Field>
			<Field id="em-body" label="Message">
				<textarea
					id="em-body"
					name="body"
					required
					rows={8}
					maxLength={5000}
					className={areaClass}
				/>
			</Field>
			<p className="text-muted-foreground text-xs">
				It goes to the person who filled in each registration, once per family.
			</p>
			<Button type="submit" disabled={pending || !p.emailOn} className="w-fit">
				{pending ? "Sending…" : "Send email"}
			</Button>
		</form>
	);
}

// ─── Download ──────────────────────────────────────────────────────────────

export function DownloadRoster({ registrationId }: { registrationId: string }) {
	const [includeCancelled, setIncludeCancelled] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [done, setDone] = useState<number | null>(null);
	async function download() {
		setBusy(true);
		setError(null);
		try {
			const res = await exportRosterAction({
				registrationId,
				includeCancelled,
			});
			if (!res.ok) {
				setError(res.error);
				return;
			}
			const blob = new Blob([res.data.csv], { type: "text/csv;charset=utf-8" });
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = res.data.filename;
			a.click();
			URL.revokeObjectURL(url);
			setDone(res.data.count);
		} finally {
			setBusy(false);
		}
	}
	return (
		<div className="flex flex-col gap-3">
			<label className="flex items-center gap-3 text-sm">
				<input
					type="checkbox"
					checked={includeCancelled}
					onChange={(e) => setIncludeCancelled(e.target.checked)}
					className="size-5 accent-[var(--color-hc-teal)]"
				/>
				Include people who cancelled
			</label>
			{error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{error}
				</p>
			) : null}
			{done !== null ? (
				<p role="status" className="rounded-xl bg-hc-teal/15 p-3 text-sm">
					Downloaded {done} {done === 1 ? "person" : "people"}.
				</p>
			) : null}
			<Button
				type="button"
				onClick={download}
				disabled={busy}
				className="w-fit"
			>
				<Download className="size-4" aria-hidden />
				{busy ? "Making the file…" : "Download spreadsheet"}
			</Button>
		</div>
	);
}
