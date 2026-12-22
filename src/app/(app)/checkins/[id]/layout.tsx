// One check-in event (docs/07 §§ 68, 72): name, a link to its attendance,
// and three tabs (Dates, Settings, Kids station).

import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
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
		<div className="flex w-full flex-col gap-4">
			<CheckinsTabs active="checkins" />
			<PageHeader
				back={{ href: "/checkins", label: "Check-ins" }}
				title={e.name}
				description={
					e.serviceTypeName
						? `Every ${e.serviceTypeName} plan in Services`
						: e.calendarEventName
							? `Calendar: ${e.calendarEventName}`
							: "Dates added when counted"
				}
				meta={
					e.archived ? (
						<span className="rounded-full bg-muted px-3 py-1 text-muted-foreground">
							Archived
						</span>
					) : null
				}
				actions={
					<Link
						href={`/attendance?events=${e.id}`}
						className="inline-flex h-12 shrink-0 items-center rounded-full border border-border bg-card px-5 font-semibold text-base hover:bg-muted"
					>
						See attendance
					</Link>
				}
			/>
			<EventNav
				id={e.id}
				canManage={can(user, "attendance.manage")}
				canRun={can(user, "checkin.run")}
			/>
			<div className="min-w-0">{children}</div>
		</div>
	);
}
