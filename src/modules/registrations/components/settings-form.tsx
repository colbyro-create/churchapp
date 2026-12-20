"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	addQuestionFormAction,
	saveRegistrationSettingsFormAction,
	updateQuestionFormAction,
} from "../actions";
import type { RegFormState } from "../form-helpers";
import { hasOptions, QUESTION_KINDS, type QuestionKindName } from "../rules";

const selectClass =
	"h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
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

export type SettingsValues = {
	id: string;
	capacity: string;
	waitlistEnabled: boolean;
	opensAt: string;
	closesAt: string;
	mode: "person" | "family";
	cost: string;
	instructions: string;
};

export function SettingsForm({
	initial,
	hasSelectionTypes = false,
}: {
	initial: SettingsValues;
	/** Prices then live on each selection type (docs/07 § 56). */
	hasSelectionTypes?: boolean;
}) {
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		saveRegistrationSettingsFormAction,
		{ attempt: 0 },
	);
	const v = initial;
	return (
		<form action={action} className="flex flex-col gap-4">
			<input type="hidden" name="id" value={v.id} />
			<Alert text={state.error} />
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label htmlFor="rs-cap" className="font-medium text-sm">
						Spots
					</label>
					<Input
						id="rs-cap"
						name="capacity"
						type="number"
						min={1}
						inputMode="numeric"
						defaultValue={v.capacity}
						placeholder="No limit"
						aria-invalid={state.field === "capacity"}
					/>
					<p className="text-muted-foreground text-xs">
						How many people. Leave blank for no limit.
					</p>
				</div>
				{hasSelectionTypes ? (
					<div className="flex flex-col gap-1">
						<span className="font-medium text-sm">Cost</span>
						<input type="hidden" name="cost" value={v.cost} />
						<p className="text-muted-foreground text-sm">
							Each selection type has its own price.
						</p>
					</div>
				) : (
					<div className="flex flex-col gap-1">
						<label htmlFor="rs-cost" className="font-medium text-sm">
							Cost
						</label>
						<Input
							id="rs-cost"
							name="cost"
							inputMode="decimal"
							defaultValue={v.cost}
							placeholder="Free"
							aria-invalid={state.field === "cost"}
						/>
						<p className="text-muted-foreground text-xs">
							Per person. For different prices (Student, Leader…), add selection
							types.
						</p>
					</div>
				)}
			</div>
			<label className="flex items-start gap-3 text-sm">
				<input
					type="checkbox"
					name="waitlistEnabled"
					defaultChecked={v.waitlistEnabled}
					className="mt-0.5 size-5 accent-[var(--color-hc-teal)]"
				/>
				<span>
					<span className="font-medium">Waitlist when full</span>
					<span className="block text-muted-foreground">
						People can join a line; they move up automatically when someone
						cancels.
					</span>
				</span>
			</label>
			<fieldset className="flex flex-col gap-2 text-sm">
				<legend className="mb-1 font-medium">How do people sign up?</legend>
				<label className="flex items-start gap-3">
					<input
						type="radio"
						name="mode"
						value="person"
						defaultChecked={v.mode === "person"}
						className="mt-0.5 size-4 accent-[var(--color-hc-teal)]"
					/>
					<span>
						<span className="font-medium">One by one</span>
						<span className="block text-muted-foreground">
							Each person picked takes a spot (or waits) on their own.
						</span>
					</span>
				</label>
				<label className="flex items-start gap-3">
					<input
						type="radio"
						name="mode"
						value="family"
						defaultChecked={v.mode === "family"}
						className="mt-0.5 size-4 accent-[var(--color-hc-teal)]"
					/>
					<span>
						<span className="font-medium">As a family</span>
						<span className="block text-muted-foreground">
							Everyone picked gets in together or waits together.
						</span>
					</span>
				</label>
			</fieldset>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label htmlFor="rs-open" className="font-medium text-sm">
						Opens (optional)
					</label>
					<Input
						id="rs-open"
						name="opensAt"
						type="datetime-local"
						defaultValue={v.opensAt}
					/>
					<p className="text-muted-foreground text-xs">Blank = open now.</p>
				</div>
				<div className="flex flex-col gap-1">
					<label htmlFor="rs-close" className="font-medium text-sm">
						Closes (optional)
					</label>
					<Input
						id="rs-close"
						name="closesAt"
						type="datetime-local"
						defaultValue={v.closesAt}
						aria-invalid={state.field === "closesAt"}
					/>
					<p className="text-muted-foreground text-xs">
						Blank = when it starts (or never, with no date).
					</p>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label htmlFor="rs-instr" className="font-medium text-sm">
					Note for people who sign up (optional)
				</label>
				<textarea
					id="rs-instr"
					name="instructions"
					rows={3}
					maxLength={2000}
					defaultValue={v.instructions}
					placeholder="e.g. Bring a sleeping bag and a snack to share."
					className={areaClass}
				/>
				<p className="text-muted-foreground text-xs">
					Shown on the sign-up page and in the confirmation email.
				</p>
			</div>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : "Save settings"}
			</Button>
		</form>
	);
}

