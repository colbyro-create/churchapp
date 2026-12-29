"use client";

// Group forms (docs/07 §§ 37–38): New group, the Settings cards (each saves
// on its own and says "Saved"), group tags, and a group leader's form in
// the members app.

import { Check } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VisibilityChoice } from "@/components/visibility-choice";
import {
	createGroupFormAction,
	type GroupFormState,
	type SectionFormState,
	saveGroupSectionFormAction,
	setGroupTagsFormAction,
	updateGroupAsLeaderFormAction,
} from "../actions";
import type { JoinMode } from "../schema";
import {
	areaClass,
	checkClass,
	Field,
	JoinFields,
	MeetingFields,
	type MeetingValues,
	selectClass,
} from "./fields";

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

// ─── New group ─────────────────────────────────────────────────────────────

export function NewGroupForm({
	types,
	sessions = [],
}: {
	types: { id: string; name: string }[];
	/** Upcoming group sessions to tick (docs/07 § 141). */
	sessions?: { id: string; name: string; range: string }[];
}) {
	const [state, action, pending] = useActionState<GroupFormState, FormData>(
		createGroupFormAction,
		{ attempt: 0 },
	);
	return (
		<form action={action} className="flex flex-col gap-4">
			<Alert text={state.error} />
			<Field id="g-name" label="Name">
				<Input
					id="g-name"
					name="name"
					required
					maxLength={120}
					placeholder="Young Adult Small Group"
					aria-invalid={state.field === "name"}
				/>
			</Field>
			<Field id="g-type" label="Type">
				<select id="g-type" name="groupTypeId" className={selectClass}>
					<option value="">No type</option>
					{types.map((t) => (
						<option key={t.id} value={t.id}>
							{t.name}
						</option>
					))}
				</select>
			</Field>
			{sessions.length > 0 ? (
				<fieldset className="flex flex-col gap-1">
					<legend className="mb-1 font-medium text-sm">
						Meets in these sessions
					</legend>
					{sessions.map((s) => (
						<label key={s.id} className="flex min-h-11 items-center gap-3">
							<input
								type="checkbox"
								name="sessionId"
								value={s.id}
								className="size-5 accent-[#016E82]"
							/>
							<span>
								<span className="font-semibold">{s.name}</span>{" "}
								<span className="text-muted-foreground text-sm">{s.range}</span>
							</span>
						</label>
					))}
					<span className="text-muted-foreground text-xs">
						Leave blank for a group that meets all year.
					</span>
				</fieldset>
			) : null}
			<Field id="g-desc" label="About this group">
				<textarea
					id="g-desc"
					name="description"
					maxLength={4000}
					className={areaClass}
					placeholder="Who it's for and what you do together."
				/>
			</Field>
			<JoinFields joinMode="request" closedMessage={null} />
			<VisibilityFields value="public" />
			<div>
				<Button type="submit" disabled={pending}>
					{pending ? "Creating…" : "Create group"}
				</Button>
			</div>
		</form>
	);
}

// The same Private / Link only / Public look as events, sign-ups and
// forms (docs/07 § 108).
function VisibilityFields({ value }: { value: "public" | "link" | "private" }) {
	return (
		<VisibilityChoice
			name="visibility"
			defaultValue={value}
			legend="Who can find it"
			help={{
				private: "Only people in the group see it.",
				link: "Not listed in Find a group. Anyone with the link can see it and ask to join.",
				public: "Listed in Find a group in the members app.",
			}}
		/>
	);
}

// ─── Settings cards ────────────────────────────────────────────────────────

function SavedNote({ state }: { state: SectionFormState }) {
	if (!state.saved || state.error) return null;
	return (
		<span
			key={state.saved}
			role="status"
			className="flex items-center gap-1 text-hc-teal-dark text-sm dark:text-hc-teal"
		>
			<Check className="size-4" aria-hidden /> Saved
		</span>
	);
}

