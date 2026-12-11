// Group → Members (leader app, docs/07 § 54): requests, then one card
// with a name filter, the count + "Email everyone" + "Add member", and the
// roster as a table (photo, first, last, role, email, phone, ⋮).

import { Mail, Search, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { signedImageUrls } from "@/lib/storage/image-url";
import { addGroupMemberFormAction } from "@/modules/groups/actions";
import {
	HiddenChildren,
	RequestList,
	RosterTable,
} from "@/modules/groups/components/roster";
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
	searchParams: Promise<{
		q?: string;
		find?: string;
		add?: string;
		msg?: string;
	}>;
}) {
	const { id } = await params;
	const { q = "", find = "", add, msg } = await searchParams;
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g) notFound();
	const back = `/groups/${g.id}`;
	const inGroup = new Set(g.members.map((m) => m.personId));
	const found = g.canEdit
		? (await searchPeopleForGroup(user, q)).filter((p) => !inGroup.has(p.id))
		: [];
	const needle = find.trim().toLowerCase();
	const shown = needle
		? g.members.filter((m) =>
				`${m.name} ${m.firstName} ${m.lastName}`.toLowerCase().includes(needle),
			)
		: g.members;
	const photos = await signedImageUrls(g.members.map((m) => m.photoKey));
	const emails = [
		...new Set(g.members.map((m) => m.email).filter((e): e is string => !!e)),
	];
	const adding = g.canEdit && (add === "1" || q.trim().length > 0);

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

			<section className="rounded-3xl border border-border bg-card">
				<form
					action={back}
					className="flex items-center gap-2 border-border border-b px-4 py-2.5"
				>
					<Search className="size-4 text-muted-foreground" aria-hidden />
					<input
						name="find"
						defaultValue={find}
						placeholder="Search by name"
						aria-label="Search members by name"
						className="min-w-0 flex-1 bg-transparent py-1 text-base outline-none placeholder:text-muted-foreground md:text-sm"
					/>
				</form>
				<div className="flex flex-wrap items-center justify-between gap-3 border-border border-b px-4 py-3">
					<div className="flex items-center gap-3">
						<h2 className="font-bold font-heading text-lg">
							{needle ? `${shown.length} of ${g.memberCount}` : g.memberCount}{" "}
							{g.memberCount === 1 ? "Member" : "Members"}
						</h2>
						{emails.length > 0 ? (
							<a
								href={`mailto:?bcc=${emails.map(encodeURIComponent).join(",")}`}
								title="Email everyone"
								className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-sm hover:bg-accent"
							>
								<Mail className="size-4" aria-hidden />
								<span className="sr-only sm:not-sr-only">Email all</span>
							</a>
						) : null}
					</div>
					{g.canEdit ? (
						<Button asChild size="sm">
							<Link href={`${back}?add=1#add`}>
								<UserPlus className="size-4" aria-hidden /> Add member
							</Link>
						</Button>
					) : null}
				</div>
				{g.membersConfidential ? (
					<p className="border-border border-b px-4 py-2 text-muted-foreground text-xs">
						Member list is private: members can&apos;t see each other.
					</p>
				) : null}
				{shown.length === 0 ? (
					<p className="px-4 py-6 text-muted-foreground text-sm">
						{needle ? "No one by that name in this group." : "No one yet."}
					</p>
				) : (
					<RosterTable
						members={shown}
						photos={photos}
						back={back}
						canRemove={g.canLead}
						canSetRole={g.canEdit}
					/>
				)}
				{g.hiddenChildren > 0 ? (
					<div className="border-border border-t px-4 py-2">
						<HiddenChildren count={g.hiddenChildren} what="in this group" />
					</div>
				) : null}
			</section>

			{adding ? (
				<section
					id="add"
					className="flex scroll-mt-24 flex-col gap-3 rounded-3xl border border-hc-teal/50 bg-card p-4"
				>
					<div className="flex items-center justify-between gap-2">
						<h2 className="font-bold font-heading">Add member</h2>
						<Link
							href={back}
							className="text-muted-foreground text-sm hover:underline"
						>
							Done
						</Link>
					</div>
					<form className="flex gap-2" action={back}>
						<input type="hidden" name="add" value="1" />
						<Input
							name="q"
							defaultValue={q}
							placeholder="Type a name"
							aria-label="Search people by name"
							autoFocus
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
										<input type="hidden" name="back" value={`${back}?add=1`} />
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
