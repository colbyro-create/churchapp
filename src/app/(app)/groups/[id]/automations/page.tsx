// Group → Automations (leader app, docs/07 § 44): welcome new people,
// tell leaders about requests, and tag everyone in the group.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
	AutomationsForm,
	JoinTagForm,
} from "@/modules/groups/components/automation-forms";
import { getGroupAutomations, loadLeaderGroup } from "@/modules/groups/queries";
import { listTags } from "@/modules/tags/queries";

export const metadata: Metadata = { title: "Group automations" };
export const dynamic = "force-dynamic";

const card = "flex flex-col gap-3 rounded-3xl border border-border bg-card p-5";

export default async function GroupAutomationsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g) notFound();
	const a = await getGroupAutomations(user, id);
	if (!a) notFound();
	const tags = a.canSetTag
		? (await listTags(user)).map((t) => ({ id: t.id, name: t.name }))
		: [];
	return (
		<div className="flex flex-col gap-5">
			<section className={card}>
				<div>
					<h2 className="font-extrabold font-heading text-lg">
						When someone joins or asks
					</h2>
					<p className="text-muted-foreground text-sm">
						The group&apos;s own leaders can change these too, from the members
						app.
					</p>
				</div>
				<AutomationsForm groupId={g.id} v={a} />
			</section>
			<section className={card}>
				<div>
					<h2 className="font-extrabold font-heading text-lg">Tag on join</h2>
					<p className="text-muted-foreground text-sm">
						Find everyone in this group from People with a tag filter.
					</p>
				</div>
				{a.canSetTag ? (
					tags.length ? (
						<JoinTagForm groupId={g.id} current={a.joinTagId} tags={tags} />
					) : (
						<p className="text-muted-foreground text-sm">
							Make a tag first under People → Tags.
						</p>
					)
				) : (
					<p className="text-sm">
						{a.joinTagName
							? `Everyone in this group gets the tag “${a.joinTagName}”.`
							: "No tag. Church staff can set one."}
					</p>
				)}
			</section>
		</div>
	);
}