export function SectionCard({
	groupId,
	section,
	title,
	note,
	children,
}: {
	groupId: string;
	section: "basics" | "promote" | "meeting" | "availability";
	title: string;
	note?: string;
	children: (field: string | undefined) => React.ReactNode;
}) {
	const [state, action, pending] = useActionState<SectionFormState, FormData>(
		saveGroupSectionFormAction,
		{ attempt: 0 },
	);
	return (
		<section className="rounded-3xl border border-border bg-card">
			<div className="border-border border-b px-5 py-3">
				<h3 className="font-bold font-heading">{title}</h3>
				{note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
			</div>
			<form action={action} className="flex flex-col gap-4 p-5">
				<input type="hidden" name="id" value={groupId} />
				<input type="hidden" name="section" value={section} />
				<Alert text={state.error} />
				{children(state.field)}
				<div className="flex items-center gap-3">
					<Button type="submit" disabled={pending}>
						{pending ? "Saving…" : "Save"}
					</Button>
					<SavedNote state={state} />
				</div>
			</form>
		</section>
	);
}

export type SettingsValues = MeetingValues & {
	id: string;
	name: string;
	groupTypeId: string;
	description: string;
	contactEmail: string;
	showLeaders: boolean;
	showSchedule: boolean;
	joinMode: JoinMode;
	closedMessage: string | null;
	autoCloseOn: string | null;
	closeAtCount: number | null;
	alertAtCount: number | null;
	visibility: "public" | "link" | "private";
	membersConfidential: boolean;
};

export function BasicsCard({
	v,
	types,
}: {
	v: SettingsValues;
	types: { id: string; name: string }[];
}) {
	return (
		<SectionCard groupId={v.id} section="basics" title="Basic info">
			{(field) => (
				<>
					<Field id="g-name" label="Name">
						<Input
							id="g-name"
							name="name"
							required
							maxLength={120}
							defaultValue={v.name}
							aria-invalid={field === "name"}
						/>
					</Field>
					<Field id="g-type" label="Group type">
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
					</Field>
				</>
			)}
		</SectionCard>
	);
}

export function PromoteCard({ v }: { v: SettingsValues }) {
	return (
		<SectionCard
			groupId={v.id}
			section="promote"
			title="Description & public page"
			note="Helps people find and learn about the group in the members app."
		>
			{(field) => (
				<>
					<Field id="g-desc" label="Description">
						<textarea
							id="g-desc"
							name="description"
							maxLength={4000}
							defaultValue={v.description}
							className={areaClass}
						/>
					</Field>
					<Field
						id="g-contact"
						label="Group contact email"
						hint="Shown on the group's page for questions. Also gets size alerts."
					>
						<Input
							id="g-contact"
							name="contactEmail"
							type="email"
							inputMode="email"
							maxLength={200}
							defaultValue={v.contactEmail}
							aria-invalid={field === "contactEmail"}
						/>
					</Field>
					<label className="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							name="showLeaders"
							defaultChecked={v.showLeaders}
							className={checkClass}
						/>
						Show leaders&apos; names to people not in the group
					</label>
					<label className="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							name="showSchedule"
							defaultChecked={v.showSchedule}
							className={checkClass}
						/>
						Show the meeting schedule to people not in the group
					</label>
				</>
			)}
		</SectionCard>
	);
}

export function MeetingCard({
	v,
	churchAddress,
}: {
	v: SettingsValues;
	churchAddress: string;
}) {
	return (
		<SectionCard groupId={v.id} section="meeting" title="When & where">
			{(field) => (
				<MeetingFields v={v} field={field} churchAddress={churchAddress} />
			)}
		</SectionCard>
	);
}

export function AvailabilityCard({ v }: { v: SettingsValues }) {
	return (
		<SectionCard
			groupId={v.id}
			section="availability"
			title="Joining & privacy"
		>
			{(field) => (
				<>
					<JoinFields joinMode={v.joinMode} closedMessage={v.closedMessage} />
					<fieldset className="flex flex-col gap-3">
						<legend className="mb-1 font-semibold text-sm">Auto-close</legend>
						<div className="flex flex-wrap items-center gap-2 text-sm">
							<label className="flex items-center gap-2">
								<input
									type="checkbox"
									name="autoClose"
									defaultChecked={!!v.autoCloseOn}
									className={checkClass}
								/>
								Stop taking people on
							</label>
							<Input
								name="autoCloseOn"
								type="date"
								defaultValue={v.autoCloseOn ?? ""}
								className="w-44"
								aria-label="Close on this date"
								aria-invalid={field === "autoCloseOn"}
							/>
						</div>
						<div className="flex flex-wrap items-center gap-2 text-sm">
							<label className="flex items-center gap-2">
								<input
									type="checkbox"
									name="closeAt"
									defaultChecked={v.closeAtCount !== null}
									className={checkClass}
								/>
								Stop taking people once it has
							</label>
							<Input
								name="closeAtCount"
								type="number"
								min={1}
								inputMode="numeric"
								defaultValue={v.closeAtCount ?? ""}
								className="w-24"
								aria-label="Maximum number of members"
								aria-invalid={field === "closeAtCount"}
							/>
							<span>people</span>
						</div>
					</fieldset>
					<fieldset className="flex flex-col gap-2">
						<legend className="mb-1 font-semibold text-sm">Alerts</legend>
						<div className="flex flex-wrap items-center gap-2 text-sm">
							<label className="flex items-center gap-2">
								<input
									type="checkbox"
									name="alertAt"
									defaultChecked={v.alertAtCount !== null}
									className={checkClass}
								/>
								Email the leaders when it goes over
							</label>
							<Input
								name="alertAtCount"
								type="number"
								min={1}
								inputMode="numeric"
								defaultValue={v.alertAtCount ?? ""}
								className="w-24"
								aria-label="Alert above this many members"
								aria-invalid={field === "alertAtCount"}
							/>
							<span>people</span>
						</div>
					</fieldset>
					<VisibilityFields value={v.visibility} />
					<fieldset className="flex flex-col gap-2">
						<legend className="mb-1 font-semibold text-sm">
							Member privacy
						</legend>
						<label className="flex items-start gap-2 text-sm">
							<input
								type="checkbox"
								name="membersConfidential"
								defaultChecked={v.membersConfidential}
								className={`${checkClass} mt-0.5`}
							/>
							<span>
								Make the member list private
								<span className="block text-muted-foreground text-xs">
									Members won&apos;t see who else is in the group. Leaders and
									staff still do.
								</span>
							</span>
						</label>
					</fieldset>
				</>
			)}
		</SectionCard>
	);
}

export function TagsCard({
	groupId,
	tags,
	selected,
}: {
	groupId: string;
	tags: { id: string; category: string | null; name: string }[];
	selected: string[];
}) {
	const [state, action, pending] = useActionState<SectionFormState, FormData>(
		setGroupTagsFormAction,
		{ attempt: 0 },
	);
	const byCategory = new Map<string, typeof tags>();
	for (const t of tags) {
		const k = t.category ?? "Other";
		byCategory.set(k, [...(byCategory.get(k) ?? []), t]);
	}
	return (
		<section className="rounded-3xl border border-border bg-card">
			<div className="border-border border-b px-5 py-3">
				<h3 className="font-bold font-heading">Tags</h3>
				<p className="text-muted-foreground text-xs">
					People can filter “Find a group” by these.
				</p>
			</div>
			<form action={action} className="flex flex-col gap-4 p-5">
				<input type="hidden" name="groupId" value={groupId} />
				<Alert text={state.error} />
				{tags.length === 0 ? (
					<p className="text-muted-foreground text-sm">
						No tags yet. Add some under Groups → Tags.
					</p>
				) : (
					[...byCategory].map(([cat, list]) => (
						<fieldset key={cat} className="flex flex-col gap-2">
							<legend className="mb-1 font-semibold text-sm">{cat}</legend>
							<div className="flex flex-wrap gap-2">
								{list.map((t) => (
									<label
										key={t.id}
										className="flex items-center gap-2 rounded-xl border border-border px-3 py-1.5 text-sm has-[:checked]:border-hc-teal has-[:checked]:bg-hc-teal/10"
									>
										<input
											type="checkbox"
											name="tagId"
											value={t.id}
											defaultChecked={selected.includes(t.id)}
											className={checkClass}
										/>
										{t.name}
									</label>
								))}
							</div>
						</fieldset>
					))
				)}
				{tags.length ? (
					<div className="flex items-center gap-3">
						<Button type="submit" disabled={pending}>
							{pending ? "Saving…" : "Save tags"}
						</Button>
						<SavedNote state={state} />
					</div>
				) : null}
			</form>
		</section>
	);
}

// ─── A group's own leader (members app) ────────────────────────────────────

export function LeaderGroupForm({ v }: { v: SettingsValues }) {
	const [state, action, pending] = useActionState<GroupFormState, FormData>(
		updateGroupAsLeaderFormAction,
		{ attempt: 0 },
	);
	return (
		<form action={action} className="flex flex-col gap-4">
			<input type="hidden" name="id" value={v.id} />
			<Alert text={state.error} />
			<Field id="g-desc" label="About this group">
				<textarea
					id="g-desc"
					name="description"
					maxLength={4000}
					defaultValue={v.description}
					className={areaClass}
				/>
			</Field>
			<MeetingFields v={v} field={state.field} />
			<JoinFields joinMode={v.joinMode} closedMessage={v.closedMessage} />
			<div>
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : "Save"}
				</Button>
			</div>
		</form>
	);
}
