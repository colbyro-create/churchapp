// Groups (leader app, docs/07 § 54): one table — picture, name, leaders,
// member count, who can find it. Filter by type and search above; ⚙ (types,
// tags) and "New group" top right. On a phone the table becomes rows.

import {
	Eye,
	EyeOff,
	Link2,
	Plus,
	Search,
	Settings,
	Tags,
	Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Menu } from "@/components/menu";
import { menuItem } from "@/components/menu-item";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrls } from "@/lib/storage/image-url";
import {
	type GroupCard,
	listGroupsForLeaders,
	listGroupTypes,
} from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Groups" };
export const dynamic = "force-dynamic";

const VIS = {
	public: { icon: Eye, label: "Public" },
	link: { icon: Link2, label: "Link only" },
	private: { icon: EyeOff, label: "Private" },
} as const;

function initials(name: string) {
	const parts = name.trim().split(/\s+/);
	return `${parts[0]?.[0] ?? ""}${parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : ""}`.toUpperCase();
}

function Thumb({ url, className }: { url: string | null; className: string }) {
	return url ? (
		// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
		<img src={url} alt="" className={`object-cover ${className}`} />
	) : (
		<span
			aria-hidden
			className={`flex items-center justify-center bg-hc-coral/15 text-hc-coral ${className}`}
		>
			<Users className="size-5" />
		</span>
	);
}

function LeaderChips({ names }: { names: string[] }) {
	if (names.length === 0)
		return <span className="text-muted-foreground text-xs">No leader</span>;
	return (
		<span className="flex flex-wrap gap-1.5">
			{names.map((n) => (
				<span
					key={n}
					className="flex items-center gap-1.5 rounded-full bg-muted py-0.5 pr-2.5 pl-0.5 text-xs"
				>
					<span className="flex size-5 items-center justify-center rounded-full bg-hc-deep font-semibold text-[9px] text-white dark:bg-hc-teal/30">
						{initials(n)}
					</span>
					{n}
				</span>
			))}
		</span>
	);
}

function Status({ g }: { g: GroupCard }) {
	const v = VIS[g.visibility];
	return (
		<span className="flex flex-col gap-0.5 text-xs">
			<span
				className={`flex items-center gap-1 ${g.visibility === "public" ? "" : "text-muted-foreground"}`}
			>
				<v.icon className="size-3.5" aria-hidden /> {v.label}
			</span>
			{!g.enrollment.open ? (
				<span className="text-muted-foreground">Not taking people</span>
			) : null}
		</span>
	);
}

function Asking({ g }: { g: GroupCard }) {
	return g.pendingCount > 0 ? (
		<span className="rounded-full bg-hc-sun px-2 py-0.5 font-semibold text-hc-deep text-xs">
			{g.pendingCount} asking
		</span>
	) : null;
}

