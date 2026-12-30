// Heart City Prayer message board (docs/07 § 160): share a request at the
// top, newest requests below, each with a big 🙏 Praying button. No group
// pieces (roster, events, resources, polls, photos).

import { Bell, BellOff, Flag, Lock, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { NotificationsToggle } from "@/modules/notifications/components/notifications-toggle";
import {
	removeMessageFormAction,
	reportMessageFormAction,
	resolveReportsFormAction,
} from "../chat-actions";
import type { ChatMessageRow, GroupChat } from "../chat-queries";
import {
	prayFormAction,
	setPrayerAlertsFormAction,
} from "../prayer-board-actions";
import { ChatAutoRefresh, ChatComposer } from "./chat-client";

const PRAYING = "🙏";

function when(d: Date, timezone: string, now: Date) {
	const key = (x: Date) =>
		x.toLocaleDateString("en-CA", { timeZone: timezone });
	const time = formatInCampusTz(d, timezone, "time");
	if (key(d) === key(now)) return `Today, ${time}`;
	return `${formatInCampusTz(d, timezone, "date")}, ${time}`;
}

function initials(name: string) {
	return name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]?.toUpperCase())
		.join("");
}

export function PrayerBoardView({
	chat,
	alerts,
	timezone,
	now,
	pushKey,
}: {
	chat: GroupChat;
	alerts: boolean;
	timezone: string;
	now: Date;
	pushKey: string | null;
}) {
	return (
		<div className="flex flex-col gap-4">
			<ChatAutoRefresh />
			<section className="hc-card flex flex-col gap-3 p-4">
				<h2 className="font-bold font-heading text-lg">
					Share a prayer request
				</h2>
				<ChatComposer
					groupId={chat.groupId}
					scrollOnSend={false}
					polls={false}
					placeholder="How can we pray for you?"
					sendLabel="Share"
				/>
				<p className="flex items-start gap-2 text-muted-foreground text-xs">
					<Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
					<span>
						Adults at Heart City can see what you share here. For something
						private, send a{" "}
						<Link
							href="/my/prayer#private"
							className="text-hc-accent underline"
						>
							private request
						</Link>{" "}
						— only our pastors and prayer team see those.
					</span>
				</p>
			</section>

			<AlertsBar alerts={alerts} pushKey={pushKey} />

			{chat.messages.length === 0 ? (
				<p className="hc-card p-6 text-center text-muted-foreground">
					No requests yet. Be the first to share one.
				</p>
			) : (
				<ol className="flex flex-col gap-3" aria-label="Prayer requests">
					{chat.messages.map((m) => (
						<Request
							key={m.id}
							m={m}
							timezone={timezone}
							now={now}
							staff={chat.access.staff}
							canPray={chat.access.react}
						/>
					))}
				</ol>
			)}
		</div>
	);
}

function AlertsBar({
	alerts,
	pushKey,
}: {
	alerts: boolean;
	pushKey: string | null;
}) {
	return (
		<section className="hc-card flex flex-wrap items-center gap-3 p-4">
			<span
				className={`flex size-10 shrink-0 items-center justify-center rounded-full ${alerts ? "bg-hc-teal/15 text-hc-accent" : "bg-muted text-muted-foreground"}`}
			>
				{alerts ? (
					<Bell className="size-5" aria-hidden />
				) : (
					<BellOff className="size-5" aria-hidden />
				)}
			</span>
			<p className="min-w-40 flex-1 text-sm">
				{alerts
					? "You'll get an alert when someone shares a request."
					: "Turn on alerts to hear when someone shares a request."}
			</p>
			<form action={setPrayerAlertsFormAction}>
				<input type="hidden" name="on" value={alerts ? "false" : "true"} />
				<Button type="submit" variant={alerts ? "outline" : "default"}>
					{alerts ? "Turn off alerts" : "Turn on alerts"}
				</Button>
			</form>
			{alerts && pushKey ? (
				<div className="basis-full">
					<NotificationsToggle publicKey={pushKey} compact />
				</div>
			) : null}
		</section>
	);
}

