// Congregation app — dates you can't serve (docs/07 § 47). Schedulers see
// a warning next to your name for these days.
import { CalendarOff } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import {
	addBlockoutFormAction,
	removeBlockoutFormAction,
} from "@/modules/scheduling/actions";
import {
	blockoutDefaults,
	listMyBlockouts,
} from "@/modules/scheduling/queries";
import { rangeText } from "@/modules/scheduling/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dates I can't serve" };

export default async function MyBlockoutsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	const { msg } = await searchParams;
	const [rows, { today, maxDay }] = await Promise.all([
		listMyBlockouts(user),
		blockoutDefaults(),
	]);
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my/serving">Serving</BackLink>
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Dates I can't serve
				</h1>
				<p className="text-muted-foreground text-sm">
					Your team leaders see these when they make the schedule, so they won't
					ask you to serve on these days.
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
			{!user.personId ? (
				<p className="hc-card p-4 text-sm">
					Your account isn't linked to a church record yet. Ask the church
					office to connect it.
				</p>
			) : (
				<>
					<section className="hc-card p-4">
						<h2 className="mb-3 font-bold font-heading">Add dates</h2>
						<form
							action={addBlockoutFormAction}
							className="flex flex-col gap-3"
						>
							<input type="hidden" name="back" value="/my/serving" />
							<div className="grid grid-cols-2 gap-3">
								<label
									htmlFor="bo-start"
									className="flex flex-col gap-1 text-sm"
								>
									First day
									<Input
										id="bo-start"
										type="date"
										name="startsOn"
										required
										min={today}
										max={maxDay}
										defaultValue={today}
									/>
								</label>
								<label htmlFor="bo-end" className="flex flex-col gap-1 text-sm">
									Last day
									<Input
										id="bo-end"
										type="date"
										name="endsOn"
										min={today}
										max={maxDay}
									/>
								</label>
							</div>
							<label htmlFor="bo-note" className="flex flex-col gap-1 text-sm">
								Note (optional)
								<Input
									id="bo-note"
									name="note"
									maxLength={200}
									placeholder="e.g. Family vacation"
								/>
							</label>
							<p className="text-muted-foreground text-xs">
								Just one day? Leave "Last day" empty.
							</p>
							<div>
								<Button type="submit" className="rounded-xl">
									Add
								</Button>
							</div>
						</form>
					</section>
					{rows.length ? (
						<section className="hc-card p-4">
							<ul className="flex flex-col divide-y">
								{rows.map((b) => (
									<li
										key={b.id}
										className="flex items-center gap-3 py-2 first:pt-0 last:pb-0"
									>
										<span className="min-w-0 flex-1">
											<span className="block font-semibold">
												{rangeText(b)}
											</span>
											{b.note ? (
												<span className="block truncate text-muted-foreground text-sm">
													{b.note}
												</span>
											) : null}
										</span>
										<form action={removeBlockoutFormAction}>
											<input type="hidden" name="id" value={b.id} />
											<ConfirmSubmit
												message={`Remove ${rangeText(b)}?`}
												variant="ghost"
											>
												Remove
											</ConfirmSubmit>
										</form>
									</li>
								))}
							</ul>
						</section>
					) : (
						<div className="hc-card flex flex-col items-center gap-2 px-6 py-8 text-center text-muted-foreground text-sm">
							<CalendarOff className="size-6 text-hc-teal" aria-hidden="true" />
							No dates added.
						</div>
					)}
				</>
			)}
		</main>
	);
}
