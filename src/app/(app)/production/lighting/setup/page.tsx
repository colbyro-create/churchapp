// Production → Lighting → Set up lights (docs/07 § 162).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { LightingSetup } from "@/modules/present/components/lighting-setup";
import { getLighting } from "@/modules/present/lighting-db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up lights" };

export default async function LightingSetupPage() {
	const user = await getCurrentUser();
	if (!can(user, "present.edit")) notFound();
	const lighting = await getLighting(user);
	return (
		<main className="flex w-full flex-col gap-6">
			<PageHeader
				back={{ href: "/production/lighting", label: "Lighting" }}
				title="Set up lights"
				description="Each light on your DMX line: its name, what kind it is, and its address (the number set on the light)."
			/>
			<LightingSetup initial={lighting.fixtures} />
		</main>
	);
}
