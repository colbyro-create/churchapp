// Present Show buttons (docs/07 § 132).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { MacrosEditor } from "@/modules/present/components/macros-editor";
import { getPresentShowSettings } from "@/modules/present/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Show buttons" };

export default async function ButtonsPage() {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const { screens, macros } = await getPresentShowSettings(user);
	return (
		<main className="flex w-full flex-col gap-6">
			<PageHeader
				back={{ href: "/slides", label: "Presentation" }}
				title="Show buttons"
				description="Big buttons for Sunday in Present's Show mode. One tap does each step in order — like Walk-in, Worship or Sermon."
			/>
			<MacrosEditor
				initial={macros}
				setups={screens.setups}
				canEdit={can(user, "present.edit")}
			/>
		</main>
	);
}
