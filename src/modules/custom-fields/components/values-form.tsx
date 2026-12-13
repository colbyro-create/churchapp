"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	type SetValuesState,
	setFieldValuesFormAction,
} from "@/modules/custom-fields/actions";
import type { ProfileField } from "@/modules/custom-fields/queries";

const selectClass =
	"h-11 w-full rounded-xl border border-input bg-transparent px-2.5 text-base";

function FieldInput({ f, typed }: { f: ProfileField; typed?: string }) {
	const name = `field:${f.id}`;
	const id = `f-${f.id}`;
	const v = typed ?? f.value ?? "";
	switch (f.fieldType) {
		case "yes_no":
			return (
				<select id={id} name={name} defaultValue={v} className={selectClass}>
					<option value="">—</option>
					<option value="yes">Yes</option>
					<option value="no">No</option>
				</select>
			);
		case "choice": {
			// Keep an old answer visible even if the choice was later removed.
			const opts = v && !f.options.includes(v) ? [...f.options, v] : f.options;
			return (
				<select id={id} name={name} defaultValue={v} className={selectClass}>
					<option value="">—</option>
					{opts.map((o) => (
						<option key={o} value={o}>
							{o}
						</option>
					))}
				</select>
			);
		}
		case "date":
			return <Input id={id} name={name} type="date" defaultValue={v} />;
		case "number":
			return <Input id={id} name={name} inputMode="decimal" defaultValue={v} />;
		default:
			return <Input id={id} name={name} maxLength={500} defaultValue={v} />;
	}
}

export function ValuesForm({
	personId,
	fields,
}: {
	personId: string;
	fields: ProfileField[];
}) {
	const [state, action, pending] = useActionState<SetValuesState, FormData>(
		setFieldValuesFormAction,
		null,
	);
	return (
		<form
			// Remount after a failed save so inputs show what was typed.
			key={state?.attempt ?? 0}
			action={action}
			className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
		>
			<input type="hidden" name="personId" value={personId} />
			{fields.map((f) => (
				<div key={f.id} className="flex flex-col gap-1.5">
					<label htmlFor={`f-${f.id}`} className="font-medium text-sm">
						{f.name}
					</label>
					<FieldInput f={f} typed={state?.values[f.id]} />
					{state?.errors[f.id] ? (
						<p className="text-destructive text-xs">{state.errors[f.id]}</p>
					) : null}
				</div>
			))}
			<Button type="submit" disabled={pending} className="self-start">
				{pending ? "Saving…" : "Save"}
			</Button>
		</form>
	);
}
