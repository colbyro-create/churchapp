// Change or remove one check-in station (docs/07 § 73). attendance.manage.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { StationFields } from "@/modules/attendance/components/station-fields";
import { CheckinsSubHeader } from "@/modules/attendance/components/sub-header";
import { listCheckinEvents } from "@/modules/attendance/queries";
import {
	removeStationFormAction,
	saveStationFormAction,
} from "@/modules/attendance/station-actions";
import { getStationById } from "@/modules/attendance/stations";

export const metadata: Metadata = { title: "Station" };
export const dynamic = "force-dynamic";

export default async function StationPage({
	params,
}: {
	params: Promise<{ stationId: string }>;
}) {
	const { stationId } = await params;
	const user = await getCurrentUser();
	if (!can(user, "attendance.manage")) notFound();
	const [station, events] = await Promise.all([
		getStationById(user, stationId).catch(() => null),
		listCheckinEvents(user),
	]);
	if (!station) notFound();
	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-5">
			<CheckinsSubHeader title={station.name} text="Change this station." />
			<form
				action={saveStationFormAction}
				className="flex flex-col gap-4 rounded-2xl border bg-card p-4 sm:p-5"
			>
				<StationFields
					station={station}
					events={events.map((e) => ({ id: e.id, name: e.name }))}
				/>
				<Button type="submit" className="w-fit">
					Save
				</Button>
			</form>
			<form action={removeStationFormAction}>
				<input type="hidden" name="id" value={station.id} />
				<Button type="submit" variant="outline" size="sm">
					Remove this station
				</Button>
			</form>
		</main>
	);
}
