"use client";

// Money forms (docs/07 § 57): add-ons, discounts, how-to-pay and
// scholarships set-up, and on one registration: record a payment or refund,
// apply a discount, give a scholarship. Payments are recorded by hand.

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { RegFormState } from "../form-helpers";
import {
	addAddOnFormAction,
	addDiscountFormAction,
	applyDiscountFormAction,
	grantScholarshipFormAction,
	recordPaymentFormAction,
	savePaymentSettingsFormAction,
	updateAddOnFormAction,
	updateDiscountFormAction,
} from "../money-actions";

export const areaClass =
	"rounded-xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
export const selectClass =
	"h-11 rounded-xl border border-input bg-transparent px-3 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function Status({
	state,
	saved,
}: {
	state: RegFormState;
	saved?: string;
}) {
	if (state.error) {
		return (
			<p
				role="alert"
				className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
			>
				{state.error}
			</p>
		);
	}
	if (saved && state.attempt > 0) {
		return (
			<p role="status" className="rounded-xl bg-hc-teal/15 p-2 text-sm">
				{saved}
			</p>
		);
	}
	return null;
}

export function Field(p: {
	id: string;
	label: string;
	hint?: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex min-w-0 flex-col gap-1">
			<label htmlFor={p.id} className="font-medium text-sm">
				{p.label}
				{p.hint ? (
					<span className="font-normal text-muted-foreground"> {p.hint}</span>
				) : null}
			</label>
			{p.children}
		</div>
	);
}

// ─── Add-ons ───────────────────────────────────────────────────────────────

export type AddOnValues = {
	id?: string;
	name: string;
	description: string;
	price: string;
	capacity: string;
};

export function AddOnForm(p: {
	registrationId: string;
	initial?: AddOnValues;
}) {
	const editing = Boolean(p.initial?.id);
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		editing ? updateAddOnFormAction : addAddOnFormAction,
		{ attempt: 0 },
	);
	const v = p.initial ?? { name: "", description: "", price: "", capacity: "" };
	const k = v.id ?? "new-addon";
	return (
		<form
			key={editing ? "edit" : state.error ? "err" : state.attempt}
			action={action}
			className="flex flex-col gap-3"
		>
			{v.id ? <input type="hidden" name="id" value={v.id} /> : null}
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<Status state={state} saved={editing ? "Saved." : undefined} />
			<div className="grid gap-3 sm:grid-cols-[1fr_8rem_8rem]">
				<Field id={`${k}-name`} label="Name">
					<Input
						id={`${k}-name`}
						name="name"
						required
						maxLength={80}
						defaultValue={v.name}
						placeholder="e.g. Camp T-shirt"
					/>
				</Field>
				<Field id={`${k}-price`} label="Price">
					<Input
						id={`${k}-price`}
						name="price"
						inputMode="decimal"
						defaultValue={v.price}
						placeholder="Free"
					/>
				</Field>
				<Field id={`${k}-cap`} label="How many">
					<Input
						id={`${k}-cap`}
						name="capacity"
						inputMode="numeric"
						defaultValue={v.capacity}
						placeholder="No limit"
					/>
				</Field>
			</div>
			<Field id={`${k}-desc`} label="Description" hint="(optional)">
				<textarea
					id={`${k}-desc`}
					name="description"
					rows={2}
					maxLength={500}
					defaultValue={v.description}
					placeholder="e.g. Adult sizes S–XXL. Pick your size at check-in."
					className={areaClass}
				/>
			</Field>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : editing ? "Save" : "Add add-on"}
			</Button>
		</form>
	);
}

// ─── Discounts ─────────────────────────────────────────────────────────────

export type DiscountValues = {
	id?: string;
	name: string;
	code: string;
	kind: "amount" | "percent";
	value: string;
	maxUses: string;
	expiresOn: string;
};

