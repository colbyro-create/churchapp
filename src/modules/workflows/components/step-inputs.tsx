// The inputs for one workflow step (docs/07 § 65), used to add and edit.

import {
	areaCls,
	fieldCls,
} from "@/modules/service-planning/components/plan-ui";
import type { StepKind } from "../rules";

export function StepInputs({
	workers,
	value,
}: {
	workers: { id: string; name: string }[];
	value?: {
		name: string;
		description: string | null;
		kind: StepKind;
		dueAfterDays: number;
		assigneeUserId: string | null;
		emailSubject: string | null;
		emailBody: string | null;
	};
}) {
	const v = value ?? {
		name: "",
		description: null,
		kind: "task" as StepKind,
		dueAfterDays: 2,
		assigneeUserId: null,
		emailSubject: null,
		emailBody: null,
	};
	return (
		<div className="grid gap-3">
			<div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
				<label className="grid gap-1 text-sm">
					<span className="font-medium">Step name</span>
					<input
						name="name"
						required
						defaultValue={v.name}
						className={fieldCls}
					/>
				</label>
				<label className="grid gap-1 text-sm">
					<span className="font-medium">Kind</span>
					<select name="kind" defaultValue={v.kind} className={fieldCls}>
						<option value="task">Task for staff</option>
						<option value="email">Automatic email</option>
					</select>
				</label>
				<label className="grid gap-1 text-sm">
					<span className="font-medium">Days</span>
					<input
						name="dueAfterDays"
						type="number"
						min={0}
						max={365}
						inputMode="numeric"
						defaultValue={v.dueAfterDays}
						className={`${fieldCls} sm:w-20`}
					/>
				</label>
			</div>
			<p className="-mt-2 text-muted-foreground text-xs">
				Days after they reach this step: when the task is due, or when the email
				goes out (0 = right away).
			</p>
			<label className="grid gap-1 text-sm">
				<span className="font-medium">Task: who does it</span>
				<select
					name="assigneeUserId"
					defaultValue={v.assigneeUserId ?? ""}
					className={fieldCls}
				>
					<option value="">Whoever has the card already</option>
					{workers.map((w) => (
						<option key={w.id} value={w.id}>
							{w.name}
						</option>
					))}
				</select>
			</label>
			<label className="grid gap-1 text-sm">
				<span className="font-medium">Task: what to do (optional)</span>
				<textarea
					name="description"
					rows={2}
					defaultValue={v.description ?? ""}
					className={areaCls}
				/>
			</label>
			<label className="grid gap-1 text-sm">
				<span className="font-medium">Email: subject</span>
				<input
					name="emailSubject"
					defaultValue={v.emailSubject ?? ""}
					className={fieldCls}
				/>
			</label>
			<label className="grid gap-1 text-sm">
				<span className="font-medium">Email: message</span>
				<span className="text-muted-foreground text-xs">
					Type {"{first_name}"} to use their first name. Never sent to anyone 18
					or under.
				</span>
				<textarea
					name="emailBody"
					rows={5}
					defaultValue={v.emailBody ?? ""}
					className={areaCls}
				/>
			</label>
		</div>
	);
}
