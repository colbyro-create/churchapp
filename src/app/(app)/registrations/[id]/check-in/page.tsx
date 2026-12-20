// Check-in tab (docs/07 § 58): on event day, tap people in as they arrive.
// Confirmed people only. Needs registration.edit.

import { CheckCircle2, Search, Ticket } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { checkInFormAction } from "@/modules/registrations/extras-actions";
import { getCheckIn } from "@/modules/registrations/extras-queries";
import { findTicketFormAction } from "@/modules/registrations/ticket-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Check-in · Registration" };

export default async function CheckInPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ q?: string; show?: string; ticket?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.edit")) notFound();
	const { id } = await params;
	const { q = "", show = "", ticket = "" } = await searchParams;
	const [c, { timezone }] = await Promise.all([
		getCheckIn(user, id, { q }),
		getChurchPlace(),
	]);
	const rows =
		show === "waiting"
			? c.rows.filter((r) => !r.checkedInAt)
			: show === "in"
				? c.rows.filter((r) => r.checkedInAt)
				: c.rows;
	const pct = c.total ? Math.round((c.checkedIn / c.total) * 100) : 0;
	const tab = (key: string, label: string, n: number) => (
		<a
			href={`?${new URLSearchParams({ ...(q ? { q } : {}), ...(key ? { show: key } : {}) })}`}
			className={`rounded-full px-3 py-1.5 text-sm ${show === key ? "bg-hc-teal/15 font-semibold text-hc-accent" : "hover:bg-accent"}`}
		>
			{label} <span className="tabular-nums">{n}</span>
		</a>
	);
	return (
		<div className="flex flex-col gap-4">
			<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
				<div className="flex items-baseline justify-between gap-3">
					<h2 className="font-bold font-heading text-xl">Check-in</h2>
					<p className="text-sm tabular-nums">
						<span className="font-bold text-2xl">{c.checkedIn}</span> of{" "}
						{c.total} here
					</p>
				</div>
				<div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
					<div className="h-full bg-hc-teal" style={{ width: `${pct}%` }} />
				</div>
			</section>
			<form
				action={findTicketFormAction}
				className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4"
			>
				<input type="hidden" name="registrationId" value={id} />
				<label htmlFor="ticket-code" className="font-semibold">
					<Ticket className="mr-1.5 inline size-5 text-hc-accent" aria-hidden />
					Scan or type a ticket
				</label>
				<p className="text-muted-foreground text-sm">
					Point the iPad camera at someone's ticket QR and tap the link — or
					type the 8-letter code here.
				</p>
				{ticket === "bad" ? (
					<p role="alert" className="text-destructive text-sm">
						That doesn't look like a ticket code (8 letters and numbers).
					</p>
				) : null}
				<div className="flex gap-2">
					<input
						id="ticket-code"
						name="code"
						placeholder="ABCD-2345"
						autoComplete="off"
						autoCapitalize="characters"
						className="h-11 min-w-0 flex-1 rounded-full border border-input bg-background px-4 text-base uppercase tracking-widest"
					/>
					<Button type="submit" className="h-11 rounded-full px-5">
						Find
					</Button>
				</div>
			</form>
			<search className="block">
				<form className="flex gap-2">
					{show ? <input type="hidden" name="show" value={show} /> : null}
					<label className="relative min-w-0 flex-1">
						<span className="sr-only">Search</span>
						<Search
							className="-translate-y-1/2 absolute top-1/2 left-3 size-4 text-muted-foreground"
							aria-hidden
						/>
						<input
							name="q"
							defaultValue={q}
							placeholder="Search by name or #"
							autoComplete="off"
							className="h-11 w-full rounded-full border border-input bg-background pr-3 pl-9 text-base"
						/>
					</label>
					<Button type="submit" variant="outline" className="h-11 rounded-full">
						Search
					</Button>
				</form>
			</search>
			<div className="flex flex-wrap gap-1">
				{tab("", "Everyone", c.rows.length)}
				{tab(
					"waiting",
					"Not here yet",
					c.rows.filter((r) => !r.checkedInAt).length,
				)}
				{tab("in", "Checked in", c.rows.filter((r) => r.checkedInAt).length)}
			</div>
			<ul className="flex flex-col divide-y divide-border rounded-3xl border border-border bg-card">
				{rows.map((r) => (
					<li
						key={r.id}
						className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
					>
						<div className="min-w-0">
							<p className="font-medium">
								{r.first} {r.last}
								{r.submissionNumber ? (
									<span className="ml-2 text-muted-foreground text-xs">
										#{r.submissionNumber}
									</span>
								) : null}
							</p>
							<p className="text-muted-foreground text-xs">
								{[r.selection, ...r.places].join(" · ")}
							</p>
						</div>
						<form action={checkInFormAction}>
							<input type="hidden" name="id" value={r.id} />
							<input type="hidden" name="registrationId" value={id} />
							<input
								type="hidden"
								name="checkedIn"
								value={r.checkedInAt ? "false" : "true"}
							/>
							{r.checkedInAt ? (
								<button
									type="submit"
									className="flex h-11 items-center gap-2 rounded-full bg-hc-teal/15 px-4 font-semibold text-hc-accent text-sm"
									aria-label={`Undo check-in for ${r.first} ${r.last}`}
								>
									<CheckCircle2 className="size-5" aria-hidden />
									{formatInCampusTz(r.checkedInAt, timezone, "time")}
								</button>
							) : (
								<Button type="submit" className="h-11 rounded-full px-6">
									Check in
								</Button>
							)}
						</form>
					</li>
				))}
				{!rows.length ? (
					<li className="px-4 py-8 text-center text-muted-foreground text-sm">
						{q ? "No one matches that search." : "No one here."}
					</li>
				) : null}
			</ul>
		</div>
	);
}
