// Congregation app — Serving: everywhere you're scheduled, with Accept /
// Decline, who's serving with you, your blockout dates (docs/07 § 47) and
// open spots on your teams (docs/07 § 48). Tabs: My schedule · Join a team
// · My team (team leaders, docs/07 § 63).

import {
	CalendarOff,
	ChevronRight,
	ClipboardList,
	Repeat,
	UsersRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ServingIcon } from "@/components/brand/tab-icons";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { canCountAnything } from "@/modules/attendance/queries";
import { AssignmentList } from "@/modules/congregation/components/assignment-list";
import { Notices } from "@/modules/congregation/components/notices";
import { ServingTabs } from "@/modules/congregation/components/serving-tabs";
import { openSpotsFor } from "@/modules/scheduling/coverage";
import { frequencyLabel } from "@/modules/scheduling/fill";
import { listMyBlockouts } from "@/modules/scheduling/queries";
import { acceptAllMineFormAction } from "@/modules/scheduling/requests-actions";
import { getMyServingFrequency } from "@/modules/scheduling/requests-queries";
import { rangeText } from "@/modules/scheduling/rules";
import { myLedTeams } from "@/modules/scheduling/team-queries";
import { listMyAssignments } from "@/modules/service-planning/assignments/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Serving" };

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
		myLedTeams(user),
		canCountAnything(user),
	]);
	const needsReply = rows.filter((r) => r.status === "unconfirmed").length;
	const self = can(user, "serve.self");
	return (
		<main className="flex flex-col gap-5">
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Serving
				</h1>
				<p className="text-muted-foreground text-sm">
					{needsReply
						? `${needsReply} ${needsReply === 1 ? "needs" : "need"} your reply.`
						: "Where you're scheduled. Thank you for serving!"}
				</p>
			</header>
			<ServingTabs
				active="schedule"
				showJoin={self}
				showTeam={led.length > 0}
			/>
			<Notices done={sp.done} msg={sp.msg} />
			{needsReply > 1 ? (
				<form action={acceptAllMineFormAction}>
					<input type="hidden" name="back" value="/my/serving" />
					<Button type="submit" size="lg" className="w-full rounded-2xl">
						Accept all {needsReply}
					</Button>
				</form>
			) : null}
			{rows.length ? (
				<section className="hc-card p-4">
					<AssignmentList rows={rows} />
				</section>
			) : (
				<div className="hc-card flex flex-col items-center gap-3 px-6 py-12 text-center">
					<ServingIcon className="size-8 text-hc-teal" />
					<p className="font-bold font-heading">Nothing scheduled yet</p>
					<p className="max-w-sm text-muted-foreground text-sm">
						When a team leader schedules you, it shows up here so you can accept
						or decline.
					</p>
					{self ? (
						<Button asChild className="rounded-xl">
							<Link href="/my/serving/join">Join a serve team</Link>
						</Button>
					) : null}
				</div>
			)}
			{counts ? (
				<Link
					href="/my/serving/headcounts"
					className="hc-card flex items-center gap-3 border-hc-teal/40 p-4"
				>
					<ClipboardList className="size-5 text-hc-teal" aria-hidden="true" />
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
			{open.length ? (
				<Link
					href="/my/serving/open"
					className="hc-card flex items-center gap-3 border-hc-teal/40 p-4"
				>
					<ServingIcon className="size-5 text-hc-teal" />
					<span className="min-w-0 flex-1">
						<span className="block font-semibold">
							{open.length} open {open.length === 1 ? "spot" : "spots"} on your
							teams
						</span>
						<span className="block truncate text-muted-foreground text-sm">
							Can you help? Tap to see and sign up.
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
							{often === null ? "As often as needed" : frequencyLabel(often)}
						</span>
					</span>
					<ChevronRight
						className="size-4 text-muted-foreground"
						aria-hidden="true"
					/>
				</Link>
			) : null}
			{user.personId ? (
				<Link
					href="/my/serving/blockouts"
					className="hc-card flex items-center gap-3 p-4"
				>
					<CalendarOff className="size-5 text-hc-teal" aria-hidden="true" />
					<span className="min-w-0 flex-1">
						<span className="block font-semibold">Dates I can't serve</span>
						<span className="block truncate text-muted-foreground text-sm">
							{blockouts.length
								? blockouts.map(rangeText).join(", ")
								: "Going out of town? Let your team leaders know."}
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
					href="/my/serving/join"
					className="hc-card flex items-center gap-3 p-4"
				>
					<UsersRound className="size-5 text-hc-teal" aria-hidden="true" />
					<span className="min-w-0 flex-1">
						<span className="block font-semibold">Join a serve team</span>
						<span className="block truncate text-muted-foreground text-sm">
							Ask to help on a team
						</span>
					</span>
					<ChevronRight
						className="size-4 text-muted-foreground"
						aria-hidden="true"
					/>
				</Link>
			) : null}
		</main>
	);
}
