// Needed − N + for one position on one service (docs/07 §§ 151, 156).
// Used by the members-app Leaders grid and the leader-app Scheduler.
import { Minus, Plus } from "lucide-react";
import { stepPlanNeedFormAction } from "@/modules/service-planning/plans-actions";

export function NeedStepper({
	planId,
	positionId,
	position,
	day,
	needed,
	here,
	compact,
}: {
	planId: string;
	positionId: string;
	position: string;
	day: string;
	needed: number;
	here: string;
	/** Grid boxes: just the number. */
	compact?: boolean;
}) {
	return (
		<form
			action={stepPlanNeedFormAction}
			className="inline-flex items-center gap-1"
		>
			<input type="hidden" name="planId" value={planId} />
			<input type="hidden" name="positionId" value={positionId} />
			<input type="hidden" name="back" value={here} />
			<button
				type="submit"
				name="delta"
				value="-1"
				disabled={needed <= 0}
				aria-label={`Need one fewer ${position} on ${day}`}
				className="grid size-11 place-items-center rounded-full border border-border bg-background disabled:opacity-40"
			>
				<Minus className="size-4" aria-hidden="true" />
			</button>
			<span
				className={`text-center font-semibold tabular-nums ${compact ? "min-w-6 text-base" : "min-w-14 text-sm"}`}
				aria-live="polite"
			>
				{compact ? (
					<>
						{needed}
						<span className="sr-only"> needed</span>
					</>
				) : (
					`${needed} needed`
				)}
			</span>
			<button
				type="submit"
				name="delta"
				value="1"
				disabled={needed >= 50}
				aria-label={`Need one more ${position} on ${day}`}
				className="grid size-11 place-items-center rounded-full border border-border bg-background disabled:opacity-40"
			>
				<Plus className="size-4" aria-hidden="true" />
			</button>
		</form>
	);
}
