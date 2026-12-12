// Members app — enter the numbers for one service (docs/07 § 68).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { CountForm } from "@/modules/attendance/components/count-form";
import { getCountScreen } from "@/modules/attendance/queries";
import { getChurchPlace } from "@/modules/calendar/queries";
import { Notices } from "@/modules/congregation/components/notices";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Headcount" };

export default async function MyCountPage({
	params,
	searchParams,
}: {
	params: Promise<{ eventId: string; key: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const [{ eventId, key }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const screen = await getCountScreen(user, eventId, key).catch(() => null);
	if (!screen) notFound();
	const { timezone } = await getChurchPlace();
	return (
		<main className="flex flex-col gap-4">
			<Link
				href="/my/serving/headcounts"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Headcounts
			</Link>
			<header>
				<h1 className="font-extrabold font-heading text-2xl tracking-tight">
					{screen.event.name}
				</h1>
				<p className="text-muted-foreground text-sm">
					{formatInCampusTz(screen.startsAt, timezone, "weekdayDate")} ·{" "}
					{formatInCampusTz(screen.startsAt, timezone, "time")}
				</p>
				{screen.updatedBy ? (
					<p className="text-muted-foreground text-xs">
						Last saved by {screen.updatedBy}
					</p>
				) : null}
			</header>
			<Notices msg={sp.msg} />
			<CountForm
				eventId={eventId}
				sessionKey={key}
				categories={screen.categories}
				note={screen.note}
				app="my"
			/>
		</main>
	);
}
