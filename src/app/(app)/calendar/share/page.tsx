import { Download } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	dayOf,
	monthKey,
	monthTitle,
	parseMonth,
	shiftMonth,
} from "@/modules/calendar/grid";
import { getChurchPlace, listCalendars } from "@/modules/calendar/queries";
import {
	SHARE_FORMATS,
	type ShareFormat,
} from "@/modules/calendar/share/church";

export const dynamic = "force-dynamic";

export default async function SharePage({
	searchParams,
}: {
	searchParams: Promise<{
		month?: string;
		cal?: string | string[];
		headline?: string;
		verse?: string;
		go?: string;
	}>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "calendar.view")) notFound();
	const sp = await searchParams;
	const { timezone } = await getChurchPlace();
	const today = dayOf(new Date(), timezone);
	const m = parseMonth(sp.month) ?? {
		year: +today.slice(0, 4),
		month: +today.slice(5, 7),
	};
	const key = monthKey(m.year, m.month);
	const calendars = await listCalendars(user);
	// First visit: every calendar ticked. After "Update preview": what was ticked.
	const picked = sp.go
		? [sp.cal ?? []].flat().filter((id) => calendars.some((c) => c.id === id))
		: calendars.map((c) => c.id);
	const headline = (sp.headline ?? "").slice(0, 60);
	const verse = (sp.verse ?? "").slice(0, 60);

	const q = new URLSearchParams({ month: key });
	for (const id of picked) q.append("cal", id);
	if (headline) q.set("headline", headline);
	if (verse) q.set("verse", verse);
	const img = (f: ShareFormat, download = false) =>
		`/calendar/share/image?format=${f}&${q.toString()}${download ? "&download=1" : ""}`;
	const months = [-1, 0, 1, 2].map((d) => shiftMonth(m.year, m.month, d));

	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-5">
			<Link
				href={`/calendar?month=${key}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← Calendar
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">
					Share {monthTitle(m.year, m.month)}
				</h1>
				<p className="text-muted-foreground text-sm">
					Ready-made images for Instagram, Facebook and Sunday slides. Pick what
					to include, then tap Download.
				</p>
			</div>

			<form className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-4">
				<input type="hidden" name="go" value="1" />
				<fieldset className="flex flex-col gap-2">
					<legend className="mb-1 font-semibold text-sm">Month</legend>
					<div className="flex flex-wrap gap-2">
						{months.map((x) => {
							const k = monthKey(x.year, x.month);
							return (
								<label key={k} className="cursor-pointer">
									<input
										type="radio"
										name="month"
										value={k}
										defaultChecked={k === key}
										className="peer sr-only"
									/>
									<span className="block rounded-full border border-border px-3 py-1 text-sm peer-checked:border-transparent peer-checked:bg-hc-teal peer-checked:text-hc-deep peer-focus-visible:ring-2 peer-focus-visible:ring-hc-teal">
										{monthTitle(x.year, x.month)}
									</span>
								</label>
							);
						})}
					</div>
				</fieldset>
				<fieldset className="flex flex-col gap-2">
					<legend className="mb-1 font-semibold text-sm">
						Calendars to include
					</legend>
					<div className="flex flex-wrap gap-2">
						{calendars.map((c) => (
							<label
								key={c.id}
								className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-3 py-1 text-sm"
							>
								<input
									type="checkbox"
									name="cal"
									value={c.id}
									defaultChecked={picked.includes(c.id)}
									className="size-4 accent-[var(--color-hc-teal)]"
								/>
								<span
									aria-hidden="true"
									className="size-3 rounded-full"
									style={{ background: c.color }}
								/>
								{c.name}
							</label>
						))}
					</div>
				</fieldset>
				<div className="grid gap-3 sm:grid-cols-2">
					<div className="flex flex-col gap-1">
						<label htmlFor="sh-head" className="font-semibold text-sm">
							Headline (optional)
						</label>
						<Input
							id="sh-head"
							name="headline"
							maxLength={60}
							defaultValue={headline}
							placeholder="A fresh start, together."
						/>
					</div>
					<div className="flex flex-col gap-1">
						<label htmlFor="sh-verse" className="font-semibold text-sm">
							Verse (optional)
						</label>
						<Input
							id="sh-verse"
							name="verse"
							maxLength={60}
							defaultValue={verse}
							placeholder="Isaiah 43:19"
						/>
					</div>
				</div>
				<Button type="submit" className="w-fit">
					Update preview
				</Button>
			</form>

			{picked.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					Tick at least one calendar.
				</p>
			) : (
				<ul className="grid gap-5 sm:grid-cols-3">
					{(Object.keys(SHARE_FORMATS) as ShareFormat[]).map((f) => (
						<li
							key={f}
							className={`flex flex-col gap-2 ${f === "slide" ? "sm:col-span-3" : ""}`}
						>
							<p className="font-semibold text-sm">{SHARE_FORMATS[f].label}</p>
							{/* biome-ignore lint/performance/noImgElement: generated PNG, not a static asset. */}
							<img
								src={img(f)}
								alt={`${SHARE_FORMATS[f].label} preview`}
								width={SHARE_FORMATS[f].width}
								height={SHARE_FORMATS[f].height}
								loading="lazy"
								className="h-auto w-full rounded-2xl border border-border bg-hc-deep"
							/>
							<Button asChild variant="outline" className="w-fit">
								<a href={img(f, true)} download>
									<Download className="size-4" aria-hidden="true" /> Download
								</a>
							</Button>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
