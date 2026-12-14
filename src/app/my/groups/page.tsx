// Congregation app — Groups (docs/07 § 37, § 89 "Option B"): "My groups"
// as big swipe cards (the leader's update or the next meeting on top, the
// last chat message underneath), the church-wide prayer group, then "Join a
// group" — every other group as picture cards, two across. No filters.

import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { signedImageUrls } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import { ChurchChatCard } from "@/modules/congregation/components/church-chat-card";
import { listChurchChats } from "@/modules/groups/chat-queries";
import {
	JoinGroupCard,
	MyGroupCard,
} from "@/modules/groups/components/member-cards";
import { getMyGroupHighlights } from "@/modules/groups/highlight-queries";
import { listFinderGroups, listMyGroups } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Groups" };
export const dynamic = "force-dynamic";

export default async function MyGroupsPage() {
	const user = await getCurrentUser();
	const now = new Date();
	const [mine, finder, chats, highlights, { timezone }] = await Promise.all([
		listMyGroups(user),
		listFinderGroups(user),
		listChurchChats(user),
		getMyGroupHighlights(user, now),
		getChurchPlace(),
	]);
	const mineIds = new Set(mine.map((g) => g.id));
	const others = finder.filter((g) => !mineIds.has(g.id));
	const pictures = await signedImageUrls(
		[...mine, ...others].map((g) => g.imageKey),
	);
	const pic = (key: string | null) => (key ? pictures.get(key) : null);

	return (
		<main className="flex flex-col gap-8">
			<header>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Groups
				</h1>
				<p className="mt-1 font-serif text-muted-foreground italic">
					Life is better together.
				</p>
			</header>

			<section aria-labelledby="my-groups" className="flex flex-col gap-3">
				<h2
					id="my-groups"
					className="font-extrabold font-heading text-xl tracking-tight"
				>
					My groups
				</h2>
				{mine.length > 0 ? (
					<ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 lg:grid-cols-3">
						{mine.map((g) => (
							<li
								key={g.id}
								className="w-[85%] max-w-sm shrink-0 snap-start md:w-auto md:max-w-none"
							>
								<MyGroupCard
									group={g}
									imageUrl={pic(g.imageKey)}
									highlight={highlights.get(g.id)}
									timezone={timezone}
									now={now}
								/>
							</li>
						))}
					</ul>
				) : (
					<a
						href="#join"
						className="hc-card block p-5 text-muted-foreground text-sm"
					>
						You&rsquo;re not in a group yet &mdash; find one below.
					</a>
				)}
				{chats.map((c) => (
					<ChurchChatCard key={c.groupId} chat={c} />
				))}
			</section>

			<section
				id="join"
				aria-labelledby="join-title"
				className="flex scroll-mt-24 flex-col gap-3"
			>
				<div>
					<h2
						id="join-title"
						className="font-extrabold font-heading text-xl tracking-tight"
					>
						Join a group
					</h2>
					<p className="text-muted-foreground text-sm">
						Tap a group to see when and where it meets.
					</p>
				</div>
				{others.length === 0 ? (
					<p className="hc-card p-8 text-center text-muted-foreground">
						{mine.length > 0
							? "You're in every group we list right now."
							: "No groups are listed yet — check back soon."}
					</p>
				) : (
					<ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
						{others.map((g) => (
							<li key={g.id}>
								<JoinGroupCard group={g} imageUrl={pic(g.imageKey)} />
							</li>
						))}
					</ul>
				)}
			</section>
		</main>
	);
}
