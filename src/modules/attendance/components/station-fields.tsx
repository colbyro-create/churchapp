// Fields for adding / changing a check-in station (docs/07 § 73).
import { LABEL_STOCKS } from "@/modules/attendance/label-rules";
import type { StationRow } from "@/modules/attendance/stations";
import { fieldCls } from "@/modules/service-planning/components/plan-ui";

export function StationFields({
	station,
	events,
}: {
	station?: StationRow;
	events: { id: string; name: string }[];
}) {
	return (
		<div className="grid gap-3 sm:grid-cols-2">
			{station ? <input type="hidden" name="id" value={station.id} /> : null}
			<label className="flex flex-col gap-1 text-sm">
				<span className="font-semibold">Name</span>
				<input
					name="name"
					required
					maxLength={60}
					defaultValue={station?.name ?? ""}
					placeholder="e.g. Kids desk iPad"
					className={fieldCls}
				/>
			</label>
			<label className="flex flex-col gap-1 text-sm">
				<span className="font-semibold">Opens to</span>
				<select
					name="checkinEventId"
					defaultValue={station?.eventId ?? ""}
					className={fieldCls}
				>
					<option value="">Choose each time</option>
					{events.map((e) => (
						<option key={e.id} value={e.id}>
							{e.name}
						</option>
					))}
				</select>
			</label>
			<label className="flex flex-col gap-1 text-sm">
				<span className="font-semibold">Printing</span>
				<select
					name="printMode"
					defaultValue={station?.printMode ?? "airprint"}
					className={fieldCls}
				>
					<option value="airprint">Print tags (AirPrint)</option>
					<option value="off">Don&rsquo;t print — show the code only</option>
				</select>
			</label>
			<label className="flex flex-col gap-1 text-sm">
				<span className="font-semibold">Label size</span>
				<select
					name="labelStock"
					defaultValue={station?.labelStock ?? "brother_62x100"}
					className={fieldCls}
				>
					{LABEL_STOCKS.map((s) => (
						<option key={s.value} value={s.value}>
							{s.label}
						</option>
					))}
				</select>
			</label>
		</div>
	);
}
