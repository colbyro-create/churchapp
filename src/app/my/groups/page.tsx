// Congregation app — Groups (docs/07 § 37): the groups you're in, then
// "Find a group" sorted by type. Pictures show when a leader added one.

import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { signedImageUrls } from "@/lib/storage/image-url";
import { Section } from "@/modules/congregation/components/ui";
import { MemberGroupCard } from "@/modules/groups/components/member-ui";
import {
	type FinderGroup,
	listFinderGroups,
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

export default async function MyGroupsPage() {
	const user = await getCurrentUser();
	const [mine, finder] = await Promise.all([
		listMyGroups(user),
		listFinderGroups(user),
	]);
	const mineIds = new Set(mine.map((g) => g.id));
	const others = finder.filter((g) => !mineIds.has(g.id));
	const pictures = await signedImageUrls(
		[...mine, ...others].map((g) => g.imageKey),
	);
	const pic = (key: string | null) => (key ? pictures.get(key) : null);

	return (
		<main className="flex flex-col gap-7">
			<header>
				<p className="font-bold font-heading text-hc-teal-dark text-xs uppercase tracking-[0.2em]">
					Find your people
				</p>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Groups
				</h1>
				<p className="mt-1 font-serif text-muted-foreground italic">
					Life is better together.
				</p>
			</header>

			{mine.length > 0 ? (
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

			{others.length === 0 ? (
				<p className="hc-card p-8 text-center text-muted-foreground">
					{mine.length > 0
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
