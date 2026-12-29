"use client";

// Tick every group that meets in one session (docs/07 § 141).

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SessionGroupPick } from "../sessions";

export function SessionGroupPicker({ groups }: { groups: SessionGroupPick[] }) {
	const [ticked, setTicked] = useState(
		() => new Set(groups.filter((g) => g.meets).map((g) => g.id)),
	);
	const [q, setQ] = useState("");
	const shown = useMemo(() => {
		const t = q.trim().toLowerCase();
		return t
			? groups.filter(
					(g) =>
						g.name.toLowerCase().includes(t) ||
						g.typeName.toLowerCase().includes(t),
				)
			: groups;
	}, [groups, q]);
	const types = useMemo(() => {
		const m = new Map<string, SessionGroupPick[]>();
		for (const g of shown) m.set(g.typeName, [...(m.get(g.typeName) ?? []), g]);
		return [...m.entries()];
	}, [shown]);

	const setMany = (ids: string[], on: boolean) =>
		setTicked((prev) => {
			const next = new Set(prev);
			for (const i of ids) {
				if (on) next.add(i);
				else next.delete(i);
			}
			return next;
		});
	const before = groups.filter((g) => g.meets).length;

	return (
		<div className="flex flex-col gap-4">
			{/* Every ticked group is sent, even ones hidden by the search. */}
			{[...ticked].map((gid) => (
				<input key={gid} type="hidden" name="groupId" value={gid} />
			))}
			<div className="flex flex-wrap items-center gap-2">
				<div className="relative min-w-56 flex-1">
					<Search
						className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-4 size-4 text-muted-foreground"
						aria-hidden
					/>
					<Input
						aria-label="Search groups"
						placeholder="Search groups"
						value={q}
						onChange={(e) => setQ(e.target.value)}
						className="pl-10"
					/>
				</div>
				<Button
					type="button"
					variant="outline"
					onClick={() =>
						setMany(
							shown.map((g) => g.id),
							true,
						)
					}
				>
					Select all
				</Button>
				<Button
					type="button"
					variant="outline"
					onClick={() =>
						setMany(
							shown.map((g) => g.id),
							false,
						)
					}
				>
					Clear
				</Button>
			</div>

			{types.length === 0 ? (
				<p className="rounded-2xl bg-muted p-4 text-muted-foreground">
					No groups match.
				</p>
			) : (
				types.map(([type, list]) => {
					const all = list.every((g) => ticked.has(g.id));
					return (
						<section
							key={type}
							className="rounded-3xl border border-border bg-card p-4"
						>
							<div className="mb-2 flex flex-wrap items-center justify-between gap-2">
								<h2 className="font-bold font-heading text-lg">
									{type}{" "}
									<span className="font-normal text-muted-foreground text-sm">
										{list.filter((g) => ticked.has(g.id)).length} of{" "}
										{list.length}
									</span>
								</h2>
								<Button
									type="button"
									variant="ghost"
									onClick={() =>
										setMany(
											list.map((g) => g.id),
											!all,
										)
									}
								>
									{all ? "Clear these" : "Select all these"}
								</Button>
							</div>
							<ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
								{list.map((g) => (
									<li key={g.id}>
										<label
											htmlFor={`pick-${g.id}`}
											className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2 ${ticked.has(g.id) ? "border-hc-teal bg-hc-teal/10" : "border-border"}`}
										>
											<input
												id={`pick-${g.id}`}
												type="checkbox"
												className="size-5 accent-[#016E82]"
												checked={ticked.has(g.id)}
												onChange={(e) => setMany([g.id], e.target.checked)}
											/>
											<span className="min-w-0 flex-1">
												<span className="block truncate font-semibold">
													{g.name}
												</span>
												<span className="text-muted-foreground text-xs">
													{g.members} {g.members === 1 ? "member" : "members"}
												</span>
											</span>
										</label>
									</li>
								))}
							</ul>
						</section>
					);
				})
			)}

			<div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-full border border-border bg-card/95 p-2 pl-5 shadow-lg backdrop-blur">
				<p className="flex-1 font-semibold">
					{ticked.size} {ticked.size === 1 ? "group" : "groups"} ticked
					{ticked.size !== before ? (
						<span className="font-normal text-muted-foreground">
							{" "}
							(was {before})
						</span>
					) : null}
				</p>
				<Button type="submit">Save groups</Button>
			</div>
		</div>
	);
}
