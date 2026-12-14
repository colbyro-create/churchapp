// Congregation app — Serving › My schedule (docs/07 §§ 47–48, look § 88):
// a coral banner when shifts on your teams need someone, a timeline of the
// weeks you serve (Accept / Can't make it), and your days off as chips.

import { ChevronRight, ClipboardList, Plus, Repeat, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ServingIcon } from "@/components/brand/tab-icons";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { canCountAnything } from "@/modules/attendance/queries";
import { AssignmentList } from "@/modules/congregation/components/assignment-list";
import { Notices } from "@/modules/congregation/components/notices";
import {
	ServingHeader,
	ServingTabs,
} from "@/modules/congregation/components/serving-tabs";
import { removeBlockoutFormAction } from "@/modules/scheduling/actions";
import { openSpotsFor } from "@/modules/scheduling/coverage";
import { frequencyLabel } from "@/modules/scheduling/fill";
import { listMyBlockouts } from "@/modules/scheduling/queries";
import { acceptAllMineFormAction } from "@/modules/scheduling/requests-actions";
import { getMyServingFrequency } from "@/modules/scheduling/requests-queries";
import { rangeText } from "@/modules/scheduling/rules";
import { leaderTeams } from "@/modules/scheduling/team-queries";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Serving" };

const sectionTitle = "font-bold font-heading text-lg";

export default async function MyServingPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	const sp = await searchParams;
	const [rows, blockouts, open, often, led, counts] = await Promise.all([
		listMyAssignments(user),
		listMyBlockouts(user),
		user.personId ? openSpotsFor(user.personId) : Promise.resolve([]),
		getMyServingFrequency(user),
		leaderTeams(user),
		canCountAnything(user),
	]);
	const needsReply = rows.filter((r) => r.status === "unconfirmed").length;
	const self = can(user, "serve.self");
	const shortDay = (d: Date, tz: string) =>
		d.toLocaleDateString("en-US", {
			timeZone: tz,
			month: "short",
			day: "numeric",
		});
	return (
		<main className="flex flex-col gap-5">
			<ServingHeader
				sub={
					needsReply
						? `${needsReply} ${needsReply === 1 ? "needs" : "need"} your reply.`
						: "Thank you for serving!"
				}
			/>
			<ServingTabs active="schedule" leaders={led.length > 0} />
			<Notices done={sp.done} msg={sp.msg} />

			{open.length ? (
				<section className="flex flex-col gap-2 rounded-3xl bg-hc-coral p-5 text-hc-deep">
					<h2 className="font-extrabold font-heading text-xl">
						{open.length} {open.length === 1 ? "shift needs" : "shifts need"}{" "}
						someone
					</h2>
					<p className="text-sm">
						{open
							.slice(0, 2)
							.map(
								(o) =>
									`${o.positionName} on ${shortDay(o.startsAt, o.timezone)}`,
							)
							.join(" · ")}
						{open.length > 2 ? ` · ${open.length - 2} more` : ""}
					</p>
					<Link
						href="/my/serving/open"
						className="mt-1 inline-flex h-11 items-center self-start rounded-full bg-hc-deep px-5 font-semibold text-base text-white"
					>
						See shifts
					</Link>
				</section>
			) : null}

			<section className="flex flex-col gap-3">
				<div className="flex items-center gap-2">
					<h2 className={`${sectionTitle} flex-1`}>Your weeks</h2>
					{needsReply > 1 ? (
						<form action={acceptAllMineFormAction}>
							<input type="hidden" name="back" value="/my/serving" />
							<Button type="submit" size="sm">
								Accept all {needsReply}
							</Button>
						</form>
					) : null}
				</div>
				{rows.length ? (
					<AssignmentList rows={rows} timeline />
				) : (
					<div className="hc-card flex flex-col items-center gap-3 px-6 py-10 text-center">
						<ServingIcon className="size-8 text-hc-teal" />
						<p className="font-bold font-heading">Nothing scheduled yet</p>
						<p className="max-w-sm text-muted-foreground text-sm">
							When a team leader schedules you, it shows up here so you can
							accept or decline.
						</p>
						{self ? (
							<Button asChild>
								<Link href="/my/serving/join">Join a team</Link>
							</Button>
						) : null}
					</div>
				)}
			</section>

			{user.personId ? (
				<section className="flex flex-col gap-3">
					<h2 className={sectionTitle}>Days I can't serve</h2>
					<div className="flex flex-wrap items-center gap-2">
						{blockouts.map((b) => (
							<form
								key={b.id}
								action={removeBlockoutFormAction}
								className="contents"
							>
								<input type="hidden" name="id" value={b.id} />
								<input type="hidden" name="back" value="/my/serving" />
								<button
									type="submit"
									title={b.note ?? undefined}
									aria-label={`Remove ${rangeText(b)}`}
									className="inline-flex h-11 items-center gap-2 rounded-full bg-hc-coral/15 px-4 font-semibold text-red-800 text-sm dark:text-hc-coral"
								>
									{rangeText(b)}
									<X className="size-4" aria-hidden="true" />
								</button>
							</form>
						))}
						<Link
							href="/my/serving/blockouts"
							className="inline-flex h-11 items-center gap-1.5 rounded-full border border-border px-4 font-semibold text-sm"
						>
							<Plus className="size-4" aria-hidden="true" />
							Add days
						</Link>
					</div>
					{!blockouts.length ? (
						<p className="text-muted-foreground text-sm">
							Going out of town? Add the days so your leaders won't schedule
							you.
						</p>
					) : null}
				</section>
			) : null}

			{counts || self ? (
				<section className="flex flex-col gap-3">
					{counts ? (
						<Link
							href="/my/serving/headcounts"
							className="hc-card flex items-center gap-3 p-4"
						>
							<ClipboardList
								className="size-5 text-hc-teal"
								aria-hidden="true"
							/>
							<span className="min-w-0 flex-1">
								<span className="block font-semibold">Headcounts</span>
								<span className="block truncate text-muted-foreground text-sm">
									Enter today's attendance numbers
								</span>
							</span>
							<ChevronRight
								className="size-4 text-muted-foreground"
								aria-hidden="true"
							/>
						</Link>
					) : null}
					{self ? (
						<Link
							href="/my/serving/preferences"
							className="hc-card flex items-center gap-3 p-4"
						>
							<Repeat className="size-5 text-hc-teal" aria-hidden="true" />
							<span className="min-w-0 flex-1">
								<span className="block font-semibold">How often I serve</span>
								<span className="block truncate text-muted-foreground text-sm">
									{often === null
										? "As often as needed"
										: frequencyLabel(often)}
								</span>
							</span>
							<ChevronRight
								className="size-4 text-muted-foreground"
								aria-hidden="true"
							/>
						</Link>
					) : null}
				</section>
			) : null}
		</main>
	);
}
