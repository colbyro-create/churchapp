import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { EMPTY_GROUP, GroupForm } from "@/modules/groups/components/group-form";
import { listGroupTypes } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "New group" };
export const dynamic = "force-dynamic";

export default async function NewGroupPage() {
	const user = await getCurrentUser();
	if (!can(user, "group.manage")) notFound();
	const types = await listGroupTypes();
	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/groups"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Groups
			</Link>
			<h1 className="font-bold font-heading text-2xl">New group</h1>
			<section className="rounded-3xl border border-border bg-card p-4">
				<GroupForm initial={EMPTY_GROUP} types={types} />
			</section>
			<p className="text-muted-foreground text-sm">
				After you create it you can add a picture, leaders and people.
			</p>
		</main>
	);
}
