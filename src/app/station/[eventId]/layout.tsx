// Station frame: event name, today, and three big tabs (docs/07 § 69).
import Link from "next/link";
import { notFound } from "next/navigation";
import { HcMark } from "@/components/brand/hc-mark";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getStation } from "@/modules/attendance/checkin";
import { StationTabs } from "@/modules/attendance/components/station-tabs";
import { getChurchPlace } from "@/modules/calendar/queries";

export default async function StationEventLayout({
	children,
	params,
}: {
	children: React.ReactNode;
	params: Promise<{ eventId: string }>;
}) {
	const { eventId } = await params;
	const user = await getCurrentUser();
	const station = await getStation(user, eventId).catch(() => null);
	if (!station) notFound();
	const { timezone } = await getChurchPlace();
	return (
		<div className="flex min-h-dvh flex-col">
			<header className="hc-no-print border-b bg-card">
				<div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3 px-4 py-3">
					<HcMark className="h-7 w-auto text-hc-accent" title="" />
					<div className="min-w-0 flex-1">
						<p className="truncate font-bold font-heading text-lg leading-tight">
							{station.event.name}
						</p>
						<p className="text-muted-foreground text-xs">
							{formatInCampusTz(station.session.startsAt, timezone, "long")}
							{station.session.title ? ` · ${station.session.title}` : ""}
						</p>
					</div>
					<Link
						href="/station"
						className="text-muted-foreground text-xs underline"
					>
						Exit
					</Link>
				</div>
				<div className="mx-auto max-w-4xl px-4 pb-3">
					<StationTabs eventId={eventId} />
				</div>
			</header>
			<main className="mx-auto w-full max-w-4xl flex-1 px-4 py-5">
				{children}
			</main>
		</div>
	);
}
