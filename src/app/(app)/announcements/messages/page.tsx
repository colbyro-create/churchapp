// Leader app — News → Messages (docs/07 § 115): messages sent and
// scheduled, with how many each reached and opened.
import { BellRing, Mail, Plus, Send } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { StatusPill } from "@/modules/messages/components/status-pill";
import { listChurchMessages } from "@/modules/messages/queries";
import { percent } from "@/modules/messages/rules";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

export default async function MessagesPage() {
	const user = await getCurrentUser();
	if (!can(user, "messages.send")) notFound();
	const [rows, { timezone }] = await Promise.all([
		listChurchMessages(user),
		getChurchPlace(),
	]);
	return (
		<main className="flex w-full flex-col gap-5">
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h1 className="font-bold font-heading text-2xl">Messages</h1>
					<p className="text-muted-foreground text-sm">
						Send an app notification or email to everyone, a list, a group, a
						serve team, or the people signed up for something.
					</p>
				</div>
				<Link
					href="/announcements/messages/new"
					className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 font-semibold text-primary-foreground"
				>
					<Plus className="size-5" aria-hidden="true" />
					Send a message
				</Link>
			</div>
			{rows.length === 0 ? (
				<div className="flex flex-col items-start gap-3 rounded-3xl border border-border bg-card p-6">
					<Send className="size-8 text-hc-accent" aria-hidden="true" />
					<p className="font-semibold">No messages yet.</p>
					<p className="text-muted-foreground text-sm">
						Remind the church about Christmas Eve, tell the youth parents the
						bus leaves at 7, or thank the worship team.
					</p>
					<Link href="/announcements/messages/new" className={pillLink}>
						<Plus aria-hidden="true" />
						Write the first one
					</Link>
				</div>
			) : (
				<ul className="flex flex-col gap-3">
					{rows.map((m) => (
						<li key={m.id}>
							<Link
								href={`/announcements/messages/${m.id}`}
								className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4 hover:bg-muted sm:flex-row sm:items-center"
							>
								<span className="flex min-w-0 flex-1 flex-col gap-1">
									<span className="flex flex-wrap items-center gap-2">
										<span className="font-bold font-heading text-lg leading-tight">
											{m.title}
										</span>
										<StatusPill status={m.status} />
									</span>
									<span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-sm">
										<span>To {m.audienceLabel}</span>
										<span>
											{formatInCampusTz(m.sendAt, timezone, "date")},{" "}
											{formatInCampusTz(m.sendAt, timezone, "time")}
										</span>
										<span className="inline-flex items-center gap-1">
											{m.byPush ? (
												<BellRing className="size-4" aria-label="App" />
											) : null}
											{m.byEmail ? (
												<Mail className="size-4" aria-label="Email" />
											) : null}
										</span>
									</span>
								</span>
								<span className="flex gap-5 text-sm tabular-nums">
									<span className="flex flex-col">
										<span className="font-bold text-xl">{m.recipients}</span>
										<span className="text-muted-foreground">people</span>
									</span>
									<span className="flex flex-col">
										<span className="font-bold text-xl">
											{m.status === "scheduled" || m.status === "canceled"
												? "—"
												: `${percent(m.opened, m.recipients)}%`}
										</span>
										<span className="text-muted-foreground">opened</span>
									</span>
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
