"use client";

// One question's answer field (docs/07 §§ 31, 56, 114): short or long
// answer, pick one, pick several, yes/no, number, date, phone, email or
// mailing address. Used by the Register screen.

import { Input } from "@/components/ui/input";
import { MULTI_SEP, type Question } from "../rules";

const selectClass =
	"h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function Answer(p: {
	q: Question;
	personId: string;
	value: string;
	/** Field name; defaults to `a:<personId>:<questionId>`. */
	name?: string;
}) {
	const { q } = p;
	const name = p.name ?? `a:${p.personId}:${q.id}`;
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
	if (q.kind === "checkboxes") {
		const picked = new Set(p.value ? p.value.split(MULTI_SEP) : []);
		return (
			<fieldset className="flex flex-col gap-1">
				<legend>{label}</legend>
				<div className="flex flex-col gap-1 text-sm">
					{q.options.map((o) => (
						<label key={o} className="flex min-h-11 items-center gap-3">
							<input
								type="checkbox"
								name={name}
								value={o}
								defaultChecked={picked.has(o)}
								className="size-5 accent-[var(--color-hc-teal)]"
							/>
							{o}
						</label>
					))}
				</div>
			</fieldset>
		);
	}
	if (q.kind === "long_text" || q.kind === "address") {
		return (
			<div className="flex flex-col gap-1">
				<label htmlFor={id}>{label}</label>
				<textarea
					id={id}
					name={name}
					defaultValue={p.value}
					required={q.required}
					rows={q.kind === "address" ? 3 : 4}
					maxLength={q.kind === "address" ? 500 : 4000}
					autoComplete={q.kind === "address" ? "street-address" : undefined}
					placeholder={
						q.kind === "address" ? "Street\nCity, State ZIP" : undefined
					}
					className="w-full rounded-xl border border-input bg-background px-3 py-2 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
				/>
			</div>
		);
	}
	const input = {
		number: { type: "number", inputMode: "decimal", step: "any" },
		date: { type: "date" },
		phone: { type: "tel", inputMode: "tel", autoComplete: "tel" },
		email: { type: "email", inputMode: "email", autoComplete: "email" },
	} as const;
	const extra =
		q.kind === "number" ||
		q.kind === "date" ||
		q.kind === "phone" ||
		q.kind === "email"
			? input[q.kind]
			: {};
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
					{...extra}
				/>
			)}
		</div>
	);
}
