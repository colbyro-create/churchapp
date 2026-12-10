import { CalendarClock, EyeOff, MapPin, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrl } from "@/lib/storage/image-url";
import { isStorageConfigured } from "@/lib/storage/s3";
import {
	addGroupMemberFormAction,
	deleteGroupFormAction,
} from "@/modules/groups/actions";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { GroupImagePicker } from "@/modules/groups/components/group-image-picker";
import { RequestList, RosterList } from "@/modules/groups/components/roster";
import {
	getGroupForLeaders,
	searchPeopleForGroup,
} from "@/modules/groups/queries";
import { JOIN_MODE_LABEL } from "@/modules/groups/schema";

export const metadata: Metadata = { title: "Group" };
export const dynamic = "force-dynamic";

export default async function GroupPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ q?: string; msg?: string }>;
}) {
	const { id } = await params;
	const { q = "", msg } = await searchParams;
	const user = await getCurrentUser();
	const g = await getGroupForLeaders(user, id);
	if (!g) notFound();
	const imageUrl = await signedImageUrl(g.imageKey);
	const back = `/groups/${g.id}`;
	const inGroup = new Set(g.members.map((m) => m.personId));
	const found = g.canEdit
		? (await searchPeopleForGroup(user, q)).filter((p) => !inGroup.has(p.id))
		: [];

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			{can(user, "group.view") ? (
				<Link
					href="/groups"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Groups
				</Link>
			) : null}

			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}

			<article className="overflow-hidden rounded-3xl border border-border bg-card">
				{imageUrl ? (
					// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
					<img
						src={imageUrl}
						alt=""
						className="aspect-video w-full object-cover"
					/>
				) : null}
				<div className="flex flex-col gap-3 p-5">
					<div className="flex flex-wrap items-start justify-between gap-3">
						<div>
							{g.typeName ? (
								<p className="font-bold font-heading text-hc-coral text-xs uppercase tracking-widest">
									{g.typeName}
								</p>
							) : null}
							<h1 className="font-extrabold font-heading text-2xl leading-tight">
								{g.name}
							</h1>
						</div>
						{g.canEdit ? (
							<Button asChild variant="outline" size="sm">
								<Link href={`/groups/${g.id}/edit`}>Edit</Link>
							</Button>
						) : null}
					</div>
					<dl className="flex flex-col gap-1.5 text-sm">
						{g.schedule ? (
							<div className="flex items-center gap-2">
								<CalendarClock
									className="size-4 text-muted-foreground"
									aria-label="When"
								/>
								<dd>{g.schedule}</dd>
							</div>
						) : null}
						{g.location ? (
							<div className="flex items-center gap-2">
								<MapPin
									className="size-4 text-muted-foreground"
									aria-label="Where"
								/>
								<dd>{g.location}</dd>
							</div>
						) : null}
						<div className="flex items-center gap-2">
							<UserPlus
								className="size-4 text-muted-foreground"
								aria-label="Joining"
							/>
							<dd>{JOIN_MODE_LABEL[g.joinMode]}</dd>
						</div>
						{!g.isListed ? (
							<div className="flex items-center gap-2 text-muted-foreground">
								<EyeOff className="size-4" aria-hidden />
								<dd>Hidden from “Find a group”</dd>
							</div>
						) : null}
					</dl>
					{g.description ? (
						<p className="whitespace-pre-wrap border-border border-t pt-3 text-sm">
							{g.description}
						</p>
					) : null}
				</div>
			</article>

			{g.canEdit ? (
				<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4">
					<h2 className="font-bold font-heading">Group picture</h2>
					{isStorageConfigured() ? (
						<GroupImagePicker groupId={g.id} hasImage={!!g.imageKey} />
					) : (
						<p className="text-muted-foreground text-sm">
							Pictures turn on once file storage is set up. Until then the group
							shows its plain card.
						</p>
					)}
				</section>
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
					People{" "}
					<span className="font-normal text-muted-foreground text-sm">
						({g.memberCount})
					</span>
				</h2>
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

			{g.canManage ? (
				<form action={deleteGroupFormAction} className="flex justify-end">
					<input type="hidden" name="groupId" value={g.id} />
					<ConfirmSubmit
						variant="destructive"
						message={`Delete ${g.name}? It disappears from both apps.`}
					>
						Delete group
					</ConfirmSubmit>
				</form>
			) : null}
		</main>
	);
}