export type QuestionValues = {
	id?: string;
	label: string;
	kind: QuestionKindName;
	options: string;
	required: boolean;
};

/** Add a question (pass registrationId) or edit one (pass initial.id). */
export function QuestionForm(p: {
	registrationId?: string;
	initial?: QuestionValues;
	/** New questions: asked per person or once per registration. */
	scope?: "attendee" | "registration";
}) {
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		p.initial?.id ? updateQuestionFormAction : addQuestionFormAction,
		{ attempt: 0 },
	);
	// A new question's form clears after each add.
	return (
		<QuestionFields
			key={p.initial?.id ? "edit" : state.attempt}
			{...p}
			state={state}
			action={action}
			pending={pending}
		/>
	);
}

function QuestionFields(p: {
	registrationId?: string;
	initial?: QuestionValues;
	scope?: "attendee" | "registration";
	state: RegFormState;
	action: (f: FormData) => void;
	pending: boolean;
}) {
	const v = p.initial ?? {
		label: "",
		kind: "text" as const,
		options: "",
		required: false,
	};
	const [kind, setKind] = useState(v.kind);
	const k = v.id ?? "new";
	return (
		<form action={p.action} className="flex flex-col gap-3">
			{v.id ? <input type="hidden" name="id" value={v.id} /> : null}
			{p.registrationId ? (
				<input type="hidden" name="registrationId" value={p.registrationId} />
			) : null}
			{p.scope ? <input type="hidden" name="scope" value={p.scope} /> : null}
			<Alert text={p.state.error} />
			<div className="grid gap-2 sm:grid-cols-[1fr_11rem]">
				<label htmlFor={`${k}-label`} className="sr-only">
					Question
				</label>
				<Input
					id={`${k}-label`}
					name="label"
					required
					maxLength={200}
					defaultValue={v.label}
					placeholder="Question, e.g. T-shirt size"
				/>
				<label htmlFor={`${k}-kind`} className="sr-only">
					Answer type
				</label>
				<select
					id={`${k}-kind`}
					name="kind"
					value={kind}
					onChange={(e) => setKind(e.target.value as QuestionValues["kind"])}
					className={selectClass}
				>
					{QUESTION_KINDS.map((k) => (
						<option key={k.kind} value={k.kind}>
							{k.label}
						</option>
					))}
				</select>
			</div>
			{hasOptions(kind) ? (
				<div className="flex flex-col gap-1">
					<label htmlFor={`${k}-opts`} className="font-medium text-sm">
						Choices, one per line
					</label>
					<textarea
						id={`${k}-opts`}
						name="options"
						rows={3}
						defaultValue={v.options}
						placeholder={"Small\nMedium\nLarge"}
						className={areaClass}
					/>
				</div>
			) : null}
			<div className="flex flex-wrap items-center gap-4">
				<label className="flex items-center gap-2 text-sm">
					<input
						type="checkbox"
						name="required"
						defaultChecked={v.required}
						className="size-4 accent-[var(--color-hc-teal)]"
					/>
					Required
				</label>
				<Button
					type="submit"
					variant={v.id ? "outline" : "default"}
					disabled={p.pending}
				>
					{p.pending ? "Saving…" : v.id ? "Save question" : "Add question"}
				</Button>
			</div>
		</form>
	);
}