function Request({
	m,
	timezone,
	now,
	staff,
	canPray,
}: {
	m: ChatMessageRow;
	timezone: string;
	now: Date;
	staff: boolean;
	canPray: boolean;
}) {
	const praying = m.reactions.find((r) => r.emoji === PRAYING);
	const count = praying?.count ?? 0;
	const mine = !!praying?.mine;
	const name = m.mine ? "You" : m.authorName;
	return (
		<li className="hc-card flex flex-col gap-3 p-4">
			<div className="flex items-center gap-3">
				<span
					aria-hidden
					className="flex size-11 shrink-0 items-center justify-center rounded-full bg-hc-teal font-bold text-sm text-white"
				>
					{initials(m.authorName) || "?"}
				</span>
				<div className="min-w-0 flex-1">
					<p className="truncate font-bold">{name}</p>
					<p className="text-muted-foreground text-xs">
						{when(m.createdAt, timezone, now)}
					</p>
				</div>
				<More m={m} staff={staff} />
			</div>
			<p
				className={`whitespace-pre-wrap break-words text-base ${m.removed ? "text-muted-foreground italic" : ""}`}
			>
				{m.removed ? "Removed" : m.body}
			</p>
			{m.removedText ? (
				<p className="text-muted-foreground text-xs">
					Staff only — it said: “{m.removedText}”
				</p>
			) : null}
			{m.openReports > 0 ? (
				<p className="flex items-center gap-1 font-semibold text-destructive text-xs">
					<Flag className="size-3" aria-hidden /> Reported
					{m.openReports > 1 ? ` ×${m.openReports}` : ""}
				</p>
			) : null}
			{m.removed ? null : (
				<div className="flex flex-wrap items-center gap-3">
					{canPray && !m.mine ? (
						<form action={prayFormAction}>
							<input type="hidden" name="messageId" value={m.id} />
							<button
								type="submit"
								aria-pressed={mine}
								className={`inline-flex h-12 items-center gap-2 rounded-full px-5 font-bold font-heading text-base transition active:scale-[0.98] ${
									mine
										? "bg-hc-teal-dark text-white"
										: "border-2 border-hc-teal-dark/40 text-hc-accent hover:bg-hc-teal/10"
								}`}
							>
								<span className="text-xl" aria-hidden>
									{PRAYING}
								</span>
								{mine ? "Praying" : "I'm praying"}
							</button>
						</form>
					) : null}
					<span className="text-muted-foreground text-sm">
						{count === 0
							? m.mine
								? "When people pray, you'll see it here."
								: ""
							: m.mine
								? `${count} ${count === 1 ? "person is" : "people are"} praying for you`
								: mine
									? count === 1
										? "You're praying"
										: `You and ${count - 1} ${count === 2 ? "other" : "others"} are praying`
									: `${count} praying`}
					</span>
				</div>
			)}
		</li>
	);
}

function More({ m, staff }: { m: ChatMessageRow; staff: boolean }) {
	const canReport = !m.mine && !m.removed && !m.reportedByMe;
	const canResolve = staff && m.openReports > 0;
	if (!m.canRemove && !canReport && !canResolve && !m.reportedByMe) return null;
	return (
		<details className="relative">
			<summary
				className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
				aria-label="More"
			>
				<MoreHorizontal className="size-5" aria-hidden />
			</summary>
			<div className="absolute right-0 z-10 mt-1 flex w-64 flex-col gap-2 rounded-2xl border border-border bg-popover p-3 text-sm shadow-lg">
				{m.canRemove ? (
					<form action={removeMessageFormAction}>
						<input type="hidden" name="messageId" value={m.id} />
						<Button type="submit" variant="outline" className="w-full">
							Remove
						</Button>
					</form>
				) : null}
				{canReport ? (
					<form
						action={reportMessageFormAction}
						className="flex flex-col gap-2"
					>
						<input type="hidden" name="messageId" value={m.id} />
						<label className="flex flex-col gap-1">
							<span>Report to church staff (optional reason)</span>
							<input
								name="reason"
								maxLength={500}
								className="h-11 rounded-xl border border-input bg-transparent px-2"
							/>
						</label>
						<Button type="submit" variant="outline">
							<Flag className="size-4" aria-hidden /> Report
						</Button>
					</form>
				) : null}
				{m.reportedByMe ? (
					<span className="text-muted-foreground">
						You reported this. Thank you.
					</span>
				) : null}
				{canResolve ? (
					<form action={resolveReportsFormAction}>
						<input type="hidden" name="messageId" value={m.id} />
						<Button type="submit" className="w-full">
							Mark report handled
						</Button>
					</form>
				) : null}
			</div>
		</details>
	);
}
