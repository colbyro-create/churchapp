// The church-wide prayer group card (docs/07 § 49) for the members Home and
// Groups tab: the newest two messages and a way in.
import { MessagesSquare } from "lucide-react";
import Link from "next/link";
import type { ChurchChatCard as Card } from "@/modules/groups/chat-queries";

export function ChurchChatCard({ chat }: { chat: Card }) {
	const href = `/my/groups/${chat.groupId}/chat`;
	return (
		<Link
			href={href}
			className="hc-card group flex flex-col gap-4 p-5 transition hover:bg-accent"
		>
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
			<span className="inline-flex h-11 w-fit items-center rounded-full bg-primary px-5 font-bold font-heading text-primary-foreground text-sm">
				{chat.recent.length > 0
					? "Open the prayer group"
					: "Share a prayer request"}
			</span>
		</Link>
	);
}
