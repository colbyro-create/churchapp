// Group chat page body (docs/07 § 42), shared by both apps.

import { Flag, Megaphone, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { setChatMutedFormAction } from "@/modules/notifications/actions";
import { NotificationsToggle } from "@/modules/notifications/components/notifications-toggle";
import {
	removeMessageFormAction,
	reportMessageFormAction,
	resolveReportsFormAction,
} from "../chat-actions";
import type { GroupChat } from "../chat-queries";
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
	const theirs = warm ? "bg-white" : "bg-foreground/5";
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
											: m.mine
												? "bg-hc-teal-dark text-white"
												: theirs
									}`}
								>
									{m.removed ? "Message removed" : m.body}
									{m.removedText ? (
										<span className="mt-1 block text-xs not-italic">
											Staff only — it said: “{m.removedText}”
										</span>
									) : null}
								</div>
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
															className="h-9 rounded-xl border border-input bg-transparent px-2"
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
					<ChatComposer groupId={chat.groupId} />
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
