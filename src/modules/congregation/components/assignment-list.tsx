// "Where you're serving" list with Accept / Decline (assignment.respond is
// checked by the action). Used on Home and the Serving tab.

import { Button } from "@/components/ui/button";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { respondToAssignmentFormAction } from "@/modules/service-planning/assignments/actions";
import type { MyAssignmentRow } from "@/modules/service-planning/assignments/queries";

const STATUS = {
	unconfirmed: {
		label: "Needs reply",
		cls: "bg-hc-sun/25 text-amber-700 dark:text-hc-sun",
	},
	confirmed: {
		label: "Confirmed",
		cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
	},
	declined: {
		label: "Declined",
		cls: "bg-hc-coral/15 text-red-700 dark:text-hc-coral",
	},
} as const;

export function AssignmentList({ rows }: { rows: MyAssignmentRow[] }) {
	return (
		<ul className="flex flex-col divide-y">
			{rows.map((a) => (
				<li key={a.id} className="flex flex-col gap-2 py-3 first:pt-0">
					<div className="flex items-start gap-2">
						<div className="min-w-0 flex-1">
							<span className="block truncate font-semibold">
								{a.plan.title}
							</span>
							<span className="text-muted-foreground text-xs">
								{formatInCampusTz(
									a.plan.event.startsAt,
									a.plan.event.campus.timezone,
									"datetime",
								)}{" "}
								· {a.teamPosition.name}
							</span>
						</div>
						<span
							className={`shrink-0 rounded-full px-2 py-0.5 font-medium text-xs ${STATUS[a.status].cls}`}
						>
							{STATUS[a.status].label}
						</span>
					</div>
					{a.status === "unconfirmed" ? (
						<div className="flex gap-2">
							{(["confirmed", "declined"] as const).map((r) => (
								<form key={r} action={respondToAssignmentFormAction}>
									<input type="hidden" name="assignmentId" value={a.id} />
									<input type="hidden" name="planId" value={a.plan.id} />
									<input type="hidden" name="response" value={r} />
									<Button
										type="submit"
										size="sm"
										variant={r === "confirmed" ? "default" : "outline"}
										className="rounded-full"
									>
										{r === "confirmed" ? "Accept" : "Decline"}
									</Button>
								</form>
							))}
						</div>
					) : null}
				</li>
			))}
		</ul>
	);
}
