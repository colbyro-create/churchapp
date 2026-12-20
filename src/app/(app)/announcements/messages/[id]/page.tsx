// Leader app — one message (docs/07 § 115): what it said, who it went to,
// how many it reached and opened (counts only, never who).
import { BellRing, CheckCircle2, Mail, MailOpen } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { cancelChurchMessageFormAction } from "@/modules/messages/actions";
import { StatusPill } from "@/modules/messages/components/status-pill";
import { getChurchMessageReport } from "@/modules/messages/queries";
import { percent } from "@/modules/messages/rules";

export const metadata: Metadata = { title: "Message" };
export const dynamic = "force-dynamic";

function Stat({
	icon,
	value,
	label,
}: {
	icon: React.ReactNode;
	value: string | number;
	label: string;
}) {
	return (
		<div className="flex flex-col gap-1 rounded-3xl border border-border bg-card p-4">
			<span className="text-hc-accent">{icon}</span>
			<span className="font-bold font-heading text-3xl tabular-nums">
				{value}
			</span>
			<span className="text-muted-foreground text-sm">{label}</span>
		</div>
	);
}

export default async function MessageReportPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ sent?: string }>;
}) {
	const [{ id }, { sent }] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	if (!can(user, "messages.send")) notFound();
	const [m, { timezone }] = await Promise.all([
		getChurchMessageReport(user, id),
		getChurchPlace(),
	]);
	if (!m) notFound();
	const when = `${formatInCampusTz(m.sendAt, timezone, "date")}, ${formatInCampusTz(m.sendAt, timezone, "time")}`;
	const went = m.status === "sent" || m.status === "sending";
	return (
		<main className="flex w-full flex-col gap-5">
			<BackLink href="/announcements/messages">Messages</BackLink>
			{sent ? (
				<p
					role="status"
					className="flex items-center gap-2 rounded-xl bg-hc-teal/15 p-3 text-sm"
				>
					<CheckCircle2 className="size-5" aria-hidden />
					{m.status === "scheduled"
						? `Scheduled for ${when}.`
						: `On its way to ${m.recipients} ${m.recipients === 1 ? "person" : "people"}.`}
				</p>
			) : null}
			<div className="flex flex-wrap items-center gap-3">
				<h1 className="font-bold font-heading text-2xl">{m.title}</h1>
				<StatusPill status={m.status} />
			</div>
			<p className="text-muted-foreground text-sm">
				To {m.audienceLabel} · {when} · by {m.sentBy}
				{m.children
					? ` · ${m.children} ${m.children === 1 ? "child" : "children"} left out`
					: ""}
			</p>
			<div className="grid grid-cols-2 gap-3 md:grid-cols-4">
				<Stat
					icon={<CheckCircle2 className="size-5" aria-hidden />}
					value={m.recipients}
					label={`people (${m.withApp} with the app)`}
				/>
				<Stat
					icon={<BellRing className="size-5" aria-hidden />}
					value={went ? m.pushed : "—"}
					label={m.byPush ? "got an app notification" : "app notification off"}
				/>
				<Stat
					icon={<Mail className="size-5" aria-hidden />}
					value={went ? m.emailed : "—"}
					label={m.byEmail ? "got an email" : "email off"}
				/>
				<Stat
					icon={<MailOpen className="size-5" aria-hidden />}
					value={went ? `${percent(m.opened, m.recipients)}%` : "—"}
					label={went ? `opened it (${m.opened})` : "opened it"}
				/>
			</div>
			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5">
				<h2 className="font-bold font-heading text-lg">Message</h2>
				<p className="whitespace-pre-wrap">{m.body}</p>
				{m.attach ? (
					<p className="text-sm">
						Button: <strong>{m.attach.button}</strong> → {m.attach.label}
					</p>
				) : null}
			</section>
			{m.status === "scheduled" ? (
				<form action={cancelChurchMessageFormAction}>
					<input type="hidden" name="messageId" value={m.id} />
					<Button type="submit" variant="outline">
						Cancel this message
					</Button>
				</form>
			) : null}
			<p className="text-muted-foreground text-xs">
				&ldquo;Opened&rdquo; counts people who tapped the notification, opened
				it in the app, or tapped the link in the email.
			</p>
		</main>
	);
}
