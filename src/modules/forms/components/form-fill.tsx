"use client";

// The form people fill in (docs/07 § 64): public, or signed in (prefilled
// from their own record).

import { CheckCircle2 } from "lucide-react";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type SubmitFormState, submitFormAction } from "../actions";
import { type FieldDef, isShown, type PersonField } from "../rules";

/** Current answers by question id, from the form as it stands. */
function readLive(form: HTMLFormElement): Record<string, string[]> {
	const out: Record<string, string[]> = {};
	for (const [k, v] of new FormData(form).entries()) {
		if (!k.startsWith("q_") || typeof v !== "string") continue;
		const id = k.slice(2);
		if (!out[id]) out[id] = [];
		out[id].push(v);
	}
	return out;
}

const textarea =
	"min-h-28 w-full rounded-xl border border-input bg-transparent px-3 py-2 text-base shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

type Field = FieldDef & { help: string | null };

export function FormFill({
	formId,
	fields,
	confirmation,
	prefill,
	askAdult,
}: {
	formId: string;
	fields: Field[];
	confirmation: string | null;
	prefill: Partial<Record<PersonField, string>>;
	askAdult: boolean;
}) {
	const [state, action, pending] = useActionState<SubmitFormState, FormData>(
		submitFormAction,
		{ attempt: 0 },
	);
	// Show-only-if questions (docs/07 § 135) appear as answers change.
	const [live, setLive] = useState<Record<string, string[]>>(() => {
		const out: Record<string, string[]> = {};
		for (const [k, v] of Object.entries(state.values ?? {}))
			out[k] = Array.isArray(v) ? v : [v];
		return out;
	});
	if (state.sent) {
		return (
			<section className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-card p-8 text-center">
				<CheckCircle2 className="size-10 text-hc-teal" aria-hidden="true" />
				<h2 className="font-bold font-heading text-2xl">Sent</h2>
				<p className="max-w-md whitespace-pre-line text-muted-foreground">
					{confirmation || "Thank you! We got your answers."}
				</p>
			</section>
		);
	}
	const visible = new Set<string>();
	const before: { fieldId: string; value: string | string[] | null }[] = [];
	for (const f of fields) {
		if (!isShown(f, before)) continue;
		visible.add(f.id);
		const v = live[f.id] ?? [];
		before.push({ fieldId: f.id, value: v.filter(Boolean) });
	}
	const typed = (f: Field): string | string[] | undefined =>
		state.values?.[f.id] ?? (f.mapsTo ? prefill[f.mapsTo] : undefined);
	const one = (f: Field) => {
		const v = typed(f);
		return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
	};
	const renderOne = (f: Field) => {
		const name = `q_${f.id}`;
		const wrong = state.field === f.id;
		const labelEl = (
			<span className="font-semibold text-sm">
				{f.label}
				{f.required ? (
					<span className="text-destructive" aria-hidden="true">
						{" "}
						*
					</span>
				) : null}
			</span>
		);
		const help = f.help ? (
			<span className="text-muted-foreground text-xs">{f.help}</span>
		) : null;
		const ring = wrong ? "rounded-2xl ring-2 ring-destructive/60 p-2 -m-2" : "";
		if (f.type === "heading") {
			return (
				<div key={f.id} className="flex flex-col gap-1 pt-2">
					<h2 className="font-bold font-heading text-lg">{f.label}</h2>
					{f.help ? (
						<p className="whitespace-pre-line text-muted-foreground text-sm">
							{f.help}
						</p>
					) : null}
				</div>
			);
		}
		if (f.type === "single_checkbox") {
			const cur = typed(f);
			const on = Array.isArray(cur) ? cur.includes("yes") : cur === "yes";
			return (
				<div key={f.id} className={`flex flex-col gap-1 ${ring}`}>
					<label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2 text-sm has-[:checked]:border-hc-teal has-[:checked]:bg-hc-teal/10">
						<input
							type="checkbox"
							name={name}
							value="yes"
							defaultChecked={on}
							required={f.required}
							className="size-5 accent-hc-teal"
						/>
						{labelEl}
					</label>
					{help}
				</div>
			);
		}
		if (f.type === "dropdown") {
			const sid = `f-${f.id}`;
			return (
				<label
					key={f.id}
					htmlFor={sid}
					className={`flex flex-col gap-1.5 ${ring}`}
				>
					{labelEl}
					{help}
					<select
						id={sid}
						name={name}
						required={f.required}
						defaultValue={one(f)}
						className="h-11 rounded-xl border border-input bg-background px-3 text-base"
					>
						<option value="">Pick one</option>
						{f.options.map((o) => (
							<option key={o} value={o}>
								{o}
							</option>
						))}
					</select>
				</label>
			);
		}
		if (f.type === "address") {
			const cur = typed(f);
			const parts = Array.isArray(cur) ? cur : (cur ?? "").split("\n");
			const box = "h-11 rounded-xl text-base";
			return (
				<fieldset key={f.id} className={`flex flex-col gap-2 ${ring}`}>
					<legend className="mb-1">{labelEl}</legend>
					{help}
					<Input
						name={name}
						aria-label="Street"
						placeholder="Street"
						autoComplete="street-address"
						defaultValue={parts[0] ?? ""}
						required={f.required}
						maxLength={200}
						className={box}
					/>
					<div className="grid grid-cols-6 gap-2">
						<Input
							name={name}
							aria-label="City"
							placeholder="City"
							autoComplete="address-level2"
							defaultValue={parts[1] ?? ""}
							required={f.required}
							maxLength={200}
							className={`${box} col-span-6 sm:col-span-3`}
						/>
						<Input
							name={name}
							aria-label="State"
							placeholder="State"
							autoComplete="address-level1"
							defaultValue={parts[2] ?? "TX"}
							maxLength={40}
							className={`${box} col-span-3 sm:col-span-1`}
						/>
						<Input
							name={name}
							aria-label="ZIP"
							placeholder="ZIP"
							autoComplete="postal-code"
							inputMode="numeric"
							defaultValue={parts[3] ?? ""}
							maxLength={20}
							className={`${box} col-span-3 sm:col-span-2`}
						/>
					</div>
				</fieldset>
			);
		}
		if (f.type === "choice" || f.type === "checkboxes" || f.type === "yes_no") {
			const multi = f.type === "checkboxes";
			const opts =
				f.type === "yes_no"
					? [
							{ v: "yes", l: "Yes" },
							{ v: "no", l: "No" },
						]
					: f.options.map((o) => ({ v: o, l: o }));
			const cur = typed(f);
			const picked = new Set(Array.isArray(cur) ? cur : cur ? [cur] : []);
			return (
				<fieldset key={f.id} className={`flex flex-col gap-2 ${ring}`}>
					<legend className="mb-1">{labelEl}</legend>
					{help}
					{multi ? <input type="hidden" name="multi" value={f.id} /> : null}
					<div
						className={
							f.type === "yes_no" ? "flex gap-2" : "flex flex-col gap-2"
						}
					>
						{opts.map((o) => (
							<label
								key={o.v}
								className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2 text-sm has-[:checked]:border-hc-teal has-[:checked]:bg-hc-teal/10"
							>
								<input
									type={multi ? "checkbox" : "radio"}
									name={name}
									value={o.v}
									defaultChecked={picked.has(o.v)}
									required={!multi && f.required}
								/>
								{o.l}
							</label>
						))}
					</div>
				</fieldset>
			);
		}
		const id = `f-${f.id}`;
		return (
			<label
				key={f.id}
				htmlFor={id}
				className={`flex flex-col gap-1.5 ${ring}`}
			>
				{labelEl}
				{help}
				{f.type === "long_text" ? (
					<textarea
						id={id}
						name={name}
						required={f.required}
						maxLength={4000}
						defaultValue={one(f)}
						className={textarea}
					/>
				) : (
					<Input
						id={id}
						name={name}
						required={f.required}
						defaultValue={one(f)}
						className="h-11 rounded-xl text-base"
						type={
							f.type === "email"
								? "email"
								: f.type === "phone"
									? "tel"
									: f.type === "date"
										? "date"
										: f.type === "number"
											? "number"
											: "text"
						}
						inputMode={f.type === "number" ? "decimal" : undefined}
						autoComplete={
							f.mapsTo === "first_name"
								? "given-name"
								: f.mapsTo === "last_name"
									? "family-name"
									: f.mapsTo === "email"
										? "email"
										: f.mapsTo === "phone"
											? "tel"
											: f.mapsTo === "birthdate"
												? "bday"
												: undefined
						}
						maxLength={f.type === "short_text" ? 200 : undefined}
					/>
				)}
				{wrong ? (
					<span className="text-destructive text-xs">{state.error}</span>
				) : null}
			</label>
		);
	};
	return (
		<form
			key={state.attempt}
			action={action}
			onChange={(e) => setLive(readLive(e.currentTarget))}
			className="flex flex-col gap-5"
		>
			<input type="hidden" name="formId" value={formId} />
			{state.error ? (
				<p
					role="alert"
					className="rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-sm"
				>
					{state.error}
				</p>
			) : null}
			{/* Trap for bots: hidden from people and screen readers. */}
			<div
				aria-hidden="true"
				className="absolute -left-[9999px] h-0 overflow-hidden"
			>
				<label>
					Website
					<input name="website" tabIndex={-1} autoComplete="off" />
				</label>
			</div>
			{fields.map((f) => {
				const on = visible.has(f.id);
				return (
					<fieldset
						key={f.id}
						disabled={!on}
						className={on ? "contents" : "hidden"}
					>
						{renderOne(f)}
					</fieldset>
				);
			})}
			{askAdult ? (
				<label className="flex items-start gap-3 rounded-xl border border-border p-3 text-sm">
					<input
						type="checkbox"
						name="adult"
						defaultChecked={state.adult}
						className="mt-0.5"
					/>
					<span>
						I&rsquo;m 18 or older.{" "}
						<span className="text-muted-foreground">
							(So we can add you to our church records and follow up.)
						</span>
					</span>
				</label>
			) : null}
			<div>
				<Button
					type="submit"
					size="lg"
					disabled={pending}
					className="rounded-xl"
				>
					{pending ? "Sending…" : "Send"}
				</Button>
			</div>
		</form>
	);
}
