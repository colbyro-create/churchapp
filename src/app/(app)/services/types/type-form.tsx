// The service type fields (new + settings).

import { Field, fieldCls } from "@/modules/service-planning/components/plan-ui";
import type { ServiceTypeRow } from "@/modules/service-planning/plans-queries";

export function TypeFields({ t }: { t?: ServiceTypeRow }) {
	return (
		<>
			<Field label="Name" htmlFor="st-name">
				<input
					id="st-name"
					name="name"
					required
					maxLength={80}
					defaultValue={t?.name}
					placeholder="Sunday Service"
					className={fieldCls}
				/>
			</Field>
			<div className="grid gap-4 sm:grid-cols-2">
				<Field
					label="Usual start time"
					htmlFor="st-time"
					hint="New plans start at this time."
				>
					<input
						id="st-time"
						name="defaultTime"
						type="time"
						defaultValue={t?.defaultTime ?? "10:00"}
						className={fieldCls}
					/>
				</Field>
				<Field label="Usual length (minutes)" htmlFor="st-len">
					<input
						id="st-len"
						name="defaultLengthMinutes"
						type="number"
						min={5}
						max={720}
						defaultValue={t?.defaultLengthMinutes ?? 75}
						className={fieldCls}
					/>
				</Field>
			</div>
			<Field label="Location (optional)" htmlFor="st-loc">
				<input
					id="st-loc"
					name="location"
					maxLength={200}
					defaultValue={t?.location ?? ""}
					placeholder="Main auditorium"
					className={fieldCls}
				/>
			</Field>
		</>
	);
}
