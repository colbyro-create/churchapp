// Group → Members (leader app): requests, the roster and "Add someone".

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { addGroupMemberFormAction } from "@/modules/groups/actions";
import { RequestList, RosterList } from "@/modules/groups/components/roster";
import {
	loadLeaderGroup,
	searchPeopleForGroup,
} from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Group members" };
export const dynamic = "force-dynamic";

export default async function GroupMembersPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ q?: string; msg?: string }>;
}) {
	const { id } = await params;
	const { q = "", msg } = await searchParams;
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g) notFound();
	const back = `/groups/${g.id}`;
	const inGroup = new Set(g.members.map((m) => m.personId));
	const found = g.canEdit
		? (await searchPeopleForGroup(user, q)).filter((p) => !inGroup.has(p.id))
		: [];

	return (
		<div className="flex flex-col gap-5">
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}

			{g.canLead && (g.requests.length > 0 || g.hiddenRequests > 0) ? (
				<section className="flex flex-col gap-2 rounded-3xl border border-hc-sun/60 bg-card p-4">
					<h2 className="font-bold font-heading">Asking to join</h2>
					<RequestList
						requests={g.requests}
						hidden={g.hiddenRequests}
						back={back}
					/>
				</section>
			) : null}

			<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
				<h2 className="font-bold font-heading">
					Members{" "}
					<span className="font-normal text-muted-foreground text-sm">
						({g.memberCount})
					</span>
				</h2>
				{g.membersConfidential ? (
					<p className="text-muted-foreground text-xs">
						Member list is private: members can&apos;t see each other.
					</p>
				) : null}
				<RosterList
					members={g.members}
					hidden={g.hiddenChildren}
					back={back}
					canRemove={g.canLead}
					canSetRole={g.canEdit}
				/>
			</section>

			{g.canEdit ? (
				<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
					<h2 className="font-bold font-heading">Add someone</h2>
					<form className="flex gap-2" action={back}>
						<Input
							name="q"
							defaultValue={q}
							placeholder="Search by name"
							aria-label="Search people by name"
						/>
						<Button type="submit" variant="outline">
							Search
						</Button>
					</form>
					{q.trim().length >= 2 && found.length === 0 ? (
						<p className="text-muted-foreground text-sm">No one found.</p>
					) : null}
					{found.length > 0 ? (
						<ul className="flex flex-col divide-y divide-border">
							{found.map((p) => (
								<li
									key={p.id}
									className="flex flex-wrap items-center justify-between gap-2 py-2"
								>
									<span className="font-medium">{p.name}</span>
									<form
										action={addGroupMemberFormAction}
										className="flex gap-1"
									>
										<input type="hidden" name="groupId" value={g.id} />
										<input type="hidden" name="personId" value={p.id} />
										<input type="hidden" name="back" value={back} />
										<Button type="submit" size="sm" name="role" value="member">
											Add
										</Button>
										<Button
											type="submit"
											size="sm"
											variant="outline"
											name="role"
											value="leader"
										>
											Add as leader
										</Button>
									</form>
								</li>
							))}
						</ul>
					) : null}
				</section>
			) : null}
		</div>
	);
}
