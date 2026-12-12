// Station: name tags + parent pick-up tag with the same code (docs/07 §§ 69,
// 73). Printing uses the iPad's Print (AirPrint), sized for this station's
// label roll; what each tag shows comes from Check-ins → Labels.
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getTags } from "@/modules/attendance/checkin";
import {
	AutoPrint,
	PrintTagsButton,
} from "@/modules/attendance/components/print-tags";
import { ChildTag, ParentTag } from "@/modules/attendance/components/tag";
import {
	printCss,
	STATION_COOKIE,
	stockFor,
} from "@/modules/attendance/label-rules";
import { getLabels, stationPrint } from "@/modules/attendance/stations";

function niceDay(day: string): string {
	const d = new Date(`${day}T12:00:00Z`);
	return d.toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	});
}

export default async function StationTagsPage({
	params,
	searchParams,
}: {
	params: Promise<{ eventId: string; sessionId: string }>;
	searchParams: Promise<{ code?: string; print?: string }>;
}) {
	const [{ eventId, sessionId }, sp] = await Promise.all([
		params,
		searchParams,
	]);
	const user = await getCurrentUser();
	const tags = await getTags(user, eventId, sessionId, sp.code).catch(
		() => null,
	);
	if (!tags) notFound();
	const day = niceDay(tags.day);
	const [labels, station] = await Promise.all([
		getLabels(),
		stationPrint((await cookies()).get(STATION_COOKIE)?.value),
	]);
	const stock = stockFor(station.labelStock);
	const printing = station.printMode === "airprint";
	return (
		<div className="flex flex-col gap-5">
			<div className="hc-no-print flex flex-col items-center gap-2 rounded-2xl border bg-card p-6 text-center">
				<p className="font-semibold text-emerald-700 dark:text-emerald-300">
					Checked in!
				</p>
				<p className="text-muted-foreground text-sm">Pick-up code</p>
				<p className="font-black font-heading text-6xl tracking-[0.2em]">
					{tags.code}
				</p>
				<p className="text-muted-foreground text-sm">
					Give the parent tag to the grown-up. Kids are picked up with this
					code.
				</p>
				<div className="mt-2 flex flex-wrap justify-center gap-2">
					{printing ? <PrintTagsButton /> : null}
					<Link
						href={`/station/${eventId}`}
						className="flex h-12 items-center rounded-xl border px-5 font-semibold"
					>
						Done — next family
					</Link>
				</div>
			</div>
			{sp.print === "1" && printing ? <AutoPrint /> : null}
			{/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own fixed CSS from label-rules */}
			<style dangerouslySetInnerHTML={{ __html: printCss(stock) }} />

			<div className="hc-tags-sheet flex flex-wrap gap-4">
				{tags.children.map((c) => (
					<ChildTag
						key={`${c.firstName}-${c.lastName}`}
						child={c}
						code={tags.code}
						eventName={tags.eventName}
						day={day}
						settings={labels.child}
						stock={stock}
					/>
				))}
				<ParentTag
					childNames={tags.children.map((c) => c.firstName)}
					familyName={tags.familyName}
					code={tags.code}
					eventName={tags.eventName}
					day={day}
					settings={labels.parent}
					stock={stock}
				/>
			</div>
		</div>
	);
}
