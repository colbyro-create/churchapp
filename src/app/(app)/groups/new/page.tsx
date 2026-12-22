import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { NewGroupForm } from "@/modules/groups/components/group-form";
import { listGroupTypes } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "New group" };
export const dynamic = "force-dynamic";

export default async function NewGroupPage() {
	const user = await getCurrentUser();
	if (!can(user, "group.manage")) notFound();
	const types = await listGroupTypes();
	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/groups", label: "Groups" }}
				title="New group"
			/>
			<section className="rounded-3xl border border-border bg-card p-4">
				<NewGroupForm types={types} />
			</section>
			<p className="text-muted-foreground text-sm">
				Next you can add a picture, schedule, location, tags, leaders and
				people.
			</p>
		</main>
	);
}
