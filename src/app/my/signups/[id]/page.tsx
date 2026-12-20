// A registration in the members app (docs/07 § 56): the event page with
// the picture, dates, selections and a Register bar; who from your family
// is already registered (with Cancel) sits above the description.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { PreviewBanner } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { InviteButton } from "@/modules/invites/components/invite-button";
import { memberInvite } from "@/modules/invites/links";
import { INVITE_KICKER } from "@/modules/invites/rules";
import { cancelRegistrantFormAction } from "@/modules/registrations/actions";
import { RegistrationOverview } from "@/modules/registrations/components/registration-overview";
import { TicketCard } from "@/modules/registrations/components/ticket-card";
import { getSignupPage } from "@/modules/registrations/queries";
import { formatCost } from "@/modules/registrations/rules";
import { ticketQr } from "@/modules/registrations/tickets";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Register" };

export default async function MySignupPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const s = await getSignupPage(user, id);
	if (!s) notFound();
	const [{ timezone }, imageUrl, invite, qrs] = await Promise.all([
		getChurchPlace(),
		signedImageUrl(s.event.imageKey),
		s.visibility === "private" ? null : memberInvite("signup", s.id),
		Promise.all(s.tickets.map((t) => ticketQr(t.code))),
	]);
	const inIds = new Set(s.mine.map((m) => m.personId));
	const left = s.family.filter((m) => !inIds.has(m.id)).length;
	const self = `/my/signups/${s.id}`;

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<BackLink href="/my/events">Events</BackLink>
				{invite ? (
					<InviteButton
						{...invite}
						title={s.event.name}
						kicker={INVITE_KICKER.signup}
					/>
				) : null}
			</div>
			{can(user, "registration.view") ? (
				<PreviewBanner value={s.visibility} what="this sign-up" />
			) : null}
			<RegistrationOverview
				d={s}
				timezone={timezone}
				imageUrl={imageUrl}
				registerHref={left > 0 ? `${self}/register` : null}
				registerLabel={s.mine.length ? "Register someone else" : undefined}
				barClassName="bottom-[calc(6.5rem+env(safe-area-inset-bottom))]"
			>
				{s.mine.length ? (
					<section className="hc-card flex flex-col gap-3 p-4">
						<h2 className="font-bold font-heading">You're registered</h2>
						<ul className="flex flex-col gap-2">
							{s.mine.map((m) => (
								<li
									key={m.registrantId}
									className="flex flex-wrap items-center justify-between gap-2 text-sm"
								>
									<span className="flex flex-wrap items-center gap-2">
										<span className="font-medium">{m.name}</span>
										{m.selection ? (
											<span className="text-muted-foreground">
												{m.selection}
											</span>
										) : null}
										{m.awaiting ? (
											<span className="rounded-full bg-hc-sun/40 px-2.5 py-0.5 font-semibold text-xs">
												Waiting for approval
											</span>
										) : m.status === "confirmed" ? (
											<span className="rounded-full bg-hc-teal/15 px-2.5 py-0.5 font-semibold text-hc-accent text-xs">
												Confirmed
											</span>
										) : (
											<span className="rounded-full bg-hc-sun/40 px-2.5 py-0.5 font-semibold text-xs">
												Waitlist{m.position ? ` · #${m.position} in line` : ""}
											</span>
										)}
										{(s.assignments[m.personId] ?? []).map((a) => (
											<span
												key={a}
												className="rounded-full bg-muted px-2.5 py-0.5 text-xs"
											>
												{a}
											</span>
										))}
									</span>
									<form action={cancelRegistrantFormAction}>
										<input type="hidden" name="id" value={m.registrantId} />
										<input type="hidden" name="back" value={self} />
										<Button
											type="submit"
											variant="outline"
											size="sm"
											className="text-destructive"
										>
											Cancel
										</Button>
									</form>
								</li>
							))}
						</ul>
						{s.tickets.length ? (
							<div className="flex flex-col gap-3 border-border border-t pt-3">
								<h3 className="font-bold font-heading">
									{s.tickets.length === 1 ? "Your ticket" : "Your tickets"}
								</h3>
								<div className="grid gap-3 sm:grid-cols-2">
									{s.tickets.map((t, i) => {
										const qr = qrs[i];
										return qr ? (
											<TicketCard
												key={t.submissionId}
												qr={qr}
												code={t.code}
												number={t.number}
												names={t.names}
												awaiting={t.awaiting}
											/>
										) : null;
									})}
								</div>
							</div>
						) : null}
						{s.balances
							.filter((b) => b.ledger.totalCents || b.ledger.paidCents)
							.map((b) => (
								<dl
									key={b.number}
									className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-border border-t pt-3 text-sm"
								>
									<dt className="text-muted-foreground">
										Registration #{b.number} total
									</dt>
									<dd className="text-right tabular-nums">
										{formatCost(b.ledger.totalCents)}
									</dd>
									{b.ledger.paidCents ? (
										<>
											<dt className="text-muted-foreground">Paid</dt>
											<dd className="text-right tabular-nums">
												{formatCost(b.ledger.paidCents)}
											</dd>
										</>
									) : null}
									<dt className="font-semibold">
										{b.ledger.balanceCents < 0 ? "Refund due" : "Balance"}
									</dt>
									<dd className="text-right font-semibold tabular-nums">
										{b.ledger.balanceCents === 0
											? "Paid in full"
											: formatCost(Math.abs(b.ledger.balanceCents))}
									</dd>
								</dl>
							))}
						{s.balances.some((b) => b.ledger.balanceCents > 0) ? (
							<p className="whitespace-pre-wrap text-muted-foreground text-sm">
								{s.money.paymentInstructions ||
									"Pay at the event or the church office."}
							</p>
						) : null}
					</section>
				) : null}
				{s.family.length === 0 ? (
					<p className="rounded-2xl bg-muted p-4 text-muted-foreground text-sm">
						Your account isn't linked to a person record yet, so you can't
						register here. Ask the church office to link it.
					</p>
				) : null}
			</RegistrationOverview>
		</div>
	);
}
