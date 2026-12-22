import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { listSavedLists } from "@/modules/lists/queries";
import { ExportForm } from "@/modules/people-export/components/export-form";

export const dynamic = "force-dynamic";

export default async function ExportPeoplePage() {
	const user = await getCurrentUser();
	if (!can(user, "people.export")) notFound();
	const [lists, fieldCount] = await Promise.all([
		listSavedLists(user),
		db.customField.count({ where: { isActive: true } }),
	]);

	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/people", label: "People" }}
				title="Export to a spreadsheet"
				description="Downloads a CSV file that opens in Excel, Numbers or Google Sheets. Private notes and photos are never included. Every export is recorded in the audit log. Please keep the file somewhere safe and delete it when you're done."
			/>
			<ExportForm
				lists={lists.map((l) => ({ id: l.id, name: l.name }))}
				hasCustomFields={fieldCount > 0}
			/>
		</main>
	);
}
