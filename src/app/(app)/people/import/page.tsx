import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { ImportWizard } from "@/modules/people-import/components/import-wizard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Import people" };

export default async function ImportPeoplePage() {
	const user = await getCurrentUser();
	if (!can(user, "people.import")) redirect("/people");
	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-4">
			<div>
				<Link
					href="/people"
					className="text-muted-foreground text-sm hover:underline"
				>
					← People
				</Link>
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
