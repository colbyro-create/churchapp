// A registration's front page (docs/07 § 56), shaped like a phone app's
// event page: the picture across the top, the title, DATES AND TIMES,
// LOCATION, SELECTIONS, the description, then a bar along the bottom that
// says whether registration is open, with the Register button. Shared by
// the members app (/my/signups/[id]) and the public page (/signup/[id]).

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { describeTiming } from "@/modules/calendar/timing";
import type { SelectionOption } from "../queries";
import { formatCost, WINDOW_MESSAGES, type WindowState } from "../rules";

export type OverviewData = {
	event: {
		name: string;
		/** Null: a registration on its own with no date (docs/07 § 79). */
		startsAt: Date | null;
		endsAt: Date | null;
		allDay: boolean;
		location: string | null;
		description: string | null;
		color: string;
	};
	selections: SelectionOption[];
	instructions: string | null;
	window: WindowState;
	opensAt: Date | null;
	closesAt: Date | null;
	waitlistEnabled: boolean;
};

function Label({ children }: { children: React.ReactNode }) {
	return (
		<h2 className="font-bold font-heading text-muted-foreground text-xs uppercase tracking-widest">
			{children}
			<span
				aria-hidden
				className="mt-2 block h-0.5 w-10 rounded bg-hc-teal/40"
			/>
		</h2>
	);
}

function spotsText(s: SelectionOption, waitlist: boolean): string | null {
	if (s.spotsLeft === null) return null;
	if (s.spotsLeft === 0) return waitlist ? "Full · waitlist" : "Full";
	return s.spotsLeft <= 10 ? `${s.spotsLeft} left` : null;
}

export function RegistrationOverview(p: {
	d: OverviewData;
	timezone: string;
	imageUrl: string | null;
	/** Where Register goes (null hides the button). */
	registerHref: string | null;
	registerLabel?: string;
	/** Above the description: e.g. "You're registered". */
	children?: React.ReactNode;
	/** Sticky bar offset (the members app has a tab bar at the bottom). */
	barClassName?: string;
}) {
	const { d, timezone } = p;
	const e = d.event;
	const startsAt = e.startsAt;
	const allFull =
		d.selections.length > 0 && d.selections.every((s) => s.spotsLeft === 0);
	const status = !d.window.open
		? WINDOW_MESSAGES[d.window.reason] +
			(d.window.reason === "not_yet" && d.opensAt
				? ` Opens ${formatInCampusTz(d.opensAt, timezone, "datetime")}.`
				: "")
		: allFull
			? d.waitlistEnabled
				? "Full — join the waitlist"
				: "Registration is full"
			: d.closesAt
				? `Open until ${formatInCampusTz(d.closesAt, timezone, "datetime")}`
				: "Registration is open";
	const canRegister =
		Boolean(p.registerHref) && d.window.open && (!allFull || d.waitlistEnabled);
	const implicit = d.selections.length === 1 && d.selections[0].id === "";

	return (
		<article className="flex flex-col gap-6">
			{p.imageUrl ? (
				<div className="-mx-4 overflow-hidden sm:mx-0 sm:rounded-3xl">
					{/* biome-ignore lint/performance/noImgElement: short-lived signed storage link. */}
					<img
						src={p.imageUrl}
						alt=""
						className="aspect-video w-full object-cover"
					/>
				</div>
			) : null}

			<h1 className="font-extrabold font-heading text-2xl leading-tight sm:text-3xl">
				{e.name}
			</h1>

			{startsAt ? (
				<DatesAndTimes e={{ ...e, startsAt }} timezone={timezone} />
			) : null}

			{e.location ? (
				<section className="flex flex-col gap-3">
					<Label>Location</Label>
					<p className="text-sm">{e.location}</p>
				</section>
			) : null}

			{implicit && !d.selections[0].priceCents ? null : (
				<section className="flex flex-col gap-3">
					<Label>{implicit ? "Cost" : "Selections"}</Label>
					<ul className="flex flex-wrap gap-x-10 gap-y-3">
						{d.selections.map((s) => {
							const spots = spotsText(s, d.waitlistEnabled);
							return (
								<li key={s.id || "standard"} className="flex flex-col text-sm">
									<span className="font-medium">
										{implicit ? formatCost(s.priceCents) : s.name}
									</span>
									<span className="text-muted-foreground text-xs">
										{implicit ? "per person" : formatCost(s.priceCents)}
										{spots ? ` · ${spots}` : ""}
									</span>
									{s.description ? (
										<span className="mt-0.5 max-w-xs text-muted-foreground text-xs">
											{s.description}
										</span>
									) : null}
								</li>
							);
						})}
					</ul>
				</section>
			)}

			{p.children}

			{e.description || d.instructions ? (
				<section className="flex flex-col gap-3">
					<Label>About</Label>
					{e.description ? (
						<p className="whitespace-pre-wrap text-sm">{e.description}</p>
					) : null}
					{d.instructions ? (
						<p className="whitespace-pre-wrap rounded-2xl bg-muted/60 p-3 text-sm">
							{d.instructions}
						</p>
					) : null}
				</section>
			) : null}

			<div
				className={`sticky z-10 flex items-center justify-between gap-3 rounded-2xl border border-border bg-background/95 px-4 py-3 shadow-lg backdrop-blur ${p.barClassName ?? "bottom-4"}`}
			>
				<p className="min-w-0 text-sm">{status}</p>
				{canRegister && p.registerHref ? (
					<Link
						href={p.registerHref}
						className="shrink-0 rounded-full bg-hc-teal-dark px-6 py-2.5 font-bold font-heading text-white shadow-sm transition hover:brightness-110"
					>
						{p.registerLabel ?? (allFull ? "Join waitlist" : "Register")}
					</Link>
				) : null}
			</div>
		</article>
	);
}

function DatesAndTimes({
	e,
	timezone,
}: {
	e: { startsAt: Date; endsAt: Date | null; allDay: boolean };
	timezone: string;
}) {
	const sameDay =
		!e.endsAt ||
		formatInCampusTz(e.startsAt, timezone, "date") ===
			formatInCampusTz(e.endsAt, timezone, "date");
	const startDay = formatInCampusTz(e.startsAt, timezone, "date");
	return (
		<section className="flex flex-col gap-3">
			<Label>Dates and times</Label>
			<p className="flex flex-wrap items-center gap-2 text-sm">
				{sameDay ? (
					<span>
						{formatInCampusTz(e.startsAt, timezone, "long").replace(
							/ at .*/,
							"",
						)}
					</span>
				) : (
					<>
						<span>{startDay}</span>
						<ArrowRight
							className="size-4 text-muted-foreground"
							aria-label="to"
						/>
						<span>{formatInCampusTz(e.endsAt as Date, timezone, "date")}</span>
					</>
				)}
			</p>
			<p className="text-muted-foreground text-sm">
				{describeTiming(e, timezone)}
			</p>
		</section>
	);
}
