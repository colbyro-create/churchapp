import { CalendarClock, Eye, PencilLine } from "lucide-react";
import type { WeekStatus } from "../rules";

const LOOK: Record<
	WeekStatus,
	{ label: string; cls: string; Icon: typeof Eye }
> = {
	draft: {
		label: "Draft",
		cls: "bg-muted text-muted-foreground",
		Icon: PencilLine,
	},
	scheduled: {
		label: "Ready · shows on its Sunday",
		cls: "bg-hc-sun/25 text-hc-deep dark:text-hc-sun",
		Icon: CalendarClock,
	},
	showing: {
		label: "Parents can see it",
		cls: "bg-hc-teal/15 text-hc-teal-dark dark:text-hc-teal",
		Icon: Eye,
	},
};

export function KidsStatusPill({ status }: { status: WeekStatus }) {
	const { label, cls, Icon } = LOOK[status];
	return (
		<span
			className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold text-xs ${cls}`}
		>
			<Icon className="size-3.5" aria-hidden="true" />
			{label}
		</span>
	);
}
