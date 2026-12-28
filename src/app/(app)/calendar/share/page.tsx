import { Download } from "lucide-react";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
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
import { SHARE_FORMATS } from "@/modules/calendar/share/church";

export const dynamic = "force-dynamic";

export default async function SharePage({
	searchParams,
}: {
	searchParams: Promise<{
		month?: string;
		cal?: string | string[];
		go?: string;
		hide?: string;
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

	const q = new URLSearchParams({ month: key });
	for (const id of picked) q.append("cal", id);
	const hidePrivate = sp.go ? sp.hide === "1" : false;
	if (hidePrivate) q.set("hide", "1");
	const post = SHARE_FORMATS.post;
	const img = (download = false) =>
		`/calendar/share/image?format=post&${q.toString()}${download ? "&download=1" : ""}`;
	const months = [-1, 0, 1, 2].map((d) => shiftMonth(m.year, m.month, d));

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: `/calendar?month=${key}`, label: "Calendar" }}
				title={`Share ${monthTitle(m.year, m.month)}`}
				description="A month calendar graphic sized for Facebook (it fits Instagram too). Pick the calendars, then tap Download."
			/>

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
				<label className="flex cursor-pointer items-center gap-2 text-sm">
					<input
						type="checkbox"
						name="hide"
						value="1"
						defaultChecked={hidePrivate}
						className="size-5 accent-[var(--color-hc-teal)]"
					/>
					Leave out Private (leaders-only) events
				</label>
				<Button type="submit" className="w-fit">
					Update preview
				</Button>
			</form>

			{picked.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					Tick at least one calendar.
				</p>
			) : (
				<section className="flex max-w-xl flex-col gap-3">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<p className="font-semibold">{post.label}</p>
						<Button asChild>
							<a href={img(true)} download>
								<Download className="size-4" aria-hidden="true" /> Download
							</a>
						</Button>
					</div>
					{/* biome-ignore lint/performance/noImgElement: generated PNG, not a static asset. */}
					<img
						src={img()}
						alt={`${monthTitle(m.year, m.month)} calendar graphic`}
						width={post.width}
						height={post.height}
						className="h-auto w-full rounded-2xl border border-border bg-hc-deep"
					/>
					<p className="text-muted-foreground text-sm">
						Shows every approved event on the ticked calendars
						{hidePrivate ? ", except Private ones" : ""}. If a day is too full,
						it says &ldquo;+N more&rdquo;.
					</p>
				</section>
			)}
		</main>
	);
}
