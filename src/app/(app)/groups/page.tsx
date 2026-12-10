import { EyeOff, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { type GroupCard, listGroupsForLeaders } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Groups" };
export const dynamic = "force-dynamic";

/** Groups sorted under their type ("Other" last). */
function byType(groups: GroupCard[]) {
	const map = new Map<string, GroupCard[]>();
	for (const g of groups) {
		const key = g.typeName ?? "Other groups";
		map.set(key, [...(map.get(key) ?? []), g]);
	}
	return [...map.entries()].sort(([a], [b]) =>
		a === "Other groups" ? 1 : b === "Other groups" ? -1 : a.localeCompare(b),
	);
}

export default async function GroupsPage() {
	const user = await getCurrentUser();
	if (!can(user, "group.view")) notFound();
	const canManage = can(user, "group.manage");
	const groups = await listGroupsForLeaders(user);
	const sections = byType(groups);

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h1 className="font-bold font-heading text-2xl">Groups</h1>
					<p className="text-muted-foreground text-sm">
						Small groups, classes and teams. People find listed groups in the
						members app and join or ask to join.
					</p>
				</div>
				{canManage ? (
					<div className="flex gap-2">
						<Button asChild variant="outline">
							<Link href="/groups/types">Types</Link>
						</Button>
						<Button asChild variant="outline">
							<Link href="/groups/tags">Tags</Link>
						</Button>
						<Button asChild>
							<Link href="/groups/new">New group</Link>
						</Button>
					</div>
				) : null}
			</div>

			{groups.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No groups yet.{canManage ? " Tap New group to add your first." : ""}
				</p>
			) : (
				sections.map(([type, list]) => (
					<section key={type} className="flex flex-col gap-2">
						<h2 className="font-semibold text-muted-foreground text-sm uppercase tracking-wide">
							{type}
						</h2>
						<ul className="flex flex-col gap-2">
							{list.map((g) => (
								<li key={g.id}>
									<Link
										href={`/groups/${g.id}`}
										className="flex items-center gap-3 rounded-3xl border border-border bg-card p-4 hover:bg-accent"
									>
										<span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-hc-coral/20 text-hc-coral">
											<Users className="size-5" aria-hidden />
										</span>
										<span className="min-w-0 flex-1">
											<span className="block truncate font-semibold">
												{g.name}
											</span>
											<span className="block truncate text-muted-foreground text-xs">
												{g.memberCount}{" "}
												{g.memberCount === 1 ? "person" : "people"}
												{g.leaders.length
													? ` · Led by ${g.leaders.join(", ")}`
													: ""}
												{g.scheduleText ? ` · ${g.scheduleText}` : ""}
											</span>
										</span>
										{g.visibility !== "public" ? (
											<span className="flex items-center gap-1 text-muted-foreground text-xs">
												<EyeOff className="size-3.5" aria-hidden />
												{g.visibility === "link" ? "Link only" : "Private"}
											</span>
										) : null}
										{!g.enrollment.open ? (
											<span className="text-muted-foreground text-xs">
												Closed
											</span>
										) : null}
										{g.pendingCount > 0 ? (
											<span className="rounded-full bg-hc-sun px-2 py-0.5 font-semibold text-hc-deep text-xs">
												{g.pendingCount} asking
											</span>
										) : null}
									</Link>
								</li>
							))}
						</ul>
					</section>
				))
			)}
		</main>
	);
}
