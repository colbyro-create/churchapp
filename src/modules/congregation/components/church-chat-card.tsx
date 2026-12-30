// Heart City Prayer, featured on the members Home (docs/07 §§ 49–50, 84,
// 160). A bold brand card: the two newest requests and one button that
// opens the prayer message board. Not a group — no joining.
import { HandHeart } from "lucide-react";
import Link from "next/link";
import type { ChurchChatCard as Card } from "@/modules/groups/chat-queries";
import { PRAYER_BOARD_PATH } from "@/modules/groups/prayer-board-path";

const WHITE_BUTTON =
	"inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white px-6 font-bold font-heading text-base text-hc-deep shadow-lg transition hover:bg-hc-sand active:scale-[0.98]";

export function ChurchChatCard({ chat }: { chat: Card }) {
	return (
		<section className="relative isolate flex h-full flex-col gap-5 overflow-hidden rounded-[2rem] bg-gradient-to-br from-hc-deep via-hc-plum to-hc-coral p-6 text-white shadow-xl sm:p-7">
			<div
				aria-hidden="true"
				className="-top-16 -right-10 absolute -z-10 size-52 rounded-full bg-hc-sun/30 blur-3xl"
			/>
			<div className="flex items-center gap-4">
				<span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
					<HandHeart className="size-8" aria-hidden="true" />
				</span>
				<div className="min-w-0">
					<p className="font-bold font-heading text-white/80 text-xs uppercase tracking-widest">
						Pray together
					</p>
					<h2 className="font-extrabold font-heading text-2xl leading-tight tracking-tight sm:text-3xl">
						{chat.name}
					</h2>
				</div>
			</div>

			{chat.recent.length > 0 ? (
				<Link
					href={PRAYER_BOARD_PATH}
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
				<p className="text-base text-white/90">
					Share what you need prayer for, read what others are going through,
					and tap 🙏 to let them know you&rsquo;re praying.
				</p>
			)}

			<div className="mt-auto">
				<Link href={PRAYER_BOARD_PATH} className={WHITE_BUTTON}>
					<span aria-hidden="true">🙏</span>
					Open the prayer board
				</Link>
			</div>
		</section>
	);
}
