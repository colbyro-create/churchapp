"use client";

// Group details form (docs/07 § 37). Staff use the full form in the leader
// app; a group's own leader gets the short one (no name / type / listing).

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	createGroupFormAction,
	type GroupFormState,
	updateGroupAsLeaderFormAction,
	updateGroupFormAction,
} from "../actions";
import { JOIN_MODE_LABEL, JOIN_MODES, type JoinMode } from "../schema";

const selectClass =
	"h-10 w-full rounded-xl border border-input bg-transparent px-3 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const areaClass =
	"min-h-28 rounded-xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export type GroupFormValues = {
	id?: string;
	name: string;
	groupTypeId: string;
	description: string;
	schedule: string;
	location: string;
	joinMode: JoinMode;
	isListed: boolean;
};

export const EMPTY_GROUP: GroupFormValues = {
	name: "",
	groupTypeId: "",
	description: "",
	schedule: "",
	location: "",
	joinMode: "request",
	isListed: true,
};

export function GroupForm({
	initial,
	types,
	variant = "staff",
}: {
	initial: GroupFormValues;
	types: { id: string; name: string }[];
	/** "leader" = a group's own leader in the members app. */
	variant?: "staff" | "leader";
}) {
	const actionFn =
		variant === "leader"
			? updateGroupAsLeaderFormAction
			: initial.id
				? updateGroupFormAction
				: createGroupFormAction;
	const [state, action, pending] = useActionState<GroupFormState, FormData>(
		actionFn,
		{ attempt: 0 },
	);
	const v = initial;
	return (
		<form action={action} className="flex flex-col gap-4">
			{v.id ? <input type="hidden" name="id" value={v.id} /> : null}
			{state.error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{state.error}
				</p>
			) : null}
			{variant === "staff" ? (
				<>
					<div className="flex flex-col gap-1">
						<label htmlFor="g-name" className="font-medium text-sm">
							Name
						</label>
						<Input
							id="g-name"
							name="name"
							required
							maxLength={120}
							defaultValue={v.name}
							placeholder="Contend Men"
							aria-invalid={state.field === "name"}
						/>
					</div>
					<div className="flex flex-col gap-1">
						<label htmlFor="g-type" className="font-medium text-sm">
							Type
						</label>
						<select
							id="g-type"
							name="groupTypeId"
							defaultValue={v.groupTypeId}
							className={selectClass}
						>
							<option value="">No type</option>
							{types.map((t) => (
								<option key={t.id} value={t.id}>
									{t.name}
								</option>
							))}
						</select>
					</div>
				</>
			) : null}
			<div className="flex flex-col gap-1">
				<label htmlFor="g-desc" className="font-medium text-sm">
					About this group
				</label>
				<textarea
					id="g-desc"
					name="description"
					maxLength={4000}
					defaultValue={v.description}
					className={areaClass}
					placeholder="Who it's for and what you do together."
				/>
			</div>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label htmlFor="g-when" className="font-medium text-sm">
						When it meets
					</label>
					<Input
						id="g-when"
						name="schedule"
						maxLength={200}
						defaultValue={v.schedule}
						placeholder="Tuesdays at 7 PM"
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label htmlFor="g-where" className="font-medium text-sm">
						Where
					</label>
					<Input
						id="g-where"
						name="location"
						maxLength={200}
						defaultValue={v.location}
						placeholder="Fellowship Hall"
					/>
				</div>
			</div>
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-1 font-medium text-sm">Joining</legend>
				{JOIN_MODES.map((m) => (
					<label key={m} className="flex items-center gap-2 text-sm">
						<input
							type="radio"
							name="joinMode"
							value={m}
							defaultChecked={v.joinMode === m}
							className="size-4 accent-[#0197B2]"
						/>
						{JOIN_MODE_LABEL[m]}
					</label>
				))}
			</fieldset>
			{variant === "staff" ? (
				<label className="flex items-start gap-2 text-sm">
					<input
						type="checkbox"
						name="isListed"
						defaultChecked={v.isListed}
						className="mt-0.5 size-4 accent-[#0197B2]"
					/>
					<span>
						Show in “Find a group” on the members app
						<span className="block text-muted-foreground text-xs">
							Untick for groups people are added to, not ones they find (for
							example a staff team).
						</span>
					</span>
				</label>
			) : null}
			<div>
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : v.id ? "Save" : "Create group"}
				</Button>
			</div>
		</form>
	);
}
