// "Where you're serving" list with Accept / Decline (assignment.respond is
// checked by the action), who's serving with you (adults' first names) and
// "Can't make it?" after accepting. Used on Home and the Serving tab.

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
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
		label: "Can't make it",
		cls: "bg-hc-coral/15 text-red-700 dark:text-hc-coral",
	},
} as const;

const dayLabel = (a: MyAssignmentRow) =>
	a.plan.event.startsAt.toLocaleDateString("en-US", {
		timeZone: a.plan.event.campus.timezone,
		weekday: "short",
		month: "short",
		day: "numeric",
	});

/**
 * Plain list (Home, alerts), or — on My schedule — a timeline: a teal line
 * down the left with each week's date above its card (docs/07 § 88).
 */
export function AssignmentList({
	rows,
	timeline = false,
}: {
	rows: MyAssignmentRow[];
	timeline?: boolean;
}) {
	return (
		<ul
			className={
				timeline
					? "ml-2 flex flex-col gap-1 border-hc-teal border-l-[3px] pl-4"
					: "flex flex-col divide-y"
			}
		>
			{rows.map((a, i) => (
				<li
					key={a.id}
					className={
						timeline
							? "flex flex-col gap-2"
							: "flex flex-col gap-2 py-3 first:pt-0"
					}
				>
					{timeline && (i === 0 || dayLabel(rows[i - 1]) !== dayLabel(a)) ? (
						<span className="mt-3 font-extrabold font-heading text-hc-accent text-sm first:mt-0">
							{dayLabel(a)}
						</span>
					) : null}
					<div
						className={
							timeline ? "hc-card flex flex-col gap-2 p-4" : "contents"
						}
					>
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
								className={`shrink-0 rounded-md px-2 py-0.5 font-semibold text-xs ${STATUS[a.status].cls}`}
							>
								{STATUS[a.status].label}
							</span>
						</div>
						{a.teammates.length ? (
							<p className="text-muted-foreground text-xs">
								<span className="font-medium">Serving with you:</span>{" "}
								{a.teammates
									.map((t) => `${t.firstName} (${t.positionName})`)
									.join(", ")}
							</p>
						) : null}
						{a.status === "confirmed" && a.findReplacement ? (
							<Link
								href={`/my/serving/${a.id}/decline`}
								className="text-muted-foreground text-xs underline-offset-2 hover:underline"
							>
								Can't make it? Find a replacement
							</Link>
						) : null}
						{a.status === "confirmed" && !a.findReplacement ? (
							<form action={respondToAssignmentFormAction}>
								<input type="hidden" name="assignmentId" value={a.id} />
								<input type="hidden" name="planId" value={a.plan.id} />
								<input type="hidden" name="response" value="declined" />
								<ConfirmSubmit
									message="Let your team leaders know you can't make it?"
									variant="ghost"
									className="h-7 rounded-xl px-2 text-muted-foreground text-xs"
								>
									Can't make it?
								</ConfirmSubmit>
							</form>
						) : null}
						{a.status === "unconfirmed" ? (
							<div className="flex gap-2">
								{(["confirmed", "declined"] as const).map((r) =>
									r === "declined" && a.findReplacement ? (
										<Button
											key={r}
											asChild
											size="sm"
											variant="outline"
											className="rounded-xl"
										>
											<Link href={`/my/serving/${a.id}/decline`}>Decline</Link>
										</Button>
									) : (
										<form key={r} action={respondToAssignmentFormAction}>
											<input type="hidden" name="assignmentId" value={a.id} />
											<input type="hidden" name="planId" value={a.plan.id} />
											<input type="hidden" name="response" value={r} />
											<Button
												type="submit"
												size="sm"
												variant={r === "confirmed" ? "default" : "outline"}
												className="rounded-xl"
											>
												{r === "confirmed" ? "Accept" : "Decline"}
											</Button>
										</form>
									),
								)}
							</div>
						) : null}
					</div>
				</li>
			))}
		</ul>
	);
}
