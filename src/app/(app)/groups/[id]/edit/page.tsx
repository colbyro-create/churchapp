import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { GroupForm } from "@/modules/groups/components/group-form";
import { getGroupForLeaders, listGroupTypes } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Edit group" };
export const dynamic = "force-dynamic";

export default async function EditGroupPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	if (!can(user, "group.edit")) notFound();
	const g = await getGroupForLeaders(user, id);
	if (!g) notFound();
	const types = await listGroupTypes();
	// Keep an archived type selectable for a group that still uses it.
	if (g.typeId && !types.some((t) => t.id === g.typeId)) {
		types.push({
			id: g.typeId,
			name: `${g.typeName} (archived)`,
			description: null,
			isActive: false,
		});
	}
	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href={`/groups/${g.id}`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {g.name}
			</Link>
			<h1 className="font-bold font-heading text-2xl">Edit group</h1>
			<section className="rounded-3xl border border-border bg-card p-4">
				<GroupForm
					types={types}
					initial={{
						id: g.id,
						name: g.name,
						groupTypeId: g.typeId ?? "",
						description: g.description ?? "",
						schedule: g.schedule ?? "",
						location: g.location ?? "",
						joinMode: g.joinMode,
						isListed: g.isListed,
					}}
				/>
			</section>
		</main>
	);
}
