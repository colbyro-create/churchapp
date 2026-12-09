import { Plus, Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	listRegistrations,
	type RegistrationRow,
} from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign-ups" };

function status(r: RegistrationRow): { text: string; cls: string } {
	if (!r.window.open) {
		const text = {
			pending: "Waiting for approval",
			closed: "Closed",
			not_yet: "Opens soon",
			ended: "Ended",
		}[r.window.reason];
		return { text, cls: "bg-muted text-muted-foreground" };
	}
	if (r.spotsLeft === 0)
		return { text: "Full · waitlist", cls: "bg-hc-sun/40" };
	return {
		text: "Open",
		cls: "bg-hc-teal/15 text-hc-teal-dark dark:text-hc-teal",
	};
}

export default async function RegistrationsPage() {
	const user = await getCurrentUser();
	const leader = can(user, "registration.view");
	if (!leader && !user.personId) notFound();
	const rows = await listRegistrations(user);
	const { timezone } = await getChurchPlace();

	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-5">
			<header className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h1 className="font-extrabold font-heading text-2xl">Sign-ups</h1>
					<p className="text-muted-foreground text-sm">
						{leader
							? "Every upcoming event that takes sign-ups."
							: "Events you can sign up for."}
					</p>
				</div>
				{can(user, "registration.manage") && can(user, "event.create") ? (
					<Button asChild>
						<Link href="/calendar/new">
							<Plus className="size-4" aria-hidden="true" /> New event with
							sign-ups
						</Link>
					</Button>
				) : null}
			</header>

			{rows.length === 0 ? (
				<div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed p-8 text-center">
					<Ticket className="size-8 text-hc-coral" aria-hidden="true" />
					<p className="font-medium">No sign-ups right now.</p>
					{can(user, "registration.manage") ? (
						<p className="max-w-sm text-muted-foreground text-sm">
							Open any event on the calendar and tap{" "}
							<strong>Take sign-ups</strong>, or tick the box when you create
							one.
						</p>
					) : null}
				</div>
			) : (
				<ul className="flex flex-col gap-2">
					{rows.map((r) => {
						const st = status(r);
						return (
							<li key={r.id}>
								<Link
									href={`/registrations/${r.id}`}
									className="flex items-stretch overflow-hidden rounded-2xl border border-border bg-card transition hover:border-hc-teal/60 hover:shadow-md"
								>
									<span
										aria-hidden="true"
										className="w-2 shrink-0"
										style={{ background: r.color }}
									/>
									<span className="flex min-w-0 flex-1 flex-col gap-0.5 px-3 py-2.5">
										<span className="truncate font-bold font-heading">
											{r.eventName}
										</span>
										<span className="text-muted-foreground text-sm">
											{formatInCampusTz(
												r.startsAt,
												timezone,
												r.allDay ? "date" : "datetime",
											)}
										</span>
										<span className="text-sm">
											{r.capacity === null
												? `${r.confirmed} signed up`
												: `${r.confirmed} of ${r.capacity} spots`}
											{r.waitlisted ? ` · ${r.waitlisted} waiting` : ""}
										</span>
									</span>
									<span className="flex flex-col items-end justify-center gap-1 p-3">
										<span
											className={`rounded-full px-2.5 py-0.5 font-semibold text-xs ${st.cls}`}
										>
											{st.text}
										</span>
										{r.mineCount ? (
											<span className="rounded-full bg-hc-coral/25 px-2.5 py-0.5 font-semibold text-xs">
												You're signed up
											</span>
										) : null}
									</span>
								</Link>
							</li>
						);
					})}
				</ul>
			)}
		</main>
	);
}
