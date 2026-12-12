// Name + what the event follows (service type / calendar event / dates by hand).
import { Button } from "@/components/ui/button";
import { fieldCls } from "@/modules/service-planning/components/plan-ui";

export type EventFormValues = {
	name: string;
	description: string | null;
	serviceTypeId: string | null;
	calendarEventId: string | null;
	defaultTime: string | null;
};

export function EventForm({
	action,
	values,
	choices,
	submitLabel,
	id,
}: {
	action: (f: FormData) => Promise<void>;
	values: EventFormValues;
	choices: {
		serviceTypes: { id: string; name: string }[];
		calendarEvents: { id: string; label: string }[];
	};
	submitLabel: string;
	id?: string;
}) {
	const link = values.serviceTypeId
		? "service"
		: values.calendarEventId
			? "calendar"
			: "none";
	return (
		<form action={action} className="flex flex-col gap-4">
			{id ? <input type="hidden" name="id" value={id} /> : null}
			<label className="flex flex-col gap-1 text-sm">
				<span className="font-medium">Name</span>
				<input
					name="name"
					required
					maxLength={80}
					defaultValue={values.name}
					placeholder="Sunday Morning"
					className={fieldCls}
				/>
			</label>
			<fieldset className="flex flex-col gap-2 text-sm">
				<legend className="mb-1 font-medium">
					Which dates does it happen on?
				</legend>
				<label className="flex items-start gap-2 rounded-xl border p-3">
					<input
						type="radio"
						name="link"
						value="service"
						defaultChecked={link === "service"}
						className="mt-1"
					/>
					<span className="flex min-w-0 flex-1 flex-col gap-2">
						<span>
							<span className="font-medium">Every service plan of a type</span>
							<span className="block text-muted-foreground text-xs">
								Each plan in Services is a date to count — they stay connected.
							</span>
						</span>
						<select
							name="serviceTypeId"
							defaultValue={
								values.serviceTypeId ?? choices.serviceTypes[0]?.id ?? ""
							}
							className={fieldCls}
						>
							{choices.serviceTypes.map((t) => (
								<option key={t.id} value={t.id}>
									{t.name}
								</option>
							))}
						</select>
					</span>
				</label>
				<label className="flex items-start gap-2 rounded-xl border p-3">
					<input
						type="radio"
						name="link"
						value="calendar"
						defaultChecked={link === "calendar"}
						className="mt-1"
					/>
					<span className="flex min-w-0 flex-1 flex-col gap-2">
						<span>
							<span className="font-medium">A calendar event</span>
							<span className="block text-muted-foreground text-xs">
								Each date it happens (repeating events too) is a date to count.
							</span>
						</span>
						<select
							name="calendarEventId"
							defaultValue={values.calendarEventId ?? ""}
							className={fieldCls}
						>
							<option value="">Pick an event…</option>
							{choices.calendarEvents.map((e) => (
								<option key={e.id} value={e.id}>
									{e.label}
								</option>
							))}
						</select>
					</span>
				</label>
				<label className="flex items-start gap-2 rounded-xl border p-3">
					<input
						type="radio"
						name="link"
						value="none"
						defaultChecked={link === "none"}
						className="mt-1"
					/>
					<span>
						<span className="font-medium">Dates added when counted</span>
						<span className="block text-muted-foreground text-xs">
							Pick the date each time you count (good for youth night or a
							conference).
						</span>
					</span>
				</label>
			</fieldset>
			<label className="flex flex-col gap-1 text-sm">
				<span className="font-medium">Usual start time</span>
				<input
					type="time"
					name="defaultTime"
					defaultValue={values.defaultTime ?? ""}
					className={`${fieldCls} w-36`}
				/>
				<span className="text-muted-foreground text-xs">
					Used for dates added by hand.
				</span>
			</label>
			<label className="flex flex-col gap-1 text-sm">
				<span className="font-medium">Description (optional)</span>
				<textarea
					name="description"
					maxLength={500}
					rows={2}
					defaultValue={values.description ?? ""}
					className="rounded-md border border-input bg-background px-3 py-2 text-sm"
				/>
			</label>
			<Button type="submit" className="w-fit">
				{submitLabel}
			</Button>
		</form>
	);
}
