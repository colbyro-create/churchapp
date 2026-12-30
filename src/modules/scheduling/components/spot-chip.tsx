// A scheduled person as a coloured box (docs/07 § 156).
import { Check, Mail, X } from "lucide-react";
import {
	SPOT_CLASS,
	SPOT_WORD,
	type SpotStatus,
	spotLook,
} from "../status-look";

export function SpotChip({
	name,
	status,
	notified,
	className = "",
}: {
	name: string;
	status: SpotStatus;
	notified: boolean;
	className?: string;
}) {
	const look = spotLook({ status, notified });
	return (
		<span
			className={`flex min-h-9 min-w-0 items-center gap-1.5 rounded-lg px-2.5 font-semibold text-sm ${SPOT_CLASS[look]} ${className}`}
			title={`${name} (${SPOT_WORD[look]})`}
		>
			{look === "notSent" ? (
				<Mail className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
			) : look === "accepted" ? (
				<Check className="size-3.5 shrink-0" aria-hidden="true" />
			) : look === "declined" ? (
				<X className="size-3.5 shrink-0" aria-hidden="true" />
			) : (
				<span className="shrink-0" aria-hidden="true">
					?
				</span>
			)}
			<span className={`truncate ${look === "declined" ? "line-through" : ""}`}>
				{name}
			</span>
			<span className="sr-only"> ({SPOT_WORD[look]})</span>
		</span>
	);
}

/** Key under the grid. */
export function SpotLegend({ className = "" }: { className?: string }) {
	const items = [
		["notSent", "Not sent yet (tap Send)"],
		["waiting", "Waiting for a reply"],
		["accepted", "Accepted"],
		["declined", "Can't serve"],
	] as const;
	return (
		<ul
			className={`flex flex-wrap gap-x-5 gap-y-2 text-muted-foreground text-sm ${className}`}
		>
			{items.map(([k, label]) => (
				<li key={k} className="flex items-center gap-2">
					<span
						className={`h-3.5 w-6 rounded ${SPOT_CLASS[k]}`}
						aria-hidden="true"
					/>
					{label}
				</li>
			))}
		</ul>
	);
}
