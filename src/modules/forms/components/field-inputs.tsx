// The inputs for one question (docs/07 § 64), used to add and to edit.

import {
	areaCls,
	fieldCls,
} from "@/modules/service-planning/components/plan-ui";
import { FIELD_TYPES, type FieldType, PERSON_FIELDS } from "../rules";

export function FieldInputs({
	prefix,
	value,
}: {
	prefix: string;
	value?: {
		label: string;
		help: string | null;
		type: FieldType;
		options: string[];
		required: boolean;
		mapsTo: string | null;
	};
}) {
	const v = value ?? {
		label: "",
		help: null,
		type: "short_text" as FieldType,
		options: [],
		required: false,
		mapsTo: null,
	};
	return (
		<div className="grid gap-3">
			<label className="grid gap-1 text-sm">
				<span className="font-medium">Question</span>
				<input
					name="label"
					required
					defaultValue={v.label}
					className={fieldCls}
				/>
			</label>
			<div className="grid gap-3 sm:grid-cols-2">
				<label className="grid gap-1 text-sm">
					<span className="font-medium">Kind of answer</span>
					<select name="type" defaultValue={v.type} className={fieldCls}>
						{FIELD_TYPES.map((t) => (
							<option key={t.value} value={t.value}>
								{t.label}
							</option>
						))}
					</select>
				</label>
				<label className="grid gap-1 text-sm">
					<span className="font-medium">Save to their profile as</span>
					<select
						name="mapsTo"
						defaultValue={v.mapsTo ?? ""}
						className={fieldCls}
					>
						<option value="">Don&rsquo;t save to profile</option>
						{PERSON_FIELDS.map((p) => (
							<option key={p.value} value={p.value}>
								{p.label}
							</option>
						))}
					</select>
				</label>
			</div>
			<label className="grid gap-1 text-sm">
				<span className="font-medium">Choices</span>
				<span className="text-muted-foreground text-xs">
					For &ldquo;Pick one&rdquo; and &ldquo;Pick any&rdquo;: one per line.
				</span>
				<textarea
					name="optionsText"
					rows={3}
					defaultValue={v.options.join("\n")}
					className={areaCls}
				/>
			</label>
			<label className="grid gap-1 text-sm">
				<span className="font-medium">Help text (optional)</span>
				<input name="help" defaultValue={v.help ?? ""} className={fieldCls} />
			</label>
			<label className="flex items-center gap-2 text-sm">
				<input
					type="checkbox"
					name="required"
					id={`${prefix}-required`}
					defaultChecked={v.required}
					className="size-4 accent-primary"
				/>
				Must be answered
			</label>
		</div>
	);
}