export function DiscountForm(p: {
	registrationId: string;
	initial?: DiscountValues;
}) {
	const editing = Boolean(p.initial?.id);
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		editing ? updateDiscountFormAction : addDiscountFormAction,
		{ attempt: 0 },
	);
	const v: DiscountValues = p.initial ?? {
		name: "",
		code: "",
		kind: "amount",
		value: "",
		maxUses: "",
		expiresOn: "",
	};
	const k = v.id ?? "new-discount";
	return (
		<form
			key={editing ? "edit" : state.error ? "err" : state.attempt}
			action={action}
			className="flex flex-col gap-3"
		>
			{v.id ? <input type="hidden" name="id" value={v.id} /> : null}
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<Status state={state} saved={editing ? "Saved." : undefined} />
			<div className="grid gap-3 sm:grid-cols-2">
				<Field id={`${k}-name`} label="Name">
					<Input
						id={`${k}-name`}
						name="name"
						required
						maxLength={80}
						defaultValue={v.name}
						placeholder="e.g. Early bird"
					/>
				</Field>
				<Field id={`${k}-code`} label="Code" hint="(blank = staff apply it)">
					<Input
						id={`${k}-code`}
						name="code"
						maxLength={40}
						defaultValue={v.code}
						placeholder="e.g. EARLYBIRD"
						className="uppercase"
						autoComplete="off"
					/>
				</Field>
			</div>
			<div className="grid gap-3 sm:grid-cols-[9rem_8rem_8rem_1fr]">
				<Field id={`${k}-kind`} label="Type">
					<select
						id={`${k}-kind`}
						name="kind"
						defaultValue={v.kind}
						className={selectClass}
					>
						<option value="amount">Dollars off</option>
						<option value="percent">Percent off</option>
					</select>
				</Field>
				<Field id={`${k}-value`} label="Amount">
					<Input
						id={`${k}-value`}
						name="value"
						required
						inputMode="decimal"
						defaultValue={v.value}
						placeholder="25 or 10"
					/>
				</Field>
				<Field id={`${k}-max`} label="Uses">
					<Input
						id={`${k}-max`}
						name="maxUses"
						inputMode="numeric"
						defaultValue={v.maxUses}
						placeholder="No limit"
					/>
				</Field>
				<Field id={`${k}-exp`} label="Code works through" hint="(optional)">
					<Input
						id={`${k}-exp`}
						name="expiresOn"
						type="date"
						defaultValue={v.expiresOn}
					/>
				</Field>
			</div>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : editing ? "Save" : "Add discount"}
			</Button>
		</form>
	);
}

// ─── How to pay + scholarships ─────────────────────────────────────────────

export function PaymentSettingsForm(p: {
	id: string;
	paymentInstructions: string;
	scholarshipsEnabled: boolean;
	scholarshipInfo: string;
}) {
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		savePaymentSettingsFormAction,
		{ attempt: 0 },
	);
	return (
		<form action={action} className="flex flex-col gap-4">
			<input type="hidden" name="id" value={p.id} />
			<Status state={state} saved="Saved." />
			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">How people pay</h3>
				<Field
					id="paymentInstructions"
					label="Payment instructions"
					hint="(shown before and after registering, and in the email)"
				>
					<textarea
						id="paymentInstructions"
						name="paymentInstructions"
						rows={3}
						maxLength={2000}
						defaultValue={p.paymentInstructions}
						placeholder="Pay at the event or the church office. Checks to Heart City Church."
						className={areaClass}
					/>
				</Field>
			</section>
			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Scholarships</h3>
				<label className="flex items-start gap-3 text-sm">
					<input
						type="checkbox"
						name="scholarshipsEnabled"
						defaultChecked={p.scholarshipsEnabled}
						className="mt-0.5 size-5 accent-[var(--color-hc-teal)]"
					/>
					<span>
						<span className="block font-medium">
							Let people ask for help paying
						</span>
						<span className="block text-muted-foreground">
							They tick a box (and can add a note) when they register. Only
							people who handle payments see requests; you decide how much to
							give on the registration.
						</span>
					</span>
				</label>
				<Field
					id="scholarshipInfo"
					label="Note next to the box"
					hint="(optional)"
				>
					<textarea
						id="scholarshipInfo"
						name="scholarshipInfo"
						rows={2}
						maxLength={1000}
						defaultValue={p.scholarshipInfo}
						placeholder="No one is turned away. We'll follow up privately."
						className={areaClass}
					/>
				</Field>
			</section>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : "Save"}
			</Button>
		</form>
	);
}

