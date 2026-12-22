"use client";

// "Start this workflow when …" picker (docs/07 § 124). Shows the tag /
// group / team box only for the choice that needs it.

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { addTriggerFormAction } from "../actions";
import type { AutomationChoices } from "../queries";
import { TRIGGER_KINDS, type TriggerKind } from "../trigger-rules";

const selectCls =
	"h-11 w-full rounded-xl border border-border bg-background px-3 text-base";

export function TriggerForm({
	workflowId,
	back,
	choices,
}: {
	workflowId: string;
	back: string;
	choices: AutomationChoices;
}) {
	const [kind, setKind] = useState<TriggerKind>("new_profile");
	const help = TRIGGER_KINDS.find((k) => k.kind === kind)?.help;
	return (
		<form action={addTriggerFormAction} className="flex flex-col gap-3">
			<input type="hidden" name="workflowId" value={workflowId} />
			<input type="hidden" name="back" value={back} />
			<label className="flex flex-col gap-1.5">
				<span className="font-medium text-sm">Start this workflow when…</span>
				<select
					name="kind"
					value={kind}
					onChange={(e) => setKind(e.target.value as TriggerKind)}
					className={selectCls}
				>
					{TRIGGER_KINDS.map((k) => (
						<option key={k.kind} value={k.kind}>
							{k.label}
						</option>
					))}
				</select>
				{help ? (
					<span className="text-muted-foreground text-sm">{help}</span>
				) : null}
			</label>
			{kind === "tag_added" ? (
				<div className="flex flex-col gap-1.5">
					<label htmlFor="trigger-tag" className="font-medium text-sm">
						Which tag
					</label>
					{choices.tags.length ? (
						<select
							id="trigger-tag"
							name="tagId"
							required
							className={selectCls}
						>
							{choices.tags.map((t) => (
								<option key={t.id} value={t.id}>
									{t.name}
								</option>
							))}
						</select>
					) : (
						<span className="text-muted-foreground text-sm">
							No tags yet. Make one under People → More → Tags.
						</span>
					)}
				</div>
			) : null}
			{kind === "group_joined" ? (
				<label className="flex flex-col gap-1.5">
					<span className="font-medium text-sm">Which group</span>
					<select name="groupId" className={selectCls}>
						<option value="">Any group</option>
						{choices.groups.map((g) => (
							<option key={g.id} value={g.id}>
								{g.name}
							</option>
						))}
					</select>
				</label>
			) : null}
			{kind === "team_joined" ? (
				<label className="flex flex-col gap-1.5">
					<span className="font-medium text-sm">Which serve team</span>
					<select name="ministryId" className={selectCls}>
						<option value="">Any serve team</option>
						{choices.teams.map((t) => (
							<option key={t.id} value={t.id}>
								{t.name}
							</option>
						))}
					</select>
				</label>
			) : null}
			<Button
				type="submit"
				className="self-start"
				disabled={kind === "tag_added" && choices.tags.length === 0}
			>
				Add automation
			</Button>
		</form>
	);
}
