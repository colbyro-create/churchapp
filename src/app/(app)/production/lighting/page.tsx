// Production → Lighting console (docs/07 § 162).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { LightingConsole } from "@/modules/present/components/lighting-console";
import { getLighting } from "@/modules/present/lighting-db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lighting" };

export default async function LightingPage() {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const lighting = await getLighting(user);
	return (
		<main className="flex w-full flex-col gap-6">
			<PageHeader
				back={{ href: "/production", label: "Production" }}
				title="Lighting"
				description="Tap a look to fade the lights to it. Sliders change one light at a time."
			/>
			<LightingConsole initial={lighting} canEdit={can(user, "present.edit")} />
		</main>
	);
}
