import { redirect } from "next/navigation";
import { isDayKey } from "@/modules/attendance/report";
import { isTime } from "@/modules/attendance/sessions";

export default async function NewHeadcountPage({
	params,
	searchParams,
}: {
	params: Promise<{ eventId: string }>;
	searchParams: Promise<{ day?: string; time?: string }>;
}) {
	const [{ eventId }, sp] = await Promise.all([params, searchParams]);
	if (!isDayKey(sp.day) || !isTime(sp.time)) {
		redirect(
			`/my/serving/headcounts?msg=${encodeURIComponent("Pick a date and time.")}`,
		);
	}
	redirect(
		`/my/serving/headcounts/${eventId}/d_${sp.day}_${sp.time.replace(":", "")}`,
	);
}
