"use client";

// The Register screen (docs/07 § 56), step by step like a phone app:
//   1. Selections — how many of each kind (Student, Leader…), and the
//      contact (signed in: your name and email, nothing to type; guest:
//      type your details).
//   2. Attendees — pick who fills each spot from your family (members).
//   3. Add-ons — extras per person (T-shirt…), if there are any (§ 57).
//   4. Questions — per person, then once for the registration.
//   5. Forms — waivers to read, tick and sign with a typed name (§ 58).
//   6. Review — who, what, total, discount code, ask for help paying.
// One form holds every step (finished steps fold up with an Edit link), so
// what's typed survives going back. Each step is checked before Next.

import { CheckCircle2, Hourglass, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useActionState, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { GuestFields } from "@/modules/guests/components/guest-fields";
import {
	type GuestSignupState,
	guestSignUpFormAction,
	type SignupFormState,
	signUpFormAction,
} from "../actions";
import type { SignupForm } from "../extras-queries";
import type { FamilyMember } from "../family";
import type { SignupMoney } from "../money-queries";
import type { SelectionOption } from "../queries";
import { formatCost, type Question } from "../rules";
import { Answer } from "./answer";

type Common = {
	registrationId: string;
	selections: SelectionOption[];
	questions: Question[];
	registrationQuestions: Question[];
	waitlistEnabled: boolean;
	confirmationMessage: string | null;
	money: SignupMoney;
	/** Waivers to agree to (docs/07 § 58). */
	forms: SignupForm[];
	/** Back to the event page. */
	doneHref: string;
};

type Props = Common &
	(
		| {
				kind: "member";
				/** Family not yet registered (self first). */
				people: FamilyMember[];
				contact: { name: string; email: string | null };
				profileHref: string;
				/** "Add a child to my family" (household grown-ups), back here after. */
				addPersonHref?: string | null;
		  }
		| { kind: "guest" }
	);

type Slot = { key: string; selId: string; label: string };

const initials = (name: string) =>
	name
		.split(/\s+/)
		.map((w) => w[0] ?? "")
		.join("")
		.slice(0, 2)
		.toUpperCase();

function validate(el: HTMLElement | null): boolean {
	if (!el) return true;
	for (const x of el.querySelectorAll<
		HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
	>("input,select,textarea")) {
		if (!x.checkValidity()) {
			x.reportValidity();
			return false;
		}
	}
	return true;
}

export function RegisterFlow(p: Props) {
	const member = p.kind === "member";
	const [mState, mAction, mPending] = useActionState<SignupFormState, FormData>(
		signUpFormAction,
		{ attempt: 0 },
	);
	const [gState, gAction, gPending] = useActionState<
		GuestSignupState,
		FormData
	>(guestSignUpFormAction, { attempt: 0 });
	const state = member ? mState : gState;
	const pending = member ? mPending : gPending;
	const result = member ? mState.result : gState.done;

	const implicit = p.selections.length === 1 && p.selections[0].id === "";
	const maxTotal = member ? p.people.length : 1;
	const [counts, setCounts] = useState<Record<string, number>>(() =>
		implicit || p.selections.length === 1 ? { [p.selections[0].id]: 1 } : {},
	);
	const total = Object.values(counts).reduce((a, b) => a + b, 0);
	const slots: Slot[] = useMemo(
		() =>
			p.selections.flatMap((s) =>
				Array.from({ length: counts[s.id] ?? 0 }, (_, i) => ({
					key: `${s.id || "std"}-${i}`,
					selId: s.id,
					label: implicit
						? `Attendee ${i + 1}`
						: `${s.name} ${(counts[s.id] ?? 0) > 1 ? i + 1 : ""}`.trim(),
				})),
			),
		[p.selections, counts, implicit],
	);
	const [picks, setPicks] = useState<Record<string, string>>({});
	const hasQuestions = p.questions.length + p.registrationQuestions.length > 0;
	const addOns = p.money.addOns;
	/** personId → ticked add-on ids (kept in state, so a failed submit keeps them). */
	const [addOnPicks, setAddOnPicks] = useState<Record<string, string[]>>({});
	const steps = [
		"selections",
		...(member ? ["attendees"] : []),
		...(addOns.length ? ["addons"] : []),
		...(hasQuestions ? ["questions"] : []),
		...(p.forms.length ? ["forms"] : []),
		"review",
	] as const;
	type Step = (typeof steps)[number];
	const [step, setStep] = useState<Step>("selections");
	const at = steps.indexOf(step);
	const refs = useRef<Record<string, HTMLDivElement | null>>({});

	const people = member ? p.people : [];
	const byId = new Map(people.map((m) => [m.id, m]));
	const chosen = slots.map((s) => ({ slot: s, personId: picks[s.key] ?? "" }));
	const priceOf = (selId: string) =>
		p.selections.find((s) => s.id === selId)?.priceCents ?? null;
	const addOnPrice = (id: string) =>
		addOns.find((a) => a.id === id)?.priceCents ?? 0;
	/** Who's on the form: family members, or the guest. */
	const attendees = member
		? chosen.filter((c) => c.personId)
		: slots.slice(0, 1).map((slot) => ({ slot, personId: "guest" }));
	const extrasOf = (personId: string) =>
		(addOnPicks[personId] ?? []).filter((id) =>
			addOns.some((a) => a.id === id),
		);
	const totalCents = attendees.reduce(
		(a, c) =>
			a +
			(priceOf(c.slot.selId) ?? 0) +
			extrasOf(c.personId).reduce((x, id) => x + addOnPrice(id), 0),
		0,
	);
	const payNote =
		p.money.paymentInstructions || "Pay at the event or the church office.";
	const toggleAddOn = (personId: string, id: string, on: boolean) =>
		setAddOnPicks((x) => {
			const list = new Set(x[personId] ?? []);
			if (on) list.add(id);
			else list.delete(id);
			return { ...x, [personId]: [...list] };
		});
	/** How many of an add-on are ticked on this form. */
	const tickedCount = (id: string) =>
		attendees.filter((c) => extrasOf(c.personId).includes(id)).length;
	const waitFor = p.selections.filter(
		(s) => s.spotsLeft !== null && (counts[s.id] ?? 0) > s.spotsLeft,
	);

	const fillPicks = () => {
		setPicks((prev) => {
			const next: Record<string, string> = {};
			const used = new Set<string>();
			for (const s of slots) {
				const v = prev[s.key];
				if (v && byId.has(v) && !used.has(v)) {
					next[s.key] = v;
					used.add(v);
				}
			}
			for (const s of slots) {
				if (next[s.key]) continue;
				const free = people.find((m) => !used.has(m.id));
				if (free) {
					next[s.key] = free.id;
					used.add(free.id);
				}
			}
			return next;
		});
	};

	const next = () => {
		if (!validate(refs.current[step])) return;
		if (step === "selections" && total === 0) return;
		if (step === "attendees") {
			const ids = chosen.map((c) => c.personId);
			if (ids.some((x) => !x) || new Set(ids).size !== ids.length) return;
		}
		const n = steps[at + 1];
		if (n === "attendees") fillPicks();
		if (n) setStep(n);
	};

	if (result) {
		const awaiting = Boolean(result.awaiting);
		const waiting =
			awaiting ||
			(result.waitlisted.length > 0 && result.confirmed.length === 0);
		return (
			<div className="flex flex-col gap-4">
				<div
					role="status"
					className={`flex flex-col gap-2 rounded-3xl p-5 ${waiting ? "bg-hc-sun/30" : "bg-hc-teal/15"}`}
				>
					<p className="flex items-center gap-2 font-bold font-heading text-xl">
						{waiting ? (
							<Hourglass className="size-6" aria-hidden />
						) : (
							<CheckCircle2 className="size-6 text-hc-accent" aria-hidden />
						)}
						{awaiting
							? "Registration received"
							: waiting
								? "You're on the waitlist"
								: "You're registered!"}
					</p>
					{awaiting ? (
						<p className="text-sm">
							A leader will look it over and email you once it's approved.
						</p>
					) : null}
					{result.number ? (
						<p className="text-sm">Registration #{result.number}</p>
					) : null}
					{result.confirmed.length ? (
						<p className="text-sm">
							<strong>Confirmed:</strong> {result.confirmed.join(", ")}
						</p>
					) : null}
					{result.waitlisted.length ? (
						<p className="text-sm">
							<strong>Waitlist:</strong> {result.waitlisted.join(", ")} — we'll
							email you if a spot opens.
						</p>
					) : null}
					{result.discountCents ? (
						<p className="text-sm">
							Discount: −{formatCost(result.discountCents)}
						</p>
					) : null}
					{result.totalCents ? (
						<p className="text-sm">
							<strong>Total: {formatCost(result.totalCents)}</strong> —{" "}
							{payNote}
						</p>
					) : null}
					{result.ticketCode && !awaiting && result.confirmed.length ? (
						<p className="text-sm">
							Your ticket code:{" "}
							<strong className="tracking-widest">
								{result.ticketCode.slice(0, 4)}-{result.ticketCode.slice(4)}
							</strong>
							{member ? " — the QR code is on the event page." : ""}
						</p>
					) : null}
					{!member && gState.done?.email ? (
						<p className="text-sm">
							We sent the details to {gState.done.email}.
						</p>
					) : null}
				</div>
				{p.confirmationMessage ? (
					<p className="whitespace-pre-wrap rounded-3xl border border-border bg-card p-5 text-sm">
						{p.confirmationMessage}
					</p>
				) : null}
				<Button asChild variant="outline" className="w-fit">
					<Link href={p.doneHref}>Back to the event</Link>
				</Button>
			</div>
		);
	}

	const values = (member ? mState.values : gState.values) || {};
	const stepShell = (
		key: Step,
		title: string,
		subtitle: string,
		summary: React.ReactNode,
		body: React.ReactNode,
	) => {
		const i = steps.indexOf(key);
		const on = key === step;
		const done = i < at;
		return (
			<li className="relative flex gap-4 pb-8 last:pb-0">
				<span
					aria-hidden
					className={`absolute top-6 bottom-0 left-[9px] w-0.5 ${i < steps.length - 1 ? (done ? "bg-hc-teal" : "bg-border") : ""}`}
				/>
				<span
					aria-hidden
					className={`relative mt-1 size-5 shrink-0 rounded-full border-2 ${
						on || done
							? "border-hc-teal bg-hc-teal"
							: "border-border bg-background"
					}`}
				/>
				<div className="min-w-0 flex-1">
					<div className="flex items-baseline justify-between gap-2">
						<h2
							className={`font-bold font-heading text-lg ${on || done ? "" : "text-muted-foreground"}`}
						>
							{title}
						</h2>
						{done ? (
							<button
								type="button"
								onClick={() => setStep(key)}
								className="text-hc-accent text-sm hover:underline"
							>
								Edit
							</button>
						) : null}
					</div>
					{on ? (
						<p className="text-muted-foreground text-sm">{subtitle}</p>
					) : null}
					{done ? (
						<div className="text-muted-foreground text-sm">{summary}</div>
					) : null}
					<div
						ref={(el) => {
							refs.current[key] = el;
						}}
						hidden={!on}
						className={on ? "mt-3 flex flex-col gap-4" : "hidden"}
					>
						{body}
						{key !== "review" ? (
							<Button
								type="button"
								onClick={next}
								className="w-fit rounded-full px-8"
							>
								Next
							</Button>
						) : null}
					</div>
				</div>
			</li>
		);
	};

	return (
		<form
			action={member ? mAction : gAction}
			noValidate
			className="flex flex-col gap-4"
		>
			<input type="hidden" name="registrationId" value={p.registrationId} />
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}
			<ol className="flex flex-col">
				{stepShell(
					"selections",
					"Selections",
					implicit
						? "How many are you registering?"
						: "How many are you registering for?",
					<>
						{p.selections
							.filter((s) => counts[s.id])
							.map((s) => `${counts[s.id]} × ${implicit ? "attendee" : s.name}`)
							.join(", ")}
						{member ? ` · ${p.contact.name}` : ""}
					</>,
					<>
						{maxTotal === 0 ? (
							<p className="rounded-2xl bg-muted p-3 text-sm">
								Everyone in your family is already registered.
								{member && p.addPersonHref ? (
									<>
										{" "}
										<a
											href={p.addPersonHref}
											className="font-semibold underline"
										>
											Add a child to my family
										</a>
									</>
								) : null}
							</p>
						) : (
							<ul className="flex flex-col gap-2">
								{p.selections.map((s) => {
									const n = counts[s.id] ?? 0;
									const full = s.spotsLeft === 0;
									const blocked = full && !p.waitlistEnabled;
									const set = (v: number) =>
										setCounts((c) => ({ ...c, [s.id]: Math.max(0, v) }));
									return (
										<li
											key={s.id || "std"}
											className="flex items-center justify-between gap-3 rounded-2xl bg-muted/60 px-4 py-3"
										>
											<span className="min-w-0">
												<span className="block font-medium">
													{implicit ? "Attendees" : s.name}
												</span>
												<span className="block text-muted-foreground text-xs">
													{formatCost(s.priceCents)}
													{full
														? p.waitlistEnabled
															? " · Full — waitlist"
															: " · Full"
														: s.spotsLeft !== null && s.spotsLeft <= 10
															? ` · ${s.spotsLeft} left`
															: ""}
													{s.limitsText ? ` · ${s.limitsText}` : ""}
												</span>
											</span>
											<span className="flex shrink-0 items-center overflow-hidden rounded-xl border border-border bg-background">
												<button
													type="button"
													onClick={() => set(n - 1)}
													disabled={n === 0}
													aria-label={`One fewer ${s.name}`}
													className="flex size-10 items-center justify-center disabled:opacity-30"
												>
													<Minus className="size-4" aria-hidden />
												</button>
												<span
													className="w-10 text-center tabular-nums"
													aria-live="polite"
												>
													{n}
												</span>
												<button
													type="button"
													onClick={() => set(n + 1)}
													disabled={blocked || total >= maxTotal}
													aria-label={`One more ${s.name}`}
													className="flex size-10 items-center justify-center disabled:opacity-30"
												>
													<Plus className="size-4" aria-hidden />
												</button>
											</span>
										</li>
									);
								})}
							</ul>
						)}
						{waitFor.length ? (
							<p className="rounded-2xl bg-hc-sun/30 p-3 text-sm">
								{waitFor.map((s) => s.name).join(", ")}{" "}
								{waitFor.length === 1 ? "doesn't" : "don't"} have enough spots —
								the rest will go on the waitlist.
							</p>
						) : null}
						{!member && total >= 1 && p.selections.length > 1 ? (
							<p className="text-muted-foreground text-xs">
								Guests register themselves. To register your family, log in.
							</p>
						) : null}
						<div className="flex flex-col gap-3">
							<h3 className="font-bold font-heading">Contact information</h3>
							{member ? (
								<>
									<p className="text-muted-foreground text-sm">
										Emails about this registration go to you. Something wrong?{" "}
										<Link
											href={p.profileHref}
											className="text-hc-accent hover:underline"
										>
											Update your profile
										</Link>
										.
									</p>
									<div className="flex items-center gap-3 rounded-2xl bg-muted/60 p-4">
										<span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-background font-semibold text-muted-foreground">
											{initials(p.contact.name)}
										</span>
										<span className="min-w-0">
											<span className="block font-bold">{p.contact.name}</span>
											<span className="block truncate text-muted-foreground text-sm">
												{p.contact.email ?? "No email on file"}
											</span>
										</span>
									</div>
								</>
							) : (
								<GuestFields values={values} />
							)}
						</div>
					</>,
				)}

				{member
					? stepShell(
							"attendees",
							"Attendees",
							"Who's coming?",
							chosen
								.map((c) => byId.get(c.personId)?.name)
								.filter(Boolean)
								.join(", "),
							<ul className="flex flex-col gap-2">
								{chosen.map(({ slot, personId }) => (
									<li
										key={slot.key}
										className="flex flex-col gap-1.5 rounded-2xl bg-muted/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
									>
										<label
											htmlFor={`pick-${slot.key}`}
											className="font-medium text-sm"
										>
											{slot.label}
										</label>
										<select
											id={`pick-${slot.key}`}
											value={personId}
											required
											onChange={(e) =>
												setPicks((x) => ({ ...x, [slot.key]: e.target.value }))
											}
											className="h-10 rounded-xl border border-input bg-background px-3 text-sm sm:w-64"
										>
											<option value="">Choose…</option>
											{people.map((m) => {
												const taken = chosen.some(
													(c) => c.personId === m.id && c.slot.key !== slot.key,
												);
												return (
													<option key={m.id} value={m.id} disabled={taken}>
														{m.name}
														{m.isSelf ? " (you)" : m.isChild ? " (child)" : ""}
													</option>
												);
											})}
										</select>
										{personId ? (
											<>
												<input
													type="hidden"
													name="personIds"
													value={personId}
												/>
												{slot.selId ? (
													<input
														type="hidden"
														name={`sel:${personId}`}
														value={slot.selId}
													/>
												) : null}
											</>
										) : null}
									</li>
								))}
								{p.addPersonHref ? (
									<li>
										<a
											href={p.addPersonHref}
											className="inline-flex h-11 items-center gap-2 rounded-full border border-border px-4 font-semibold text-sm hover:bg-muted"
										>
											+ Add a child to my family
										</a>
									</li>
								) : null}
							</ul>,
						)
					: null}
				{!member && slots[0]?.selId ? (
					<input type="hidden" name="sel:guest" value={slots[0].selId} />
				) : null}

				{addOns.length
					? stepShell(
							"addons",
							"Add-ons",
							"Anything extra? Pick for each person.",
							attendees
								.flatMap((c) =>
									extrasOf(c.personId).map(
										(id) => addOns.find((a) => a.id === id)?.name,
									),
								)
								.filter(Boolean)
								.join(", ") || "None",
							attendees.map(({ slot, personId }) => (
								<fieldset
									key={`${slot.key}-${personId}`}
									className="flex flex-col gap-2 rounded-2xl bg-muted/60 p-4"
								>
									<legend className="font-bold font-heading text-sm">
										{member ? byId.get(personId)?.name : "You"}
									</legend>
									{addOns.map((a) => {
										const checked = extrasOf(personId).includes(a.id);
										const soldOut =
											a.left !== null &&
											!checked &&
											tickedCount(a.id) >= a.left;
										return (
											<label
												key={a.id}
												className={`flex items-start gap-3 rounded-xl bg-background px-3 py-2.5 text-sm ${soldOut ? "opacity-50" : ""}`}
											>
												<input
													type="checkbox"
													name={`addon:${personId}:${a.id}`}
													checked={checked}
													disabled={soldOut}
													onChange={(e) =>
														toggleAddOn(personId, a.id, e.target.checked)
													}
													className="mt-0.5 size-5 accent-[var(--color-hc-teal)]"
												/>
												<span className="min-w-0 flex-1">
													<span className="block font-medium">{a.name}</span>
													{a.description ? (
														<span className="block text-muted-foreground text-xs">
															{a.description}
														</span>
													) : null}
													{a.left !== null && a.left <= 10 ? (
														<span className="block text-muted-foreground text-xs">
															{a.left === 0 ? "Sold out" : `${a.left} left`}
														</span>
													) : null}
												</span>
												<span className="tabular-nums">
													{formatCost(a.priceCents)}
												</span>
											</label>
										);
									})}
								</fieldset>
							)),
						)
					: null}

				{hasQuestions
					? stepShell(
							"questions",
							"Questions",
							"A few things we'd like to know.",
							"Answered",
							<>
								{p.questions.length
									? (member
											? chosen.filter((c) => c.personId)
											: [{ slot: slots[0], personId: "guest" }]
										).map(({ slot, personId }) => (
											<fieldset
												key={`${slot?.key}-${personId}`}
												className="flex flex-col gap-3 rounded-2xl bg-muted/60 p-4"
											>
												<legend className="font-bold font-heading text-sm">
													{member ? byId.get(personId)?.name : "You"}
												</legend>
												{p.questions.map((q) => (
													<Answer
														key={q.id}
														q={q}
														personId={personId}
														value={values[`a:${personId}:${q.id}`] ?? ""}
													/>
												))}
											</fieldset>
										))
									: null}
								{p.registrationQuestions.length ? (
									<fieldset className="flex flex-col gap-3 rounded-2xl bg-muted/60 p-4">
										<legend className="font-bold font-heading text-sm">
											About this registration
										</legend>
										{p.registrationQuestions.map((q) => (
											<Answer
												key={q.id}
												q={q}
												personId="_"
												name={`r:${q.id}`}
												value={values[`r:${q.id}`] ?? ""}
											/>
										))}
									</fieldset>
								) : null}
							</>,
						)
					: null}

				{p.forms.length
					? stepShell(
							"forms",
							p.forms.length === 1 ? p.forms[0].title : "Forms",
							"Please read and agree.",
							"Signed",
							<>
								{p.forms.map((f) => (
									<div
										key={f.id}
										className="flex flex-col gap-3 rounded-2xl bg-muted/60 p-4 text-sm"
									>
										{p.forms.length > 1 ? (
											<p className="font-bold font-heading">{f.title}</p>
										) : null}
										<div
											className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border bg-background p-3 leading-relaxed"
											// biome-ignore lint/a11y/noNoninteractiveTabindex: lets keyboard users scroll the form text.
											tabIndex={0}
										>
											{f.body}
										</div>
										<label className="flex items-start gap-3">
											<input
												type="checkbox"
												name={`agree:${f.id}`}
												required
												defaultChecked={values[`agree:${f.id}`] === "on"}
												className="mt-0.5 size-5 shrink-0 accent-[var(--color-hc-teal)]"
											/>
											<span>I have read and agree to {f.title}.</span>
										</label>
									</div>
								))}
								<label className="flex flex-col gap-1.5 text-sm">
									<span className="font-medium">
										Type your full name to sign
									</span>
									<input
										name="signedName"
										required
										minLength={2}
										maxLength={120}
										autoComplete="name"
										defaultValue={values.signedName ?? ""}
										aria-invalid={state.field === "agreement" || undefined}
										className="h-10 rounded-xl border border-input bg-background px-3 font-serif italic sm:w-80"
									/>
									<span className="text-muted-foreground text-xs">
										Typing your name counts as your signature
										{member ? " for everyone you're registering" : ""}.
									</span>
								</label>
							</>,
						)
					: null}

				{stepShell(
					"review",
					"Review",
					"Check everything, then register.",
					null,
					<>
						<ul className="flex flex-col divide-y divide-border rounded-2xl bg-muted/60 px-4">
							{(member
								? chosen
								: slots.map((slot) => ({ slot, personId: "guest" }))
							).map(({ slot, personId }) => (
								<li
									key={slot.key}
									className="flex items-center justify-between gap-3 py-3 text-sm"
								>
									<span className="min-w-0">
										<span className="block font-medium">
											{member ? byId.get(personId)?.name : "You"}
										</span>
										{!implicit ? (
											<span className="block text-muted-foreground text-xs">
												{p.selections.find((s) => s.id === slot.selId)?.name}
											</span>
										) : null}
									</span>
									<span className="text-right tabular-nums">
										{formatCost(priceOf(slot.selId))}
										{extrasOf(personId).map((id) => (
											<span
												key={id}
												className="block text-muted-foreground text-xs"
											>
												+ {addOns.find((a) => a.id === id)?.name}{" "}
												{formatCost(addOnPrice(id))}
											</span>
										))}
									</span>
								</li>
							))}
							{totalCents ? (
								<li className="flex items-center justify-between py-3 font-bold">
									<span>Total</span>
									<span className="tabular-nums">{formatCost(totalCents)}</span>
								</li>
							) : null}
						</ul>
						{p.money.hasCodes && totalCents ? (
							<div className="flex flex-col gap-1.5">
								<label htmlFor="discountCode" className="font-medium text-sm">
									Discount code{" "}
									<span className="font-normal text-muted-foreground">
										(optional)
									</span>
								</label>
								<input
									id="discountCode"
									name="discountCode"
									defaultValue={values.discountCode ?? ""}
									autoCapitalize="characters"
									autoComplete="off"
									maxLength={40}
									aria-invalid={state.field === "discountCode" || undefined}
									className="h-10 rounded-xl border border-input bg-background px-3 text-sm uppercase sm:w-64"
								/>
								<span className="text-muted-foreground text-xs">
									It comes off when you register.
								</span>
							</div>
						) : null}
						{p.money.scholarshipsEnabled && totalCents ? (
							<details
								className="rounded-2xl bg-muted/60 p-4 text-sm"
								open={values.scholarshipRequested === "on"}
							>
								<summary className="cursor-pointer font-medium">
									Need help paying?
								</summary>
								<div className="mt-3 flex flex-col gap-3">
									{p.money.scholarshipInfo ? (
										<p className="whitespace-pre-wrap text-muted-foreground">
											{p.money.scholarshipInfo}
										</p>
									) : null}
									<label className="flex items-center gap-3">
										<input
											type="checkbox"
											name="scholarshipRequested"
											defaultChecked={values.scholarshipRequested === "on"}
											className="size-5 accent-[var(--color-hc-teal)]"
										/>
										Ask for a scholarship
									</label>
									<label className="flex flex-col gap-1.5">
										<span className="font-medium">
											Anything you'd like us to know?{" "}
											<span className="font-normal text-muted-foreground">
												(optional, only seen by staff)
											</span>
										</span>
										<textarea
											name="scholarshipNote"
											rows={3}
											maxLength={1000}
											defaultValue={values.scholarshipNote ?? ""}
											className="rounded-xl border border-input bg-background p-3"
										/>
									</label>
								</div>
							</details>
						) : null}
						{totalCents ? (
							<p className="whitespace-pre-wrap text-muted-foreground text-sm">
								{payNote}
							</p>
						) : null}
						<Button
							type="submit"
							disabled={pending || total === 0}
							className="w-fit rounded-full px-8"
						>
							{pending
								? "Registering…"
								: waitFor.length &&
										waitFor.length ===
											p.selections.filter((s) => counts[s.id]).length
									? "Join the waitlist"
									: "Register"}
						</Button>
					</>,
				)}
			</ol>
		</form>
	);
}
