// Station: name tags + parent pick-up tag with the same code (docs/07 § 69).
// Printing uses the iPad's Print (AirPrint) for now; labels sized for a
// specific label printer come once we know the church's model.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getTags } from "@/modules/attendance/checkin";
import {
	AutoPrint,
	PrintTagsButton,
} from "@/modules/attendance/components/print-tags";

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
					<PrintTagsButton />
					<Link
						href={`/station/${eventId}`}
						className="flex h-12 items-center rounded-xl border px-5 font-semibold"
					>
						Done — next family
					</Link>
				</div>
			</div>
			{sp.print === "1" ? <AutoPrint /> : null}

			<div className="hc-tags-sheet flex flex-wrap gap-4">
				{tags.children.map((c) => (
					<div key={c.name} className="hc-tag">
						<div className="flex items-start justify-between gap-2">
							<p className="font-black text-[26pt] leading-none">
								{c.name.split(" ")[0]}
							</p>
							<p className="font-black text-[20pt] leading-none tracking-wider">
								{tags.code}
							</p>
						</div>
						<p className="text-[12pt]">{c.name}</p>
						<div className="mt-auto flex items-end justify-between text-[10pt]">
							<span className="font-bold">{c.room ?? ""}</span>
							<span>
								{tags.eventName} · {day}
							</span>
						</div>
					</div>
				))}
				<div className="hc-tag">
					<div className="flex items-start justify-between gap-2">
						<p className="font-bold text-[12pt] uppercase tracking-wide">
							Parent pick-up
						</p>
						<p className="font-black text-[26pt] leading-none tracking-wider">
							{tags.code}
						</p>
					</div>
					<p className="text-[11pt]">
						{tags.children.map((c) => c.name.split(" ")[0]).join(", ")}
					</p>
					<div className="mt-auto flex items-end justify-between text-[10pt]">
						<span>{tags.familyName ?? ""}</span>
						<span>
							{tags.eventName} · {day}
						</span>
					</div>
				</div>
			</div>
		</div>
	);
}
