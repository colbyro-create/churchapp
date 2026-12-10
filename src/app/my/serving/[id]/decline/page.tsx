// Congregation app — "I can't make it" on a team where volunteers pick
// their replacement (docs/07 § 48). Shows free adult teammates on the same
// position; the one picked is asked to accept, and leaders are told.
import { UserRoundSearch } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { declineWithReplacementFormAction } from "@/modules/scheduling/actions";
import { replacementChoices } from "@/modules/scheduling/coverage";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Find a replacement" };

export default async function FindReplacementPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const [{ id }, { msg }] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	if (!user.personId) notFound();
	const mine = (await listMyAssignments(user)).find((a) => a.id === id);
	if (!mine) notFound();
	if (mine.status === "declined") redirect("/my/serving");
	const options = await replacementChoices(id, user.personId);
	if (!options) notFound();
	const when = formatInCampusTz(
		mine.plan.event.startsAt,
		mine.plan.event.campus.timezone,
		"datetime",
	);
	return (
		<main className="flex flex-col gap-5">
			<Link
				href="/my/serving"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Serving
			</Link>
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Find a replacement
				</h1>
				<p className="text-muted-foreground text-sm">
					{mine.teamPosition.name} · {mine.plan.title} · {when}
				</p>
			</header>
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			<section className="hc-card flex flex-col gap-3 p-4">
				<h2 className="font-bold font-heading">Who can cover for you?</h2>
				{options.choices.length ? (
					<>
						<p className="text-muted-foreground text-sm">
							These teammates serve {mine.teamPosition.name} and are free that
							day. The one you pick gets a message asking them to accept, and
							your team leaders are told.
						</p>
						<ul className="flex flex-col divide-y">
							{options.choices.map((c) => (
								<li
									key={c.personId}
									className="flex items-center gap-3 py-2 first:pt-0 last:pb-0"
								>
									<span className="flex-1 font-semibold">{c.name}</span>
									<form action={declineWithReplacementFormAction}>
										<input type="hidden" name="assignmentId" value={id} />
										<input
											type="hidden"
											name="replacementPersonId"
											value={c.personId}
										/>
										<ConfirmSubmit
											message={`Ask ${c.name} to take your ${mine.teamPosition.name} spot? You'll come off the schedule.`}
											variant="outline"
											className="rounded-xl"
										>
											Ask {c.name}
										</ConfirmSubmit>
									</form>
								</li>
							))}
						</ul>
					</>
				) : (
					<div className="flex flex-col items-center gap-2 py-4 text-center text-muted-foreground text-sm">
						<UserRoundSearch
							className="size-6 text-hc-teal"
							aria-hidden="true"
						/>
						No one else on {mine.teamPosition.name} is free that day.
					</div>
				)}
			</section>
			<section className="hc-card flex flex-col gap-2 p-4">
				<h2 className="font-bold font-heading">Can't find anyone?</h2>
				<p className="text-muted-foreground text-sm">
					Let your team leaders know, and they'll find someone.
				</p>
				<form action={declineWithReplacementFormAction}>
					<input type="hidden" name="assignmentId" value={id} />
					<Button type="submit" variant="outline" className="rounded-xl">
						Tell my leaders I can't make it
					</Button>
				</form>
			</section>
		</main>
	);
}
