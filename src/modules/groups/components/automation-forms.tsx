"use client";

// Group automations (docs/07 § 44): welcome note, request alerts, and the
// tag given to everyone in the group.

import { Check } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import {
	type JoinTagFormState,
	type SectionFormState,
	saveGroupAutomationsFormAction,
	setGroupJoinTagFormAction,
} from "../actions";
import { areaClass, checkClass, Field, selectClass } from "./fields";

function Alert({ text }: { text?: string }) {
	if (!text) return null;
	return (
		<p
			role="alert"
			className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
		>
			{text}
		</p>
	);
}

function Saved({ state, extra }: { state: SectionFormState; extra?: string }) {
	if (!state.saved || state.error) return null;
	return (
		<span
			key={state.saved}
			role="status"
			className="flex items-center gap-1 text-hc-teal-dark text-sm dark:text-hc-teal"
		>
			<Check className="size-4" aria-hidden /> Saved{extra ? ` — ${extra}` : ""}
		</span>
	);
}

export function AutomationsForm({
	groupId,
	v,
}: {
	groupId: string;
	v: {
		welcomeOn: boolean;
		welcomeMessage: string | null;
		notifyLeadersOfRequests: boolean;
	};
}) {
	const [state, action, pending] = useActionState<SectionFormState, FormData>(
		saveGroupAutomationsFormAction,
		{ attempt: 0 },
	);
	return (
		<form action={action} className="flex flex-col gap-4">
			<input type="hidden" name="id" value={groupId} />
			<Alert text={state.error} />
			<label className="flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					name="welcomeOn"
					defaultChecked={v.welcomeOn}
					className={`${checkClass} mt-0.5`}
				/>
				<span>
					Welcome new people
					<span className="block text-muted-foreground text-xs">
						When someone joins, they get a welcome by email and app notification
						with when and where the group meets. For anyone 18 or under, it goes
						to their parents.
					</span>
				</span>
			</label>
			<Field
				id="welcome-message"
				label="Welcome note (optional)"
				hint="Added to the welcome. For example: what to bring, or who to ask for when you arrive."
			>
				<textarea
					id="welcome-message"
					name="welcomeMessage"
					maxLength={2000}
					defaultValue={v.welcomeMessage ?? ""}
					placeholder="We're so glad you're joining us! Come a few minutes early for coffee."
					className={areaClass}
				/>
			</Field>
			<label className="flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					name="notifyLeadersOfRequests"
					defaultChecked={v.notifyLeadersOfRequests}
					className={`${checkClass} mt-0.5`}
				/>
				<span>
					Tell leaders when someone asks to join
					<span className="block text-muted-foreground text-xs">
						The group&apos;s leaders get an app notification and an email (the
						group&apos;s contact email too), so requests don&apos;t sit waiting.
					</span>
				</span>
			</label>
			<div className="flex items-center gap-3">
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : "Save"}
				</Button>
				<Saved state={state} />
			</div>
		</form>
	);
}

export function JoinTagForm({
	groupId,
	current,
	tags,
}: {
	groupId: string;
	current: string | null;
	tags: { id: string; name: string }[];
}) {
	const [state, action, pending] = useActionState<JoinTagFormState, FormData>(
		setGroupJoinTagFormAction,
		{ attempt: 0 },
	);
	const changes: string[] = [];
	if (state.added) {
		changes.push(
			`tagged ${state.added} ${state.added === 1 ? "person" : "people"}`,
		);
	}
	if (state.removed) changes.push(`took the old tag off ${state.removed}`);
	return (
		<form action={action} className="flex flex-col gap-4">
			<input type="hidden" name="id" value={groupId} />
			<Alert text={state.error} />
			<Field
				id="join-tag"
				label="Tag everyone in this group"
				hint="People get this tag when they join and lose it when they leave (unless another group they're in gives the same tag). Tags you added by hand are never taken off."
			>
				<select
					id="join-tag"
					name="joinTagId"
					defaultValue={current ?? ""}
					className={selectClass}
				>
					<option value="">No tag</option>
					{tags.map((t) => (
						<option key={t.id} value={t.id}>
							{t.name}
						</option>
					))}
				</select>
			</Field>
			<div className="flex items-center gap-3">
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : "Save"}
				</Button>
				<Saved state={state} extra={changes.join(", ")} />
			</div>
		</form>
	);
}
