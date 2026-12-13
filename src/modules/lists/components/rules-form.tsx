// The saved-list editor. One form: "Preview" re-opens this page with the
// rules in the address (GET), "Save" posts to the server action.
// Server component — works without JavaScript.
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	JOINED_WITHIN,
	type ListRules,
	monthName,
} from "@/modules/lists/rules";

type Option = { id: string; name: string };

const selectClass =
	"h-11 w-full rounded-xl border border-input bg-transparent px-2.5 text-base";

function Field({ label, children }: { label: string; children: ReactNode }) {
	return (
		<fieldset className="flex flex-col gap-2">
			<legend className="mb-1.5 font-medium text-sm">{label}</legend>
			{children}
		</fieldset>
	);
}

function Chips({
	name,
	options,
	checked,
}: {
	name: string;
	options: Option[];
	checked: string[];
}) {
	return (
		<div className="flex flex-wrap gap-1.5">
			{options.map((o) => (
				<label
					key={o.id}
					className="cursor-pointer rounded-full border border-border px-3 py-1 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/15 has-[:checked]:text-primary"
				>
					<input
						type="checkbox"
						name={name}
						value={o.id}
						defaultChecked={checked.includes(o.id)}
						className="sr-only"
					/>
					{o.name}
				</label>
			))}
		</div>
	);
}

export function RulesForm({
	previewHref,
	saveAction,
	saveLabel,
	listId,
	name,
	rules,
	tags,
	statuses,
	showChildren,
}: {
	/** This page's path; Preview submits here as GET. */
	previewHref: string;
	saveAction: (formData: FormData) => Promise<void>;
	saveLabel: string;
	listId?: string;
	name: string;
	rules: ListRules;
	/** Empty when the viewer can't see tags (tag rules hidden). */
	tags: Option[];
	statuses: Option[];
	/** Offer the "Children" age option (people.read_minors). */
	showChildren: boolean;
}) {
	return (
		<form
			action={previewHref}
			method="get"
			className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-4 sm:p-5"
		>
			{listId ? <input type="hidden" name="listId" value={listId} /> : null}
			<div className="flex flex-col gap-1.5">
				<label htmlFor="list-name" className="font-medium text-sm">
					List name
				</label>
				<Input
					id="list-name"
					name="name"
					maxLength={60}
					defaultValue={name}
					placeholder="e.g. Visitors to follow up"
				/>
			</div>

			{statuses.length > 0 ? (
				<Field label="Status is any of">
					<Chips
						name="statusIds"
						options={statuses}
						checked={rules.statusIds}
					/>
				</Field>
			) : null}

			{tags.length > 0 ? (
				<>
					<Field label="Has all of these tags">
						<Chips name="tagsAll" options={tags} checked={rules.tagsAll} />
					</Field>
					<Field label="Doesn't have any of these tags">
						<Chips name="tagsNone" options={tags} checked={rules.tagsNone} />
					</Field>
				</>
			) : null}

			<div className="grid gap-4 sm:grid-cols-2">
				<Field label="Age">
					<select
						name="ageGroup"
						defaultValue={rules.ageGroup}
						className={selectClass}
					>
						<option value="any">Anyone</option>
						<option value="adults">Adults (19+)</option>
						{showChildren ? (
							<option value="children">Children (18 and under)</option>
						) : null}
					</select>
				</Field>
				<Field label="Birthday month">
					<select
						name="birthdayMonth"
						defaultValue={rules.birthdayMonth ?? ""}
						className={selectClass}
					>
						<option value="">Any month</option>
						{Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
							<option key={m} value={m}>
								{monthName(m)}
							</option>
						))}
					</select>
				</Field>
				<Field label="First connected">
					<select
						name="joinedWithinDays"
						defaultValue={rules.joinedWithinDays ?? ""}
						className={selectClass}
					>
						<option value="">Any time</option>
						{JOINED_WITHIN.map((d) => (
							<option key={d} value={d}>
								In the last {d} days
							</option>
						))}
					</select>
				</Field>
				<Field label="Email on file">
					<select
						name="hasEmail"
						defaultValue={rules.hasEmail}
						className={selectClass}
					>
						<option value="any">Doesn&rsquo;t matter</option>
						<option value="yes">Has an email</option>
						<option value="no">No email</option>
					</select>
				</Field>
				<Field label="Household">
					<select
						name="inHousehold"
						defaultValue={rules.inHousehold}
						className={selectClass}
					>
						<option value="any">Doesn&rsquo;t matter</option>
						<option value="yes">In a household</option>
						<option value="no">Not in a household</option>
					</select>
				</Field>
			</div>

			<div className="flex flex-wrap gap-2">
				<Button type="submit" variant="outline">
					Preview
				</Button>
				<Button type="submit" formAction={saveAction}>
					{saveLabel}
				</Button>
			</div>
		</form>
	);
}
