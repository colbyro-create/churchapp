import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { ImportWizard } from "@/modules/people-import/components/import-wizard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Import people" };

export default async function ImportPeoplePage() {
	const user = await getCurrentUser();
	if (!can(user, "people.import")) redirect("/people");
	return (
		<main className="flex w-full flex-col gap-4">
			<div>
				<BackLink href="/people">People</BackLink>
				<h1 className="mt-2 font-bold text-2xl tracking-tight">
					Import from Planning Center
				</h1>
				<p className="text-muted-foreground text-sm">
					Safe to run more than once: people already here are matched by their
					Planning Center ID (or name + email) and updated, not duplicated.
				</p>
			</div>
			<ImportWizard />
		</main>
	);
}
