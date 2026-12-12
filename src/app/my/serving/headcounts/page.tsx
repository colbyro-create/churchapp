// Members app — Headcounts (docs/07 § 68). Ushers (or whoever is on an
// event's counting team) pick today's service and enter the numbers.
import { ChevronRight, ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { myHeadcountEvents } from "@/modules/attendance/queries";
import { getChurchPlace } from "@/modules/calendar/queries";
import { Notices } from "@/modules/congregation/components/notices";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Headcounts" };

export default async function MyHeadcountsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	const sp = await searchParams;
	const [events, { timezone }] = await Promise.all([
		myHeadcountEvents(user),
		getChurchPlace(),
	]);
	const now = Date.now();
	const today = new Date().toLocaleDateString("en-CA", { timeZone: timezone });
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
					Headcounts
				</h1>
				<p className="text-muted-foreground text-sm">
					Tap a service to enter how many were there.
				</p>
			</header>
			<Notices done={sp.done} msg={sp.msg} />
			{events.length === 0 ? (
				<div className="hc-card flex flex-col items-center gap-3 px-6 py-12 text-center">
					<ClipboardList className="size-8 text-hc-teal" aria-hidden="true" />
					<p className="font-bold font-heading">Nothing to count</p>
					<p className="max-w-sm text-muted-foreground text-sm">
						Headcounts are for the ushers team. Ask a staff member if you should
						have access.
					</p>
				</div>
			) : null}
			{events.map((e) => {
				const sessions = e.sessions.filter(
					(s) => s.startsAt.getTime() <= now + 36 * 3_600_000,
				);
				return (
					<section key={e.id} className="flex flex-col gap-2">
						<h2 className="font-bold font-heading text-lg">{e.name}</h2>
						{sessions.length ? (
							<ul className="hc-card divide-y p-0">
								{sessions.map((s) => (
									<li key={s.key}>
										<Link
											href={`/my/serving/headcounts/${e.id}/${s.key}`}
											className="flex items-center gap-3 p-4"
										>
											<span className="min-w-0 flex-1">
												<span className="block font-semibold">
													{formatInCampusTz(
														s.startsAt,
														timezone,
														"weekdayDate",
													)}
												</span>
												<span className="block truncate text-muted-foreground text-sm">
													{formatInCampusTz(s.startsAt, timezone, "time")}
													{s.title ? ` · ${s.title}` : ""}
												</span>
											</span>
											{s.total !== null ? (
												<span className="rounded-full bg-hc-teal/15 px-2.5 py-0.5 font-semibold text-sm tabular-nums">
													{s.total} ✓
												</span>
											) : (
												<span className="text-hc-accent text-sm">Count</span>
											)}
											<ChevronRight
												className="size-4 text-muted-foreground"
												aria-hidden="true"
											/>
										</Link>
									</li>
								))}
							</ul>
						) : (
							<p className="hc-card p-4 text-muted-foreground text-sm">
								No {e.name} this week yet.
							</p>
						)}
						{e.addByDate ? (
							<form
								action={`/my/serving/headcounts/${e.id}/new`}
								className="hc-card flex flex-wrap items-end gap-2 p-3"
							>
								<label className="flex flex-col gap-1 text-xs">
									Date
									<input
										type="date"
										name="day"
										max={today}
										defaultValue={today}
										required
										className="h-10 rounded-xl border bg-background px-2"
									/>
								</label>
								<label className="flex flex-col gap-1 text-xs">
									Time
									<input
										type="time"
										name="time"
										defaultValue={e.defaultTime ?? "19:00"}
										required
										className="h-10 rounded-xl border bg-background px-2"
									/>
								</label>
								<Button type="submit" variant="outline" className="rounded-xl">
									Count this date
								</Button>
							</form>
						) : null}
					</section>
				);
			})}
		</main>
	);
}
