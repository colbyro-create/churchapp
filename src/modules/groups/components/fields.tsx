// Shared form fields for group settings (docs/07 § 38). Plain inputs, used
// by the leader app's Settings cards and a group leader's form in the
// members app.

import { Input } from "@/components/ui/input";
import {
	JOIN_MODE_LABEL,
	type JoinMode,
	MEETS_EVERY,
	type MeetsEvery,
	WEEKDAYS,
} from "../schema";

export const selectClass =
	"h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
export const areaClass =
	"min-h-28 w-full rounded-xl border border-input bg-transparent px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
export const checkClass = "size-4 shrink-0 accent-[#0197B2]";

export function Field({
	id,
	label,
	hint,
	children,
}: {
	id: string;
	label: string;
	hint?: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex flex-col gap-1">
			<label htmlFor={id} className="font-medium text-sm">
				{label}
			</label>
			{children}
			{hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
		</div>
	);
}

export type MeetingValues = {
	meetsEvery: MeetsEvery | null;
	meetsDay: number | null;
	meetsStart: string | null;
	meetsEnd: string | null;
	schedule: string | null;
	locationType: "physical" | "virtual";
	location: string | null;
	address: string | null;
	virtualUrl: string | null;
};

const EVERY_LABEL: Record<MeetsEvery, string> = {
	weekly: "Every week",
	biweekly: "Every other week",
	monthly: "Once a month",
};

export function MeetingFields({
	v,
	field,
	churchAddress,
}: {
	v: MeetingValues;
	field?: string;
	churchAddress?: string;
}) {
	return (
		<div className="flex flex-col gap-4">
			<fieldset className="flex flex-col gap-3">
				<legend className="mb-1 font-semibold text-sm">Meeting schedule</legend>
				<div className="grid gap-3 sm:grid-cols-2">
					<Field id="g-every" label="How often">
						<select
							id="g-every"
							name="meetsEvery"
							defaultValue={v.meetsEvery ?? ""}
							className={selectClass}
						>
							<option value="">No set pattern</option>
							{MEETS_EVERY.map((m) => (
								<option key={m} value={m}>
									{EVERY_LABEL[m]}
								</option>
							))}
						</select>
					</Field>
					<Field id="g-day" label="Day">
						<select
							id="g-day"
							name="meetsDay"
							defaultValue={v.meetsDay ?? ""}
							className={selectClass}
							aria-invalid={field === "meetsDay"}
						>
							<option value="">—</option>
							{WEEKDAYS.map((d, i) => (
								<option key={d} value={i}>
									{d}
								</option>
							))}
						</select>
					</Field>
					<Field id="g-start" label="Starts">
						<Input
							id="g-start"
							name="meetsStart"
							type="time"
							defaultValue={v.meetsStart ?? ""}
							aria-invalid={field === "meetsStart"}
						/>
					</Field>
					<Field id="g-end" label="Ends">
						<Input
							id="g-end"
							name="meetsEnd"
							type="time"
							defaultValue={v.meetsEnd ?? ""}
							aria-invalid={field === "meetsEnd"}
						/>
					</Field>
				</div>
				<Field
					id="g-when"
					label="Anything else about when (optional)"
					hint="For example “Starts January 12” or “First and third Tuesdays”."
				>
					<Input
						id="g-when"
						name="schedule"
						maxLength={200}
						defaultValue={v.schedule ?? ""}
					/>
				</Field>
			</fieldset>
			<fieldset className="flex flex-col gap-3">
				<legend className="mb-1 font-semibold text-sm">Location</legend>
				<div className="flex gap-4 text-sm">
					<label className="flex items-center gap-2">
						<input
							type="radio"
							name="locationType"
							value="physical"
							defaultChecked={v.locationType === "physical"}
							className={checkClass}
						/>
						In person
					</label>
					<label className="flex items-center gap-2">
						<input
							type="radio"
							name="locationType"
							value="virtual"
							defaultChecked={v.locationType === "virtual"}
							className={checkClass}
						/>
						Online
					</label>
				</div>
				<Field
					id="g-where"
					label="Place name"
					hint="Shown to everyone, e.g. “Church — Room 4” or “A home in Angleton”."
				>
					<Input
						id="g-where"
						name="location"
						maxLength={200}
						defaultValue={v.location ?? ""}
					/>
				</Field>
				<Field
					id="g-address"
					label="Street address (in person)"
					hint={`Only people in the group see it.${churchAddress ? ` The church is ${churchAddress}.` : ""}`}
				>
					<Input
						id="g-address"
						name="address"
						maxLength={300}
						defaultValue={v.address ?? ""}
					/>
				</Field>
				<Field
					id="g-url"
					label="Meeting link (online)"
					hint="Zoom, Google Meet, etc. Only people in the group see it."
				>
					<Input
						id="g-url"
						name="virtualUrl"
						type="url"
						inputMode="url"
						maxLength={500}
						placeholder="https://"
						defaultValue={v.virtualUrl ?? ""}
						aria-invalid={field === "virtualUrl"}
					/>
				</Field>
			</fieldset>
		</div>
	);
}

/** Taking new people: open / ask / closed + the "closed" message. */
export function JoinFields({
	joinMode,
	closedMessage,
}: {
	joinMode: JoinMode;
	closedMessage: string | null;
}) {
	return (
		<div className="flex flex-col gap-3">
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-1 font-semibold text-sm">How people join</legend>
				{(["request", "open", "closed"] as const).map((m) => (
					<label key={m} className="flex items-start gap-2 text-sm">
						<input
							type="radio"
							name="joinMode"
							value={m}
							defaultChecked={joinMode === m}
							className={`${checkClass} mt-0.5`}
						/>
						<span>
							{JOIN_MODE_LABEL[m]}
							<span className="block text-muted-foreground text-xs">
								{m === "request"
									? "Recommended. A leader approves each person before they see the group's address and members."
									: m === "open"
										? "People are in right away and see the address, link and member list."
										: "Nobody can join or ask to join until you open it again."}
							</span>
						</span>
					</label>
				))}
			</fieldset>
			<Field
				id="g-closedmsg"
				label="Message when it's not taking people"
				hint="Up to 100 characters."
			>
				<Input
					id="g-closedmsg"
					name="closedMessage"
					maxLength={100}
					defaultValue={closedMessage ?? ""}
					placeholder="This group is not currently accepting new members."
				/>
			</Field>
		</div>
	);
}
