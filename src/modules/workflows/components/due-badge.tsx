// A small due-date chip for workflow cards (docs/07 § 65).

import { type DueState, dueLabel } from "../rules";

const tone: Record<DueState, string> = {
	overdue: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
	today: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
	soon: "bg-muted text-foreground",
	later: "bg-muted text-muted-foreground",
	none: "bg-muted text-muted-foreground",
};

export function DueBadge({
	dueAt,
	due,
	now,
}: {
	dueAt: Date | null;
	due: DueState;
	now: Date;
}) {
	return (
		<span
			className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-xs ${tone[due]}`}
		>
			{dueLabel(dueAt, now)}
		</span>
	);
}
