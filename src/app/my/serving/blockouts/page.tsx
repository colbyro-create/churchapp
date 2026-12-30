// Congregation app — dates you can't serve (docs/07 § 47). Schedulers see
// a warning next to your name for these days.
import { CalendarOff } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { NoRecordNotice } from "@/modules/congregation/components/no-record";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import {
	addBlockoutDaysFormAction,
	addBlockoutFormAction,
	removeBlockoutFormAction,
} from "@/modules/scheduling/actions";
import { SundayPicker } from "@/modules/scheduling/components/sunday-picker";
import {
	blockoutDayList,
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
	const [rows, { today, maxDay }, days] = await Promise.all([
		listMyBlockouts(user),
		blockoutDefaults(),
		blockoutDayList(user),
	]);
	// Sundays (and other service days) grouped by month (docs/07 § 150).
	const months = new Map<string, typeof days>();
	for (const d of days) {
		const k = d.day.slice(0, 7);
		months.set(k, [...(months.get(k) ?? []), d]);
	}
	const monthName = (k: string) =>
		new Date(`${k}-15T12:00:00Z`).toLocaleDateString("en-US", {
			timeZone: "UTC",
			month: "long",
			year: "numeric",
		});
	const chip = (day: string) => {
		const d = new Date(`${day}T12:00:00Z`);
		const sunday = d.getUTCDay() === 0;
		return {
			top: sunday
				? "Sun"
				: d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" }),
			num: d.getUTCDate(),
			label: d.toLocaleDateString("en-US", {
				timeZone: "UTC",
				weekday: "long",
				month: "long",
				day: "numeric",
			}),
		};
	};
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
				<NoRecordNotice back="/my/serving/blockouts" />
			) : (
				<>
					<section className="hc-card p-4">
						<h2 className="mb-3 font-bold font-heading">
							Add Sundays you'll be away
						</h2>
						<form
							action={addBlockoutDaysFormAction}
							className="flex flex-col gap-4"
						>
							<input type="hidden" name="back" value="/my/serving/blockouts" />
							<SundayPicker
								months={[...months.entries()].map(([k, list]) => ({
									key: k,
									name: monthName(k),
									days: list.map((d) => ({
										...chip(d.day),
										day: d.day,
										blocked: d.blocked,
									})),
								}))}
							/>
							<label
								htmlFor="bo-day-note"
								className="flex flex-col gap-1 text-sm"
							>
								Note (optional)
								<Input
									id="bo-day-note"
									name="note"
									maxLength={200}
									placeholder="e.g. Family vacation"
								/>
							</label>
							<div>
								<Button type="submit">Save</Button>
							</div>
						</form>
						<details className="mt-4 border-border border-t pt-3">
							<summary className="cursor-pointer text-muted-foreground text-sm">
								Other dates or a longer trip
							</summary>
							<form
								action={addBlockoutFormAction}
								className="mt-3 flex flex-col gap-3"
							>
								<input
									type="hidden"
									name="back"
									value="/my/serving/blockouts"
								/>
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
									<label
										htmlFor="bo-end"
										className="flex flex-col gap-1 text-sm"
									>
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
								<label
									htmlFor="bo-note"
									className="flex flex-col gap-1 text-sm"
								>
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
						</details>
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