// ─── On one registration ───────────────────────────────────────────────────

export function RecordPaymentForm(p: {
	registrationId: string;
	submissionId: string;
	/** Prefill: the balance, as typed dollars. */
	balance: string;
	today: string;
}) {
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		recordPaymentFormAction,
		{ attempt: 0 },
	);
	return (
		<form
			key={state.error ? "err" : state.attempt}
			action={action}
			className="flex flex-col gap-3"
		>
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<input type="hidden" name="submissionId" value={p.submissionId} />
			<Status state={state} saved="Recorded." />
			<div className="grid gap-3 sm:grid-cols-[8rem_8rem_8rem_1fr]">
				<Field id="pay-kind" label="Type">
					<select id="pay-kind" name="kind" className={selectClass}>
						<option value="payment">Payment</option>
						<option value="refund">Refund</option>
					</select>
				</Field>
				<Field id="pay-amount" label="Amount">
					<Input
						id="pay-amount"
						name="amount"
						required
						inputMode="decimal"
						defaultValue={p.balance}
						placeholder="0.00"
					/>
				</Field>
				<Field id="pay-method" label="Method">
					<select id="pay-method" name="method" className={selectClass}>
						<option value="cash">Cash</option>
						<option value="check">Check</option>
						<option value="card">Card</option>
						<option value="online">Online</option>
						<option value="other">Other</option>
					</select>
				</Field>
				<Field id="pay-date" label="Received">
					<Input
						id="pay-date"
						name="receivedOn"
						type="date"
						required
						defaultValue={p.today}
					/>
				</Field>
			</div>
			<div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
				<Field id="pay-ref" label="Check / receipt #" hint="(optional)">
					<Input id="pay-ref" name="reference" maxLength={80} />
				</Field>
				<Field id="pay-note" label="Note" hint="(optional)">
					<Input id="pay-note" name="note" maxLength={500} />
				</Field>
			</div>
			<Button type="submit" disabled={pending} className="w-fit">
				{pending ? "Saving…" : "Record"}
			</Button>
		</form>
	);
}

export function ApplyDiscountForm(p: {
	registrationId: string;
	submissionId: string;
	discounts: { id: string; label: string }[];
}) {
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		applyDiscountFormAction,
		{ attempt: 0 },
	);
	return (
		<form action={action} className="flex flex-col gap-2">
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<input type="hidden" name="submissionId" value={p.submissionId} />
			<Status state={state} />
			<div className="flex flex-wrap items-end gap-2">
				<Field id="apply-discount" label="Discount">
					<select
						id="apply-discount"
						name="discountId"
						required
						className={selectClass}
					>
						{p.discounts.map((d) => (
							<option key={d.id} value={d.id}>
								{d.label}
							</option>
						))}
					</select>
				</Field>
				<Button type="submit" variant="outline" disabled={pending}>
					Apply
				</Button>
			</div>
		</form>
	);
}

export function ScholarshipForm(p: {
	registrationId: string;
	submissionId: string;
}) {
	const [state, action, pending] = useActionState<RegFormState, FormData>(
		grantScholarshipFormAction,
		{ attempt: 0 },
	);
	return (
		<form
			key={state.error ? "err" : state.attempt}
			action={action}
			className="flex flex-col gap-2"
		>
			<input type="hidden" name="registrationId" value={p.registrationId} />
			<input type="hidden" name="submissionId" value={p.submissionId} />
			<Status state={state} />
			<div className="grid gap-2 sm:grid-cols-[8rem_1fr_auto] sm:items-end">
				<Field id="sch-amount" label="Amount">
					<Input
						id="sch-amount"
						name="amount"
						required
						inputMode="decimal"
						placeholder="0.00"
					/>
				</Field>
				<Field id="sch-note" label="Note" hint="(staff only)">
					<Input id="sch-note" name="note" maxLength={500} />
				</Field>
				<Button type="submit" variant="outline" disabled={pending}>
					Give scholarship
				</Button>
			</div>
		</form>
	);
}
