// CCLI report (docs/07 § 127): songs used in services between two dates.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { CcliDownload } from "@/modules/present/components/ccli-download";
import { churchToday } from "@/modules/present/library-rules";
import { getCcliReport } from "@/modules/present/live";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "CCLI report" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default async function CcliReportPage({
	searchParams,
}: {
	searchParams: Promise<{ from?: string; to?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.edit")) notFound();
	const sp = await searchParams;
	const { timezone } = await getChurchPlace();
	const today = churchToday(new Date(), timezone);
	// Default: the last six months (CCLI reporting periods are six months).
	const sixAgo = new Date(Date.now() - 182 * 24 * 60 * 60 * 1000);
	const from =
		sp.from && DATE.test(sp.from) ? sp.from : churchToday(sixAgo, timezone);
	const to = sp.to && DATE.test(sp.to) ? sp.to : today;
	const rows = await getCcliReport(user, { from, to });
	const total = rows.reduce((n, r) => n + r.times, 0);
	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/services/songs", label: "Songs" }}
				title="CCLI report"
				description="Every song put on screen in a service between these dates — what CCLI asks you to report."
				actions={<CcliDownload from={from} to={to} />}
			/>
			<form className="flex flex-wrap items-end gap-3">
				<label htmlFor="ccli-from" className="flex flex-col gap-1 text-sm">
					From
					<Input id="ccli-from" type="date" name="from" defaultValue={from} />
				</label>
				<label htmlFor="ccli-to" className="flex flex-col gap-1 text-sm">
					To
					<Input id="ccli-to" type="date" name="to" defaultValue={to} />
				</label>
				<Button type="submit" variant="outline">
					Show
				</Button>
			</form>
			<p className="text-muted-foreground text-sm">
				{rows.length} {rows.length === 1 ? "song" : "songs"} · used {total}{" "}
				{total === 1 ? "time" : "times"}
			</p>
			{rows.length ? (
				<div className="overflow-x-auto rounded-2xl border">
					<table className="w-full text-sm">
						<thead className="bg-muted/60 text-left">
							<tr>
								<th className="p-3">Song</th>
								<th className="p-3">CCLI Song #</th>
								<th className="p-3 text-right">Times</th>
								<th className="p-3">Last used</th>
							</tr>
						</thead>
						<tbody className="divide-y">
							{rows.map((r) => (
								<tr key={r.songId}>
									<td className="p-3">
										<span className="font-semibold">{r.title}</span>
										{r.author ? (
											<span className="block text-muted-foreground text-xs">
												{r.author}
											</span>
										) : null}
									</td>
									<td className="p-3 tabular-nums">
										{r.ccliNumber ?? (
											<span className="text-[#b45309]">
												Missing — add it on the song
											</span>
										)}
									</td>
									<td className="p-3 text-right tabular-nums">{r.times}</td>
									<td className="whitespace-nowrap p-3">
										{formatInCampusTz(r.lastUsed, timezone, "date")}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : (
				<p className="rounded-2xl bg-muted/60 p-4 text-sm">
					No songs in services between these dates.
				</p>
			)}
		</main>
	);
}
