// One check-in event (docs/07 § 68): header + left menu like Planning
// Center's (Dates, Settings; kids check-in pieces marked "Soon").

import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { CheckinsTabs } from "@/modules/attendance/components/checkins-tabs";
import { EventNav } from "@/modules/attendance/components/event-nav";
import { getCheckinEvent } from "@/modules/attendance/queries";

export default async function CheckinEventLayout({
	params,
	children,
}: {
	params: Promise<{ id: string }>;
	children: React.ReactNode;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	if (!can(user, "attendance.view")) notFound();
	const e = await getCheckinEvent(user, id).catch(() => null);
	if (!e) notFound();
	return (
		<div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<CheckinsTabs active="checkins" />
				<Link
					href={`/attendance?events=${e.id}`}
					className="text-hc-accent text-sm hover:underline"
				>
					See {e.name} attendance →
				</Link>
			</div>
			<header>
				<Link
					href="/checkins"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Check-ins
				</Link>
				<h1 className="font-extrabold font-heading text-2xl tracking-tight sm:text-3xl">
					{e.name}
					{e.archived ? (
						<span className="ml-2 rounded-full bg-muted px-2 py-0.5 align-middle font-normal font-sans text-muted-foreground text-xs">
							Archived
						</span>
					) : null}
				</h1>
				<p className="text-muted-foreground text-sm">
					{e.serviceTypeName
						? `Every ${e.serviceTypeName} plan in Services`
						: e.calendarEventName
							? `Calendar: ${e.calendarEventName}`
							: "Dates added when counted"}
				</p>
			</header>
			<div className="grid gap-4 md:grid-cols-[12rem_minmax(0,1fr)]">
				<EventNav
					id={e.id}
					canManage={can(user, "attendance.manage")}
					canRun={can(user, "checkin.run")}
				/>
				<div className="min-w-0">{children}</div>
			</div>
		</div>
	);
}
