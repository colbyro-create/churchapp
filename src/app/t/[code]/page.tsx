// A scanned QR ticket (docs/07 § 114). Leaders with registration.edit get
// "Check in" for everyone on it; the family sees their ticket. Anyone else
// gets "not found".

import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HcMark } from "@/components/brand/hc-mark";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { TicketCard } from "@/modules/registrations/components/ticket-card";
import { showTicket } from "@/modules/registrations/options-rules";
import { checkInTicketFormAction } from "@/modules/registrations/ticket-actions";
import { getTicket, ticketQr } from "@/modules/registrations/tickets";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ticket" };

export default async function TicketPage({
	params,
	searchParams,
}: {
	params: Promise<{ code: string }>;
	searchParams: Promise<{ back?: string }>;
}) {
	const user = await getCurrentUser();
	const { code } = await params;
	const { back } = await searchParams;
	const t = await getTicket(user, code);
	if (!t) notFound();
	const confirmed = t.people.filter((p) => p.status === "confirmed");
	const waiting = confirmed.filter((p) => !p.checkedInAt);
	const backHref = t.canCheckIn
		? `/registrations/${back && /^[\w-]+$/.test(back) ? back : t.registrationId}/check-in`
		: `/my/signups/${t.registrationId}`;

	if (!t.canCheckIn) {
		const qr = await ticketQr(t.code);
		return (
			<main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 p-5">
				<Link href={backHref} className="font-semibold text-hc-accent">
					‹ {t.registrationName}
				</Link>
				<TicketCard
					qr={qr}
					code={t.code}
					number={t.number}
					names={confirmed.map((p) => p.name)}
					awaiting={t.awaiting}
				/>
			</main>
		);
	}

	const { timezone } = await getChurchPlace();
	return (
		<main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 p-5">
			<div className="flex items-center justify-between gap-3">
				<Link
					href={backHref}
					className="inline-flex h-11 items-center rounded-full border border-border px-4 font-semibold text-sm"
				>
					‹ Check-in
				</Link>
				<HcMark className="h-8 w-auto text-hc-accent" title="" />
			</div>
			<section className="flex flex-col gap-1 rounded-3xl border border-border bg-card p-5">
				<p className="text-muted-foreground text-sm">
					Ticket {showTicket(t.code)} · Registration #{t.number}
				</p>
				<h1 className="font-bold font-heading text-2xl">
					{t.registrationName}
				</h1>
			</section>
			{t.awaiting ? (
				<p role="alert" className="rounded-2xl bg-amber-100 p-4 text-amber-950">
					This registration is still waiting for approval — approve it on the
					Registrations tab before checking in.
				</p>
			) : t.declined ? (
				<p
					role="alert"
					className="rounded-2xl bg-destructive/10 p-4 text-destructive"
				>
					This registration was declined.
				</p>
			) : null}
			<ul className="flex flex-col divide-y divide-border rounded-3xl border border-border bg-card">
				{t.people.map((p) => (
					<li
						key={p.registrantId}
						className="flex items-center justify-between gap-3 px-4 py-3"
					>
						<div className="min-w-0">
							<p className="font-medium">{p.name}</p>
							<p className="text-muted-foreground text-xs">
								{[p.selection, p.status === "waitlisted" ? "Waitlist" : null]
									.filter(Boolean)
									.join(" · ")}
							</p>
						</div>
						{p.checkedInAt ? (
							<span className="flex h-11 items-center gap-2 rounded-full bg-hc-teal/15 px-4 font-semibold text-hc-accent text-sm">
								<CheckCircle2 className="size-5" aria-hidden />
								{formatInCampusTz(p.checkedInAt, timezone, "time")}
							</span>
						) : p.status === "confirmed" && !t.awaiting && !t.declined ? (
							<form action={checkInTicketFormAction}>
								<input type="hidden" name="code" value={t.code} />
								<input
									type="hidden"
									name="registrantId"
									value={p.registrantId}
								/>
								<Button
									type="submit"
									variant="outline"
									className="h-11 rounded-full px-5"
								>
									Check in
								</Button>
							</form>
						) : null}
					</li>
				))}
			</ul>
			{waiting.length > 1 && !t.awaiting && !t.declined ? (
				<form action={checkInTicketFormAction}>
					<input type="hidden" name="code" value={t.code} />
					<Button type="submit" className="h-14 w-full rounded-full text-lg">
						Check in all {waiting.length}
					</Button>
				</form>
			) : null}
			{!waiting.length && confirmed.length && !t.awaiting ? (
				<p className="text-center font-semibold text-hc-accent">
					Everyone on this ticket is checked in.
				</p>
			) : null}
		</main>
	);
}
