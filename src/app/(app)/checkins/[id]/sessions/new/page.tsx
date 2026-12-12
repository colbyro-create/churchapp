// "Count another date": turns the typed date + time into a date key.
import { redirect } from "next/navigation";
import { isDayKey } from "@/modules/attendance/report";
import { isTime } from "@/modules/attendance/sessions";

export default async function NewSessionPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ day?: string; time?: string; app?: string }>;
}) {
	const [{ id }, sp] = await Promise.all([params, searchParams]);
	if (!isDayKey(sp.day) || !isTime(sp.time)) {
		redirect(
			`/checkins/${id}?msg=${encodeURIComponent("Pick a date and time.")}`,
		);
	}
	redirect(`/checkins/${id}/sessions/d_${sp.day}_${sp.time.replace(":", "")}`);
}
