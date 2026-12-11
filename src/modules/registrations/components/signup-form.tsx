"use client";

import { CheckCircle2, Hourglass } from "lucide-react";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type SignupFormState, signUpFormAction } from "../actions";
import type { FamilyMember } from "../family";
import type { Question } from "../rules";

const selectClass =
	"h-10 w-full rounded-xl border border-input bg-transparent px-3 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** Pick who's coming (you + your household), answer questions, sign up. */
export function SignupForm(p: {
	registrationId: string;
	people: FamilyMember[];
	questions: Question[];
	mode: "person" | "family";
	full: boolean;
}) {
	const [state, action, pending] = useActionState<SignupFormState, FormData>(
		signUpFormAction,
		{ attempt: 0 },
	);
	return (
		<div className="flex flex-col gap-3">
			{state.result ? <Result r={state.result} /> : null}
			{p.people.length ? (
				<Fields
					key={state.attempt}
					{...p}
					state={state}
					action={action}
					pending={pending}
				/>
			) : null}
		</div>
	);
}

function Result({ r }: { r: { confirmed: string[]; waitlisted: string[] } }) {
	return (
		<div role="status" className="flex flex-col gap-2">
			{r.confirmed.length ? (
				<p className="flex items-start gap-2 rounded-2xl bg-hc-teal/15 p-3 text-sm">
					<CheckCircle2
						className="size-5 shrink-0 text-hc-accent"
						aria-hidden="true"
					/>
					<span>
						<strong>You're in!</strong> {r.confirmed.join(", ")}{" "}
						{r.confirmed.length === 1 ? "is" : "are"} signed up.
					</span>
				</p>
			) : null}
			{r.waitlisted.length ? (
				<p className="flex items-start gap-2 rounded-2xl bg-hc-sun/30 p-3 text-sm">
					<Hourglass className="size-5 shrink-0" aria-hidden="true" />
					<span>
						<strong>On the waitlist.</strong> {r.waitlisted.join(", ")}{" "}
						{r.waitlisted.length === 1 ? "is" : "are"} waiting for a spot. We'll
						email you if one opens up.
					</span>
				</p>
			) : null}
		</div>
	);
}

function Fields(p: {
	registrationId: string;
	people: FamilyMember[];
	questions: Question[];
	mode: "person" | "family";
	full: boolean;
	state: SignupFormState;
	action: (f: FormData) => void;
	pending: boolean;
}) {
	const { state } = p;
	const self = p.people.find((m) => m.isSelf);
	const [picked, setPicked] = useState<string[]>(
		state.personIds ??
			(p.people.length === 1 ? [p.people[0].id] : self ? [self.id] : []),
	);
	const toggle = (id: string, on: boolean) =>
		setPicked((xs) => (on ? [...xs, id] : xs.filter((x) => x !== id)));
	const chosen = p.people.filter((m) => picked.includes(m.id));
	return (
		<form action={p.action} className="flex flex-col gap-4">
			<input type="hidden" name="registrationId" value={p.registrationId} />
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-1 font-medium text-sm">Who's coming?</legend>
				{p.people.map((m) => (
					<label
						key={m.id}
						className="flex min-h-11 items-center gap-3 rounded-xl border border-border px-3 text-sm"
					>
						<input
							type="checkbox"
							name="personIds"
							value={m.id}
							checked={picked.includes(m.id)}
							onChange={(e) => toggle(m.id, e.target.checked)}
							className="size-5 accent-[var(--color-hc-teal)]"
						/>
						<span className="font-medium">{m.name}</span>
						{m.isSelf ? (
							<span className="text-muted-foreground">(you)</span>
						) : m.isChild ? (
							<span className="text-muted-foreground">(child)</span>
						) : null}
					</label>
				))}
				{p.mode === "family" && p.people.length > 1 ? (
					<p className="text-muted-foreground text-xs">
						Everyone you pick signs up together — you'll all get in, or all wait
						together.
					</p>
				) : null}
			</fieldset>

			{p.questions.length
				? chosen.map((m) => (
						<fieldset
							key={m.id}
							className="flex flex-col gap-3 rounded-2xl bg-muted/50 p-3"
						>
							<legend className="px-1 font-bold font-heading text-sm">
								{m.name}
							</legend>
							{p.questions.map((q) => (
								<Answer
									key={q.id}
									q={q}
									personId={m.id}
									value={state.values?.[`a:${m.id}:${q.id}`] ?? ""}
								/>
							))}
						</fieldset>
					))
				: null}

			<Button
				type="submit"
				disabled={p.pending || chosen.length === 0}
				className="w-fit"
			>
				{p.pending
					? "Signing up…"
					: p.full
						? "Join the waitlist"
						: chosen.length > 1
							? `Sign up ${chosen.length} people`
							: "Sign up"}
			</Button>
		</form>
	);
}

export function Answer(p: { q: Question; personId: string; value: string }) {
	const { q } = p;
	const name = `a:${p.personId}:${q.id}`;
	const id = `${p.personId}-${q.id}`;
	const label = (
		<span className="font-medium text-sm">
			{q.label}
			{q.required ? (
				<span className="text-destructive"> *</span>
			) : (
				<span className="text-muted-foreground font-normal"> (optional)</span>
			)}
		</span>
	);
	if (q.kind === "yesno") {
		return (
			<fieldset className="flex flex-col gap-1">
				<legend>{label}</legend>
				<div className="flex gap-4 text-sm">
					{(["yes", "no"] as const).map((v) => (
						<label key={v} className="flex min-h-9 items-center gap-2">
							<input
								type="radio"
								name={name}
								value={v}
								defaultChecked={p.value === v}
								required={q.required}
								className="size-4 accent-[var(--color-hc-teal)]"
							/>
							{v === "yes" ? "Yes" : "No"}
						</label>
					))}
				</div>
			</fieldset>
		);
	}
	return (
		<div className="flex flex-col gap-1">
			<label htmlFor={id}>{label}</label>
			{q.kind === "choice" ? (
				<select
					id={id}
					name={name}
					defaultValue={p.value}
					required={q.required}
					className={selectClass}
				>
					<option value="">Choose…</option>
					{q.options.map((o) => (
						<option key={o} value={o}>
							{o}
						</option>
					))}
				</select>
			) : (
				<Input
					id={id}
					name={name}
					defaultValue={p.value}
					required={q.required}
					maxLength={1000}
					className="bg-background"
				/>
			)}
		</div>
	);
}
