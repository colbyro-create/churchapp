"use client";

// Configuration forms (docs/07 § 56): a selection type (name, price, spots,
// leaders only) and the confirmation message.

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	addSelectionTypeFormAction,
	saveConfirmationMessageFormAction,
	updateSelectionTypeFormAction,
} from "../actions";
import type { RegFormState } from "../form-helpers";

const areaClass =
	"rounded-xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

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

export type SelectionValues = {
	id?: string;
	name: string;
	description: string;
	price: string;
	capacity: string;
	leadersOnly: boolean;
	/** Age / grade boxes (docs/07 § 114): "" = no limit, grade "K" = 0. */
	minAge?: string;
	maxAge?: string;
	minGrade?: string;
	maxGrade?: string;
};

/** Add a selection type (pass registrationId) or edit one (initial.id). */
export function SelectionTypeForm(p: {
	registrationId?: string;
	initial?: SelectionValues;
}) {
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		p.initial?.id ? updateSelectionTypeFormAction : addSelectionTypeFormAction,
		{ attempt: 0 },
	);
	const v = p.initial ?? {
		name: "",
		description: "",
		price: "",
		capacity: "",
		leadersOnly: false,
	};
	const k = v.id ?? "new";
	const saved = Boolean(v.id) && state.attempt > 0 && !state.error;
	return (
		<form
			key={v.id ? "edit" : state.error ? "err" : state.attempt}
			action={action}
			className="flex flex-col gap-3"
		>
			{v.id ? <input type="hidden" name="id" value={v.id} /> : null}
			{p.registrationId ? (
				<input type="hidden" name="registrationId" value={p.registrationId} />
			) : null}
			<Alert text={state.error} />
			{saved ? (
				<p role="status" className="rounded-xl bg-hc-teal/15 p-2 text-sm">
					Saved.
				</p>
			) : null}
			<div className="grid gap-3 sm:grid-cols-[1fr_8rem_8rem]">
				<div className="flex flex-col gap-1">
					<label htmlFor={`${k}-name`} className="font-medium text-sm">
						Name
					</label>
					<Input
						id={`${k}-name`}
						name="name"
						required
						maxLength={80}
						defaultValue={v.name}
						placeholder="e.g. Student"
						aria-invalid={state.field === "name"}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label htmlFor={`${k}-price`} className="font-medium text-sm">
						Price
					</label>
					<Input
						id={`${k}-price`}
						name="price"
						inputMode="decimal"
						defaultValue={v.price}
						placeholder="Free"
						aria-invalid={state.field === "price"}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label htmlFor={`${k}-cap`} className="font-medium text-sm">
						Spots
					</label>
					<Input
						id={`${k}-cap`}
						name="capacity"
						type="number"
						min={1}
						inputMode="numeric"
						defaultValue={v.capacity}
						placeholder="No limit"
						aria-invalid={state.field === "capacity"}
					/>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label htmlFor={`${k}-desc`} className="font-medium text-sm">
					Description (optional)
				</label>
				<textarea
					id={`${k}-desc`}
					name="description"
					rows={2}
					maxLength={500}
					defaultValue={v.description}
					placeholder="e.g. Grades 6–12. Includes meals and a T-shirt."
					className={areaClass}
				/>
			</div>
			<details
				className="rounded-2xl border border-border p-3"
				open={Boolean(v.minAge || v.maxAge || v.minGrade || v.maxGrade)}
			>
				<summary className="cursor-pointer font-medium text-sm">
					Age or grade limit (optional)
				</summary>
				<p className="mt-2 text-muted-foreground text-sm">
					Only people this age (on the event's first day) or in these school
					grades can pick it. Grades follow the Texas cut-off from their
					birthday; type K for kindergarten. Leaders can still add anyone.
				</p>
				<div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
					{(
						[
							["minAge", "Youngest age", "e.g. 12", v.minAge],
							["maxAge", "Oldest age", "e.g. 18", v.maxAge],
							["minGrade", "Lowest grade", "e.g. 6", v.minGrade],
							["maxGrade", "Highest grade", "e.g. 12", v.maxGrade],
						] as const
					).map(([name, label, hint, value]) => (
						<div key={name} className="flex min-w-0 flex-col gap-1">
							<label htmlFor={`${k}-${name}`} className="font-medium text-sm">
								{label}
							</label>
							<Input
								id={`${k}-${name}`}
								name={name}
								inputMode={name.endsWith("Grade") ? "text" : "numeric"}
								maxLength={3}
								defaultValue={value ?? ""}
								placeholder={hint}
								aria-invalid={state.field === name}
							/>
						</div>
					))}
				</div>
			</details>
			<label className="flex items-start gap-3 text-sm">
				<input
					type="checkbox"
					name="leadersOnly"
					defaultChecked={v.leadersOnly}
					className="mt-0.5 size-5 accent-[var(--color-hc-teal)]"
				/>
				<span>
					<span className="font-medium">Leaders only</span>
					<span className="block text-muted-foreground">
						Hidden from the sign-up page. Only staff can put people in it (e.g.
						a free staff spot).
					</span>
				</span>
			</label>
			<Button
				type="submit"
				variant={v.id ? "outline" : "default"}
				disabled={pending}
				className="w-fit"
			>
				{pending ? "Saving…" : v.id ? "Save" : "Add selection type"}
			</Button>
		</form>
	);
}

export function ConfirmationForm(p: { id: string; message: string }) {
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		saveConfirmationMessageFormAction,
		{ attempt: 0 },
	);
	return (
		<form action={action} className="flex flex-col gap-3">
			<input type="hidden" name="id" value={p.id} />
			<Alert text={state.error} />
			<label htmlFor="conf-msg" className="font-medium text-sm">
				Message
			</label>
			<textarea
				id="conf-msg"
				name="message"
				rows={6}
				maxLength={4000}
				defaultValue={p.message}
				placeholder={
					"e.g. Thanks for registering! We'll meet in the church parking lot at 7 AM. Please bring a packed lunch."
				}
				className={areaClass}
			/>
			<p className="text-muted-foreground text-xs">
				Shown right after someone registers and in their confirmation email.
			</p>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : "Save message"}
			</Button>
		</form>
	);
}
