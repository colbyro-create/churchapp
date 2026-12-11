// Congregation app — Groups (docs/07 § 37, § 53): "Your groups" first,
// then "Find a group" with every other group, sorted by type (tags filter
// only the finder). Pictures show when a leader added one.

import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { signedImageUrls } from "@/lib/storage/image-url";
import { ChurchChatCard } from "@/modules/congregation/components/church-chat-card";
import { Section } from "@/modules/congregation/components/ui";
import { listChurchChats } from "@/modules/groups/chat-queries";
import { MemberGroupCard } from "@/modules/groups/components/member-ui";
import {
	type FinderGroup,
	listFinderGroups,
	listFinderTags,
	listMyGroups,
} from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Groups" };
export const dynamic = "force-dynamic";

function byType(groups: FinderGroup[]) {
	const map = new Map<string, FinderGroup[]>();
	for (const g of groups) {
		const key = g.typeName ?? "More groups";
		map.set(key, [...(map.get(key) ?? []), g]);
	}
	return [...map.entries()].sort(([a], [b]) =>
		a === "More groups" ? 1 : b === "More groups" ? -1 : a.localeCompare(b),
	);
}

export default async function MyGroupsPage({
	searchParams,
}: {
	searchParams: Promise<{ tag?: string }>;
}) {
	const { tag } = await searchParams;
	const user = await getCurrentUser();
	const [mine, finder, tags, chats] = await Promise.all([
		listMyGroups(user),
		listFinderGroups(user, { tagId: tag }),
		listFinderTags(),
		listChurchChats(user),
	]);
	const activeTag = tags.find((t) => t.id === tag) ?? null;
	const mineIds = new Set(mine.map((g) => g.id));
	const others = finder.filter((g) => !mineIds.has(g.id));
	const pictures = await signedImageUrls(
		[...mine, ...others].map((g) => g.imageKey),
	);
	const pic = (key: string | null) => (key ? pictures.get(key) : null);

	return (
		<main className="flex flex-col gap-7">
			<header>
				<p className="font-bold font-heading text-hc-accent text-xs uppercase tracking-[0.2em]">
					Find your people
				</p>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Groups
				</h1>
				<p className="mt-1 font-serif text-muted-foreground italic">
					Life is better together.
				</p>
			</header>

			<Section title="Your groups">
				{mine.length > 0 ? (
					<ul className="grid gap-3 sm:grid-cols-2">
						{mine.map((g) => (
							<li key={g.id}>
								<MemberGroupCard group={g} imageUrl={pic(g.imageKey)} />
							</li>
						))}
					</ul>
				) : (
					<p className="hc-card p-5 text-muted-foreground text-sm">
						You&rsquo;re not in a group yet &mdash; find one below.
					</p>
				)}
				{chats.map((c) => (
					<ChurchChatCard key={c.groupId} chat={c} />
				))}
			</Section>

			<section id="find" className="flex scroll-mt-24 flex-col gap-4">
				<div>
					<h2 className="font-extrabold font-heading text-2xl tracking-tight">
						Find a group
					</h2>
					<p className="text-muted-foreground text-sm">
						Every other group you can join.
					</p>
				</div>

				{tags.length > 0 ? (
					<nav
						aria-label="Filter by tag"
						className="-mx-4 overflow-x-auto px-4"
					>
						<ul className="flex gap-2 pb-1">
							<li>
								<Link
									href="/my/groups#find"
									className={`block whitespace-nowrap rounded-xl px-3 py-1.5 font-semibold text-sm ${activeTag ? "hc-card" : "bg-hc-deep text-white"}`}
								>
									All
								</Link>
							</li>
							{tags.map((t) => (
								<li key={t.id}>
									<Link
										href={`/my/groups?tag=${t.id}#find`}
										className={`block whitespace-nowrap rounded-xl px-3 py-1.5 font-semibold text-sm ${activeTag?.id === t.id ? "bg-hc-deep text-white" : "hc-card"}`}
									>
										{t.label}
									</Link>
								</li>
							))}
						</ul>
					</nav>
				) : null}

				{others.length === 0 ? (
					<p className="hc-card p-8 text-center text-muted-foreground">
						{activeTag
							? "No other groups with that tag right now."
							: mine.length > 0
								? "You're in every group we list right now."
								: "No groups are listed yet — check back soon."}
					</p>
				) : (
					byType(others).map(([type, list]) => (
						<div key={type} className="flex flex-col gap-2">
							<h3 className="font-bold font-heading text-muted-foreground text-xs uppercase tracking-widest">
								{type}
							</h3>
							<ul className="grid gap-3 sm:grid-cols-2">
								{list.map((g) => (
									<li key={g.id}>
										<MemberGroupCard group={g} imageUrl={pic(g.imageKey)} />
									</li>
								))}
							</ul>
						</div>
					))
				)}
			</section>
		</main>
	);
}
