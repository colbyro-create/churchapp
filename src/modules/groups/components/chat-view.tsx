// Group chat page body (docs/07 § 42), shared by both apps.

import {
	ChartBar,
	Flag,
	Megaphone,
	ShieldCheck,
	SmilePlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { isStorageConfigured } from "@/lib/storage/s3";
import { setChatMutedFormAction } from "@/modules/notifications/actions";
import { NotificationsToggle } from "@/modules/notifications/components/notifications-toggle";
import {
	removeMessageFormAction,
	reportMessageFormAction,
	resolveReportsFormAction,
} from "../chat-actions";
import {
	closePollFormAction,
	toggleReactionFormAction,
	votePollFormAction,
} from "../chat-extras-actions";
import type { ChatMessageRow, ChatPoll, GroupChat } from "../chat-queries";
import { REACTIONS } from "../chat-rules";
import { ChatAutoRefresh, ChatComposer } from "./chat-client";

function when(d: Date, timezone: string, now: Date) {
	const key = (x: Date) =>
		x.toLocaleDateString("en-CA", { timeZone: timezone });
	const time = formatInCampusTz(d, timezone, "time");
	return key(d) === key(now)
		? time
		: `${formatInCampusTz(d, timezone, "date")}, ${time}`;
}

export function ChatView({
	chat,
	timezone,
	now,
	warm = false,
	pushKey,
}: {
	chat: GroupChat;
	timezone: string;
	now: Date;
	warm?: boolean;
	/** VAPID public key, or null when notifications aren't set up. */
	pushKey: string | null;
}) {
	const { access } = chat;
	const card = warm
		? "hc-card flex flex-col gap-3 p-4"
		: "flex flex-col gap-3 rounded-3xl border border-border bg-card p-4";
	const theirs = warm ? "bg-card" : "bg-foreground/5";
	return (
		<div className="flex flex-col gap-4">
			<ChatAutoRefresh />
			<p className="flex items-start gap-2 text-muted-foreground text-xs">
				<ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
				<span>
					Everyone in this group can read this chat, and so can church staff.
					There are no private messages.
					{access.oversight
						? " You're reading as church staff — this visit is logged."
						: ""}
				</span>
			</p>
			{access.youth ? (
				<p className="flex items-start gap-2 rounded-2xl bg-hc-sun/20 p-3 text-sm">
					<Megaphone className="mt-0.5 size-4 shrink-0" aria-hidden />
					<span>
						This group includes students, so only its leaders post here.
					</span>
				</p>
			) : null}
			<section className={card} aria-label="Messages">
				{chat.messages.length === 0 ? (
					<p className="text-muted-foreground text-sm">
						No messages yet.
						{access.post ? " Say hello to the group!" : ""}
					</p>
				) : (
					<ol className="flex flex-col gap-3">
						{chat.messages.map((m) => (
							<li
								key={m.id}
								className={`flex flex-col gap-1 ${m.mine ? "items-end" : "items-start"}`}
							>
								<span className="text-muted-foreground text-xs">
									{m.mine ? "You" : m.authorName} ·{" "}
									{when(m.createdAt, timezone, now)}
								</span>
								<div
									className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
										m.removed
											? "border border-border border-dashed italic opacity-70"
											: m.poll
												? `w-full max-w-md border border-border ${theirs}`
												: m.mine
													? "bg-hc-teal-dark text-white"
													: theirs
									}`}
								>
									{m.imageUrl ? (
										<a
											href={m.imageUrl}
											target="_blank"
											rel="noreferrer"
											className="-mx-1 mb-1 block"
										>
											{/* biome-ignore lint/performance/noImgElement: signed storage link */}
											<img
												src={m.imageUrl}
												alt={
													m.body
														? `Shared: ${m.body}`
														: `Shared by ${m.authorName}`
												}
												className="max-h-80 w-full rounded-xl object-cover"
											/>
										</a>
									) : null}
									{m.removed ? "Message removed" : m.poll ? null : m.body}
									{m.poll ? (
										<PollCard
											question={m.body ?? ""}
											poll={m.poll}
											canVote={access.react}
										/>
									) : null}
									{m.removedText ? (
										<span className="mt-1 block text-xs not-italic">
											Staff only — it said: “{m.removedText}”
										</span>
									) : null}
								</div>
								{!m.removed && (m.reactions.length || access.react) ? (
									<Reactions
										messageId={m.id}
										reactions={m.reactions}
										canReact={access.react}
									/>
								) : null}
								{m.openReports > 0 ? (
									<span className="flex items-center gap-1 font-semibold text-destructive text-xs">
										<Flag className="size-3" aria-hidden /> Reported
										{m.openReports > 1 ? ` ×${m.openReports}` : ""}
									</span>
								) : null}
								{m.canRemove ||
								(!m.mine && !m.removed && !m.reportedByMe) ||
								(access.staff && m.openReports > 0) ? (
									<details className="text-xs">
										<summary className="cursor-pointer text-muted-foreground">
											More
										</summary>
										<div className="flex flex-col gap-2 pt-2">
											{m.canRemove ? (
												<form action={removeMessageFormAction}>
													<input type="hidden" name="messageId" value={m.id} />
													<Button type="submit" size="sm" variant="outline">
														Remove message
													</Button>
												</form>
											) : null}
											{!m.mine && !m.removed && !m.reportedByMe ? (
												<form
													action={reportMessageFormAction}
													className="flex flex-col gap-2"
												>
													<input type="hidden" name="messageId" value={m.id} />
													<label className="flex flex-col gap-1">
														<span>
															Report to church staff (optional reason)
														</span>
														<input
															name="reason"
															maxLength={500}
															className="h-11 rounded-xl border border-input bg-transparent px-2"
														/>
													</label>
													<div>
														<Button type="submit" size="sm" variant="outline">
															<Flag className="size-3" aria-hidden /> Report
														</Button>
													</div>
												</form>
											) : null}
											{m.reportedByMe ? (
												<span className="text-muted-foreground">
													You reported this. Thank you.
												</span>
											) : null}
											{access.staff && m.openReports > 0 ? (
												<form action={resolveReportsFormAction}>
													<input type="hidden" name="messageId" value={m.id} />
													<Button type="submit" size="sm">
														Mark report handled
													</Button>
												</form>
											) : null}
										</div>
									</details>
								) : null}
							</li>
						))}
					</ol>
				)}
			</section>
			{access.oversight ? null : (
				<section className={card} aria-label="Notifications">
					<NotificationsToggle publicKey={pushKey} />
					{pushKey ? (
						<form
							action={setChatMutedFormAction}
							className="flex items-center gap-3 text-sm"
						>
							<input type="hidden" name="groupId" value={chat.groupId} />
							<input
								type="hidden"
								name="muted"
								value={chat.muted ? "false" : "true"}
							/>
							<span className="text-muted-foreground">
								{chat.muted
									? "This chat is muted — no notifications from it."
									: "You'll get a notification for new messages here."}
							</span>
							<Button type="submit" size="sm" variant="outline">
								{chat.muted ? "Unmute" : "Mute this chat"}
							</Button>
						</form>
					) : null}
				</section>
			)}
			{access.post ? (
				<section className={card}>
					<ChatComposer groupId={chat.groupId} photos={isStorageConfigured()} />
				</section>
			) : access.oversight ? null : (
				<p className="text-muted-foreground text-sm">
					{access.youth
						? "Only the group's leaders post here."
						: "You can read along. People in the group can post."}
				</p>
			)}
		</div>
	);
}

/** Reaction chips (tap to add or take back yours) and the four to pick from. */
function Reactions({
	messageId,
	reactions,
	canReact,
}: {
	messageId: string;
	reactions: ChatMessageRow["reactions"];
	canReact: boolean;
}) {
	const chip =
		"inline-flex min-h-9 items-center gap-1 rounded-full border px-2.5 text-sm";
	return (
		<div className="flex flex-wrap items-center gap-1.5">
			{reactions.map((r) =>
				canReact ? (
					<form key={r.emoji} action={toggleReactionFormAction}>
						<input type="hidden" name="messageId" value={messageId} />
						<input type="hidden" name="emoji" value={r.emoji} />
						<button
							type="submit"
							aria-pressed={r.mine}
							aria-label={`${r.emoji} ${r.count}${r.mine ? ", yours — tap to take back" : ""}`}
							className={`${chip} ${r.mine ? "border-hc-teal bg-hc-teal/15 font-semibold" : "border-border"}`}
						>
							{r.emoji} {r.count}
						</button>
					</form>
				) : (
					<span key={r.emoji} className={`${chip} border-border`}>
						{r.emoji} {r.count}
					</span>
				),
			)}
			{canReact ? (
				<details className="relative">
					<summary
						className={`${chip} cursor-pointer list-none border-border border-dashed text-muted-foreground`}
						aria-label="Add a reaction"
					>
						<SmilePlus className="size-4" aria-hidden />
					</summary>
					<div className="absolute z-10 mt-1 flex gap-1 rounded-full border border-border bg-popover p-1 shadow-md">
						{REACTIONS.filter(
							(e) => !reactions.some((r) => r.emoji === e && r.mine),
						).map((e) => (
							<form key={e} action={toggleReactionFormAction}>
								<input type="hidden" name="messageId" value={messageId} />
								<input type="hidden" name="emoji" value={e} />
								<button
									type="submit"
									aria-label={`React ${e}`}
									className="flex size-11 items-center justify-center rounded-full text-xl hover:bg-muted"
								>
									{e}
								</button>
							</form>
						))}
					</div>
				</details>
			) : null}
		</div>
	);
}

/** A quick poll: pick and vote, then see the bars (or right away if closed). */
function PollCard({
	question,
	poll,
	canVote,
}: {
	question: string;
	poll: ChatPoll;
	canVote: boolean;
}) {
	const showResults = poll.voted || poll.closed || !canVote;
	return (
		<div className="flex flex-col gap-3 not-italic">
			<p className="flex items-start gap-2 font-semibold">
				<ChartBar className="mt-0.5 size-4 shrink-0" aria-hidden />
				<span>{question}</span>
			</p>
			{showResults ? (
				<ul className="flex flex-col gap-2">
					{poll.options.map((o) => (
						<li key={o.id} className="flex flex-col gap-1">
							<span className="flex justify-between gap-3 text-sm">
								<span className={o.mine ? "font-semibold" : ""}>
									{o.label}
									{o.mine ? " ✓" : ""}
								</span>
								<span className="whitespace-nowrap text-muted-foreground tabular-nums">
									{o.votes} · {o.percent}%
								</span>
							</span>
							<span className="h-2 overflow-hidden rounded-full bg-foreground/10">
								<span
									className="block h-full rounded-full bg-hc-teal"
									style={{ width: `${o.percent}%` }}
								/>
							</span>
						</li>
					))}
				</ul>
			) : null}
			{canVote && !poll.closed ? (
				<details open={!poll.voted} className="text-sm">
					{poll.voted ? (
						<summary className="cursor-pointer text-muted-foreground">
							Change my vote
						</summary>
					) : (
						<summary className="sr-only">Vote</summary>
					)}
					<form
						action={votePollFormAction}
						className="flex flex-col gap-1 pt-1"
					>
						<input type="hidden" name="pollId" value={poll.id} />
						{poll.options.map((o) => (
							<label key={o.id} className="flex min-h-11 items-center gap-2">
								<input
									type={poll.multiple ? "checkbox" : "radio"}
									name="optionId"
									value={o.id}
									defaultChecked={o.mine}
									className="size-5"
								/>
								{o.label}
							</label>
						))}
						<div className="pt-1">
							<Button type="submit" size="sm">
								Vote
							</Button>
						</div>
					</form>
				</details>
			) : null}
			<p className="flex flex-wrap items-center gap-2 text-muted-foreground text-xs">
				<span>
					{poll.voters} {poll.voters === 1 ? "person" : "people"} voted
					{poll.multiple ? " · pick any" : ""}
					{poll.closed ? " · closed" : ""}
				</span>
				{poll.canClose ? (
					<form action={closePollFormAction}>
						<input type="hidden" name="pollId" value={poll.id} />
						<button type="submit" className="min-h-9 underline">
							Close poll
						</button>
					</form>
				) : null}
			</p>
		</div>
	);
}
