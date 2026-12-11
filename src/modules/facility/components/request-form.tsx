"use client";

// The public facility request form (docs/07 § 52).

import { CheckCircle2 } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type FacilityFormState, submitFacilityFormAction } from "../actions";

const textarea =
	"min-h-24 w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm";
const label = "flex flex-col gap-1.5 font-medium text-sm";
const hint = "font-normal text-muted-foreground text-xs";

export function FacilityRequestForm({
	rooms,
	today,
}: {
	rooms: { id: string; name: string; capacity: number | null }[];
	today: string;
}) {
	const [state, action, pending] = useActionState<FacilityFormState, FormData>(
		submitFacilityFormAction,
		{ attempt: 0 },
	);
	if (state.sentTo) {
		return (
			<section className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-card p-8 text-center">
				<CheckCircle2 className="size-10 text-hc-teal" aria-hidden="true" />
				<h2 className="font-bold font-heading text-2xl">Request sent</h2>
				<p className="max-w-md text-muted-foreground">
					Thank you! Our staff will review it and email you at{" "}
					<strong className="text-foreground">{state.sentTo}</strong>. The space
					isn&rsquo;t reserved until we confirm.
				</p>
			</section>
		);
	}
	const err = (field: string) =>
		state.field === field ? (
			<span className="font-normal text-destructive text-xs">
				{state.error}
			</span>
		) : null;
	return (
		<form action={action} className="flex flex-col gap-6" noValidate={false}>
			{state.error && !state.field ? (
				<p
					role="alert"
					className="rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-sm"
				>
					{state.error}
				</p>
			) : state.error ? (
				<p role="alert" className="sr-only">
					{state.error}
				</p>
			) : null}
			{/* Trap for bots: hidden from people and screen readers. */}
			<div
				aria-hidden="true"
				className="absolute -left-[9999px] h-0 overflow-hidden"
			>
				<label>
					Website
					<input name="website" tabIndex={-1} autoComplete="off" />
				</label>
			</div>

			<fieldset className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5">
				<legend className="px-1 font-bold font-heading text-lg">
					About you
				</legend>
				<label htmlFor="fr-name" className={label}>
					Your name
					<Input
						id="fr-name"
						name="name"
						required
						autoComplete="name"
						maxLength={120}
					/>
					{err("name")}
				</label>
				<div className="grid gap-4 sm:grid-cols-2">
					<label htmlFor="fr-email" className={label}>
						Email
						<Input
							id="fr-email"
							name="email"
							type="email"
							required
							autoComplete="email"
						/>
						{err("email")}
					</label>
					<label htmlFor="fr-phone" className={label}>
						Phone
						<Input
							id="fr-phone"
							name="phone"
							type="tel"
							required
							autoComplete="tel"
						/>
						{err("phone")}
					</label>
				</div>
				<label htmlFor="fr-organization" className={label}>
					<span>
						Organization <span className={hint}>(optional)</span>
					</span>
					<Input
						id="fr-organization"
						name="organization"
						maxLength={160}
						autoComplete="organization"
					/>
				</label>
			</fieldset>

			<fieldset className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5">
				<legend className="px-1 font-bold font-heading text-lg">
					Your event
				</legend>
				<label htmlFor="fr-eventName" className={label}>
					Event name
					<Input
						id="fr-eventName"
						name="eventName"
						required
						maxLength={160}
						placeholder="e.g. Smith baby shower"
					/>
					{err("eventName")}
				</label>
				<label className={label}>
					<span>
						What it&rsquo;s for <span className={hint}>(optional)</span>
					</span>
					<textarea name="description" maxLength={3000} className={textarea} />
				</label>
				<label htmlFor="fr-expectedCount" className={label}>
					<span>
						How many people? <span className={hint}>(about)</span>
					</span>
					<Input
						id="fr-expectedCount"
						name="expectedCount"
						type="number"
						min={1}
						max={5000}
						inputMode="numeric"
						className="w-32"
					/>
					{err("expectedCount")}
				</label>
				<div className="grid gap-4 sm:grid-cols-3">
					<label htmlFor="fr-startDate" className={label}>
						Date
						<Input
							id="fr-startDate"
							name="startDate"
							type="date"
							required
							min={today}
						/>
						{err("startDate")}
					</label>
					<label htmlFor="fr-startTime" className={label}>
						Start time
						<Input id="fr-startTime" name="startTime" type="time" required />
						{err("startTime")}
					</label>
					<label htmlFor="fr-endTime" className={label}>
						End time
						<Input id="fr-endTime" name="endTime" type="time" required />
						{err("endTime")}
					</label>
				</div>
				<label htmlFor="fr-endDate" className={label}>
					<span>
						Last day{" "}
						<span className={hint}>(only if it runs more than one day)</span>
					</span>
					<Input
						id="fr-endDate"
						name="endDate"
						type="date"
						min={today}
						className="w-48"
					/>
					{err("endDate")}
				</label>
				<p className={hint}>Include time to set up and clean up.</p>
				{rooms.length ? (
					<fieldset className="flex flex-col gap-2">
						<legend className="mb-1 font-medium text-sm">
							Which rooms?{" "}
							<span className={hint}>
								(leave blank if you&rsquo;re not sure)
							</span>
						</legend>
						{rooms.map((r) => (
							<label key={r.id} className="flex items-center gap-2 text-sm">
								<input
									type="checkbox"
									name="resourceId"
									value={r.id}
									className="size-4"
								/>
								{r.name}
								{r.capacity ? (
									<span className="text-muted-foreground">
										· up to {r.capacity}
									</span>
								) : null}
							</label>
						))}
					</fieldset>
				) : null}
				<label className={label}>
					<span>
						Anything else?{" "}
						<span className={hint}>(setup, tables, sound, food…)</span>
					</span>
					<textarea name="notes" maxLength={3000} className={textarea} />
				</label>
			</fieldset>

			<div>
				<Button type="submit" size="lg" disabled={pending}>
					{pending ? "Sending…" : "Send request"}
				</Button>
			</div>
		</form>
	);
}
