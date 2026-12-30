// Present screens + screen setups (docs/07 § 132).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { ScreensEditor } from "@/modules/present/components/screens-editor";
import { getPresentShowSettings } from "@/modules/present/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Screens" };

export default async function ScreensPage() {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const { screens } = await getPresentShowSettings(user);
	return (
		<main className="flex w-full flex-col gap-6">
			<PageHeader
				back={{ href: "/slides", label: "Presentation" }}
				title="Screens"
				description="Name every screen at church and choose what each one shows. A screen setup changes them all with one tap."
			/>
			<ScreensEditor initial={screens} canEdit={can(user, "present.edit")} />
		</main>
	);
}
