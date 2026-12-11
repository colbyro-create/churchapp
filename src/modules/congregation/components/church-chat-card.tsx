// The church-wide prayer group card (docs/07 § 49–50) for the members Home
// and Groups tab. Joined: the newest two messages and a way in. Not joined
// yet: what it is and a Join button (people with no church record yet go
// to the chat page to type their name first).
import { MessagesSquare, UsersRound } from "lucide-react";
import Link from "next/link";
import { joinChurchChatFormAction } from "@/modules/groups/chat-actions";
import type { ChurchChatCard as Card } from "@/modules/groups/chat-queries";

const BUTTON =
	"inline-flex h-11 w-fit items-center rounded-full bg-primary px-5 font-bold font-heading text-primary-foreground text-sm transition hover:opacity-90";

function Heading({ chat }: { chat: Card }) {
	return (
		<span className="flex items-center gap-3.5">
			<span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-hc-plum text-white">
				<MessagesSquare className="size-7" aria-hidden="true" />
			</span>
			<span className="min-w-0">
				<span className="block font-extrabold font-heading text-xl leading-tight">
					{chat.name}
				</span>
				<span className="block text-muted-foreground text-sm">
					Pray together with everyone at Heart City
				</span>
			</span>
		</span>
	);
}

export function ChurchChatCard({ chat }: { chat: Card }) {
	const href = `/my/groups/${chat.groupId}/chat`;
	if (!chat.joined) {
		return (
			<section className="hc-card flex flex-col gap-4 p-5">
				<Heading chat={chat} />
				<p className="text-sm">
					Share what you need prayer for, read what others are going through,
					and pray for each other — like our GroupMe, right here in the app.
				</p>
				<div className="flex flex-wrap items-center gap-3">
					{chat.needsRecord ? (
						<Link href={href} className={BUTTON}>
							Join the prayer group
						</Link>
					) : (
						<form action={joinChurchChatFormAction}>
							<input type="hidden" name="groupId" value={chat.groupId} />
							<button type="submit" className={BUTTON}>
								Join the prayer group
							</button>
						</form>
					)}
					{chat.memberCount > 0 ? (
						<span className="inline-flex items-center gap-1.5 text-muted-foreground text-sm">
							<UsersRound className="size-4" aria-hidden="true" />
							{chat.memberCount === 1
								? "1 person has joined"
								: `${chat.memberCount} people have joined`}
						</span>
					) : null}
				</div>
			</section>
		);
	}
	return (
		<Link
			href={href}
			className="hc-card group flex flex-col gap-4 p-5 transition hover:bg-accent"
		>
			<Heading chat={chat} />
			{chat.recent.length > 0 ? (
				<span className="flex flex-col gap-2.5 border-border border-t pt-4">
					{chat.recent.map((m) => (
						<span key={m.id} className="block text-sm">
							<span className="font-bold">{m.authorName}</span>
							<span className="line-clamp-2 text-muted-foreground">
								{m.body}
							</span>
						</span>
					))}
				</span>
			) : null}
			<span className={BUTTON}>
				{chat.recent.length > 0
					? "Open the prayer group"
					: "Share a prayer request"}
			</span>
		</Link>
	);
}
