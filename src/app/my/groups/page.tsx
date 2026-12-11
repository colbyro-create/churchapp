// Congregation app — Groups (docs/07 § 37): the groups you're in, then
// "Find a group" sorted by type. Pictures show when a leader added one.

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
	// With a tag picked, show every matching group (yours too).
	const others = activeTag ? finder : finder.filter((g) => !mineIds.has(g.id));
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

			{!activeTag
				? chats.map((c) => <ChurchChatCard key={c.groupId} chat={c} />)
				: null}

			{mine.length > 0 && !activeTag ? (
				<Section title="My groups">
					<ul className="grid gap-3 sm:grid-cols-2">
						{mine.map((g) => (
							<li key={g.id}>
								<MemberGroupCard group={g} imageUrl={pic(g.imageKey)} />
							</li>
						))}
					</ul>
				</Section>
			) : null}

			{tags.length > 0 ? (
				<nav aria-label="Filter by tag" className="-mx-4 overflow-x-auto px-4">
					<ul className="flex gap-2 pb-1">
						<li>
							<Link
								href="/my/groups"
								className={`block whitespace-nowrap rounded-xl px-3 py-1.5 font-semibold text-sm ${activeTag ? "hc-card" : "bg-hc-deep text-white"}`}
							>
								All
							</Link>
						</li>
						{tags.map((t) => (
							<li key={t.id}>
								<Link
									href={`/my/groups?tag=${t.id}`}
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
						? "No groups with that tag right now."
						: mine.length > 0
							? "You're in every group we list right now."
							: "No groups are listed yet — check back soon."}
				</p>
			) : (
				byType(others).map(([type, list]) => (
					<Section key={type} title={type}>
						<ul className="grid gap-3 sm:grid-cols-2">
							{list.map((g) => (
								<li key={g.id}>
									<MemberGroupCard group={g} imageUrl={pic(g.imageKey)} />
								</li>
							))}
						</ul>
					</Section>
				))
			)}
		</main>
	);
}
