// The church-wide prayer group, featured on the members Home and the Groups
// tab (docs/07 § 49–50, § 84). A bold brand card. Joined: the newest two
// messages, "Open group" (its group page) and "Chat". Not joined yet: what
// it is and a Join button (people with no church record yet go to the group
// page to type their name first).
import { MessagesSquare, UsersRound } from "lucide-react";
import Link from "next/link";
import { joinChurchChatFormAction } from "@/modules/groups/chat-actions";
import type { ChurchChatCard as Card } from "@/modules/groups/chat-queries";

const WHITE_BUTTON =
	"inline-flex h-12 items-center justify-center rounded-full bg-white px-6 font-bold font-heading text-base text-hc-deep shadow-lg transition hover:bg-hc-sand active:scale-[0.98]";
const GLASS_BUTTON =
	"inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white/15 px-6 font-bold font-heading text-base text-white ring-1 ring-white/30 transition hover:bg-white/25";

export function ChurchChatCard({ chat }: { chat: Card }) {
	const page = `/my/groups/${chat.groupId}`;
	return (
		<section className="relative isolate flex h-full flex-col gap-5 overflow-hidden rounded-[2rem] bg-gradient-to-br from-hc-deep via-hc-plum to-hc-coral p-6 text-white shadow-xl sm:p-7">
			<div
				aria-hidden="true"
				className="-top-16 -right-10 absolute -z-10 size-52 rounded-full bg-hc-sun/30 blur-3xl"
			/>
			<div className="flex items-center gap-4">
				<span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
					<MessagesSquare className="size-8" aria-hidden="true" />
				</span>
				<div className="min-w-0">
					<p className="font-bold font-heading text-white/80 text-xs uppercase tracking-widest">
						Prayer group
					</p>
					<h2 className="font-extrabold font-heading text-2xl leading-tight tracking-tight sm:text-3xl">
						{chat.name}
					</h2>
				</div>
			</div>

			{chat.joined ? (
				chat.recent.length > 0 ? (
					<Link
						href={`${page}/chat`}
						className="flex flex-col gap-2.5 rounded-2xl bg-black/15 p-4 transition hover:bg-black/25"
					>
						{chat.recent.map((m) => (
							<span key={m.id} className="block text-sm">
								<span className="font-bold">{m.authorName}</span>
								<span className="line-clamp-2 text-white/85">{m.body}</span>
							</span>
						))}
					</Link>
				) : (
					<p className="text-white/90">
						No messages yet. Be the first to share a prayer request.
					</p>
				)
			) : (
				<p className="text-base text-white/90">
					Share what you need prayer for, read what others are going through,
					and pray for each other.
				</p>
			)}

			<div className="mt-auto flex flex-wrap items-center gap-3">
				{chat.joined ? (
					<>
						<Link href={page} className={WHITE_BUTTON}>
							Open group
						</Link>
						<Link href={`${page}/chat`} className={GLASS_BUTTON}>
							<MessagesSquare className="size-5" aria-hidden="true" />
							Chat
						</Link>
					</>
				) : chat.needsRecord ? (
					<Link href={page} className={WHITE_BUTTON}>
						Join the prayer group
					</Link>
				) : (
					<form action={joinChurchChatFormAction}>
						<input type="hidden" name="groupId" value={chat.groupId} />
						<button type="submit" className={WHITE_BUTTON}>
							Join the prayer group
						</button>
					</form>
				)}
				{chat.memberCount > 0 ? (
					<span className="inline-flex items-center gap-1.5 text-sm text-white/85">
						<UsersRound className="size-4" aria-hidden="true" />
						{chat.memberCount === 1 ? "1 person" : `${chat.memberCount} people`}
					</span>
				) : null}
			</div>
		</section>
	);
}
