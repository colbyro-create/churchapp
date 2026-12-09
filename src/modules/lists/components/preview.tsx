import { PeopleRows } from "@/modules/people/components/people-rows";
import type { PersonListRow } from "@/modules/people/queries";

export const PREVIEW_ROWS = 20;

export function ListPreview({
	rows,
	total,
	summary,
}: {
	rows: PersonListRow[];
	total: number;
	summary: string[];
}) {
	return (
		<section className="flex flex-col gap-2" id="preview">
			<h2 className="font-semibold text-sm">
				Preview: {total} {total === 1 ? "person" : "people"}
			</h2>
			<p className="text-muted-foreground text-xs">{summary.join(" · ")}</p>
			{rows.length > 0 ? (
				<PeopleRows people={rows} photos={new Map()} />
			) : (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					Nobody matches these rules yet.
				</p>
			)}
			{total > rows.length ? (
				<p className="text-muted-foreground text-xs">
					Showing the first {rows.length}. Save the list to see everyone.
				</p>
			) : null}
		</section>
	);
}
