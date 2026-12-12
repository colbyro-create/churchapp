// Room settings fields (docs/07 § 69), shared by edit + add forms.
import { gradeLabel } from "../checkin-rules";

const GRADES = Array.from({ length: 14 }, (_, i) => i - 1);

type Values = {
	name?: string;
	minMonths?: number | null;
	maxMonths?: number | null;
	minGrade?: number | null;
	maxGrade?: number | null;
	categoryId?: string | null;
	capacity?: number | null;
};

const years = (m: number | null | undefined) =>
	m === null || m === undefined ? "" : String(Math.round((m / 12) * 10) / 10);

export function RoomFields({
	values = {},
	categories,
	fieldCls,
}: {
	values?: Values;
	categories: { id: string; name: string }[];
	fieldCls: string;
}) {
	return (
		<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
			<label className="flex flex-col gap-1 text-xs sm:col-span-2 lg:col-span-1">
				Room name
				<input
					name="name"
					defaultValue={values.name ?? ""}
					required
					maxLength={60}
					className={fieldCls}
				/>
			</label>
			<label className="flex flex-col gap-1 text-xs">
				From age (years)
				<input
					name="fromYears"
					inputMode="decimal"
					defaultValue={years(values.minMonths)}
					placeholder="Any"
					className={fieldCls}
				/>
			</label>
			<label className="flex flex-col gap-1 text-xs">
				Under age (years)
				<input
					name="underYears"
					inputMode="decimal"
					defaultValue={
						values.maxMonths === null || values.maxMonths === undefined
							? ""
							: years(values.maxMonths + 1)
					}
					placeholder="Any"
					className={fieldCls}
				/>
			</label>
			<label className="flex flex-col gap-1 text-xs">
				Up to this many kids
				<input
					name="capacity"
					inputMode="numeric"
					defaultValue={values.capacity ?? ""}
					placeholder="No limit"
					className={fieldCls}
				/>
			</label>
			<label className="flex flex-col gap-1 text-xs">
				From grade
				<select
					name="minGrade"
					defaultValue={values.minGrade ?? ""}
					className={fieldCls}
				>
					<option value="">Any</option>
					{GRADES.map((g) => (
						<option key={g} value={g}>
							{gradeLabel(g)}
						</option>
					))}
				</select>
			</label>
			<label className="flex flex-col gap-1 text-xs">
				To grade
				<select
					name="maxGrade"
					defaultValue={values.maxGrade ?? ""}
					className={fieldCls}
				>
					<option value="">Any</option>
					{GRADES.map((g) => (
						<option key={g} value={g}>
							{gradeLabel(g)}
						</option>
					))}
				</select>
			</label>
			<label className="flex flex-col gap-1 text-xs sm:col-span-2">
				Adds to headcount group
				<select
					name="categoryId"
					defaultValue={values.categoryId ?? ""}
					className={fieldCls}
				>
					<option value="">None</option>
					{categories.map((c) => (
						<option key={c.id} value={c.id}>
							{c.name}
						</option>
					))}
				</select>
			</label>
		</div>
	);
}
