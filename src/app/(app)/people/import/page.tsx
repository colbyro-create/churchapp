import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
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
			<PageHeader
				back={{ href: "/people", label: "People" }}
				title="Import from Planning Center"
				description="Safe to run more than once: people already here are matched by their Planning Center ID (or name + email) and updated, not duplicated."
			/>
			<ImportWizard />
		</main>
	);
}