export default async function GroupsPage({
	searchParams,
}: {
	searchParams: Promise<{ type?: string; q?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "group.view")) notFound();
	const { type = "", q = "" } = await searchParams;
	const canManage = can(user, "group.manage");
	const [all, types] = await Promise.all([
		listGroupsForLeaders(user),
		listGroupTypes(),
	]);
	const needle = q.trim().toLowerCase();
	const groups = all
		.filter((g) =>
			type === "none" ? !g.typeId : type ? g.typeId === type : true,
		)
		.filter((g) =>
			needle
				? `${g.name} ${g.leaders.join(" ")} ${g.typeName ?? ""}`
						.toLowerCase()
						.includes(needle)
				: true,
		)
		.sort((a, b) => a.name.localeCompare(b.name));
	const pictures = await signedImageUrls(groups.map((g) => g.imageKey));
	const pic = (g: GroupCard) =>
		g.imageKey ? (pictures.get(g.imageKey) ?? null) : null;
	const filtered = Boolean(type || needle);

	return (
		<main className="mx-auto flex w-full max-w-6xl flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h1 className="font-bold font-heading text-3xl">Groups</h1>
				{canManage ? (
					<div className="flex items-center gap-2">
						<Menu
							label={
								<>
									<Settings className="size-4" aria-hidden />
									<span className="sr-only">Group settings</span>
								</>
							}
							summaryClassName="h-9 rounded-xl border border-border px-3 hover:bg-accent"
						>
							<Link href="/groups/types" className={menuItem}>
								<Users className="size-4" aria-hidden /> Group types
							</Link>
							<Link href="/groups/tags" className={menuItem}>
								<Tags className="size-4" aria-hidden /> Tags
							</Link>
						</Menu>
						<Button asChild>
							<Link href="/groups/new">
								<Plus className="size-4" aria-hidden /> New group
							</Link>
						</Button>
					</div>
				) : null}
			</div>

			<section className="overflow-hidden rounded-3xl border border-border bg-card">
				<form
					action="/groups"
					className="flex flex-col gap-2 border-border border-b p-3 sm:flex-row sm:items-center"
				>
					<label className="flex items-center gap-2 rounded-xl bg-muted px-3 py-1.5 text-sm">
						<span className="font-semibold text-muted-foreground">Type</span>
						<select
							name="type"
							defaultValue={type}
							className="bg-transparent py-0.5 font-medium outline-none"
						>
							<option value="">All groups</option>
							{types.map((t) => (
								<option key={t.id} value={t.id}>
									{t.name}
								</option>
							))}
							<option value="none">No type</option>
						</select>
					</label>
					<label className="flex flex-1 items-center gap-2 rounded-xl border border-border px-3 py-1.5">
						<Search className="size-4 text-muted-foreground" aria-hidden />
						<input
							name="q"
							defaultValue={q}
							placeholder="Search groups or leaders"
							aria-label="Search groups or leaders"
							className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
						/>
					</label>
					<div className="flex gap-2">
						<Button type="submit" variant="outline" size="sm">
							Filter
						</Button>
						{filtered ? (
							<Button asChild variant="ghost" size="sm">
								<Link href="/groups">Clear</Link>
							</Button>
						) : null}
					</div>
				</form>

				<div className="border-border border-b px-4 py-3 font-bold font-heading text-lg">
					{groups.length} {groups.length === 1 ? "Group" : "Groups"}
				</div>

				{groups.length === 0 ? (
					<p className="px-4 py-8 text-center text-muted-foreground text-sm">
						{filtered
							? "No groups match."
							: `No groups yet.${canManage ? " Tap New group to add your first." : ""}`}
					</p>
				) : (
					<>
						<table className="hidden w-full text-sm md:table">
							<thead>
								<tr className="border-border border-b text-left text-muted-foreground text-xs uppercase tracking-widest">
									<th className="w-32 py-2 pl-4" aria-label="Picture" />
									<th className="py-2 pl-3 font-semibold">Name</th>
									<th className="py-2 font-semibold">Leaders</th>
									<th className="py-2 font-semibold">Members</th>
									<th className="py-2 pr-4 font-semibold">Who can find it</th>
								</tr>
							</thead>
							<tbody>
								{groups.map((g) => (
									<tr
										key={g.id}
										className="border-border border-b last:border-0 hover:bg-accent/50"
									>
										<td className="py-3 pl-4">
											<Link href={`/groups/${g.id}`} tabIndex={-1} aria-hidden>
												<Thumb
													url={pic(g)}
													className="aspect-video w-28 rounded-lg"
												/>
											</Link>
										</td>
										<td className="py-3 pr-3 pl-3">
											<Link
												href={`/groups/${g.id}`}
												className="font-semibold text-base hover:underline"
											>
												{g.name}
											</Link>
											<span className="mt-0.5 flex flex-wrap items-center gap-2 text-muted-foreground text-xs">
												{g.typeName ?? "No type"}
												<Asking g={g} />
											</span>
										</td>
										<td className="py-3 pr-3">
											<LeaderChips names={g.leaders} />
										</td>
										<td className="py-3 pr-3 font-medium tabular-nums">
											{g.memberCount}
										</td>
										<td className="py-3 pr-4">
											<Status g={g} />
										</td>
									</tr>
								))}
							</tbody>
						</table>

						<ul className="flex flex-col divide-y divide-border md:hidden">
							{groups.map((g) => (
								<li key={g.id}>
									<Link
										href={`/groups/${g.id}`}
										className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50"
									>
										<Thumb
											url={pic(g)}
											className="aspect-video w-20 shrink-0 rounded-lg"
										/>
										<span className="min-w-0 flex-1">
											<span className="block font-semibold">{g.name}</span>
											<span className="block truncate text-muted-foreground text-xs">
												{g.memberCount}{" "}
												{g.memberCount === 1 ? "member" : "members"}
												{g.leaders.length ? ` · ${g.leaders.join(", ")}` : ""}
											</span>
											<span className="mt-1 flex flex-wrap items-center gap-2">
												<Status g={g} />
												<Asking g={g} />
											</span>
										</span>
									</Link>
								</li>
							))}
						</ul>
					</>
				)}
			</section>
		</main>
	);
}
