// "Your week" on the members Home (docs/07 § 90): the next 7 days of your
// serving (Accept right here), your groups (coral when cancelled or the
// leader posted an update) and your family's sign-ups.

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { respondToAssignmentFormAction } from "@/modules/service-planning/assignments/actions";
import type { WeekItem } from "../home-rules";

const DOT: Record<WeekItem["tone"], string> = {
	coral: "bg-hc-coral",
	sun: "bg-hc-sun",
	teal: "bg-hc-teal",
	sage: "bg-hc-sage",
};

export function YourWeek({
	items,
	dayOf,
}: {
	items: WeekItem[];
	dayOf: (d: Date) => string;
}) {
	return (
		<section aria-labelledby="your-week" className="flex flex-col gap-3">
			<h2
				id="your-week"
				className="font-extrabold font-heading text-2xl tracking-tight"
			>
				Your week
			</h2>
			{items.length === 0 ? (
				<p className="hc-card p-5 text-muted-foreground">
					Nothing on your calendar this week. See you Sunday!
				</p>
			) : (
				<ul className="hc-card flex flex-col px-4 py-1">
					{items.map((i) => (
						<li
							key={i.key}
							className="flex items-center gap-3 border-border border-b py-3 last:border-b-0"
						>
							<span
								aria-hidden="true"
								className={`size-2.5 shrink-0 rounded-full ${DOT[i.tone]}`}
							/>
							<Link href={i.href} className="min-w-0 flex-1">
								<span className="line-clamp-2 font-bold font-heading leading-snug">
									{i.title}
								</span>
								<span
									className={`line-clamp-2 text-sm ${i.tone === "coral" ? "font-semibold text-[#b5452d] dark:text-hc-coral" : "text-muted-foreground"}`}
								>
									{i.detail}
								</span>
							</Link>
							{i.acceptId ? (
								<form action={respondToAssignmentFormAction}>
									<input type="hidden" name="assignmentId" value={i.acceptId} />
									<input type="hidden" name="planId" value={i.planId ?? ""} />
									<input type="hidden" name="response" value="confirmed" />
									<Button type="submit" size="sm">
										Accept
									</Button>
								</form>
							) : (
								<span className="shrink-0 text-muted-foreground text-sm">
									{dayOf(i.at)}
								</span>
							)}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
