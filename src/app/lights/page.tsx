// HC Lights main screen (docs/07 § 163).
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { LightsApp } from "@/modules/present/components/lights/lights-app";
import { getLighting, getLightPlanItems } from "@/modules/present/lighting-db";
import { listPresentPlans } from "@/modules/present/queries";

export default async function LightsPage({
	searchParams,
}: {
	searchParams: Promise<{ plan?: string }>;
}) {
	const user = await getCurrentUser();
	const [lighting, plans] = await Promise.all([
		getLighting(user),
		listPresentPlans(user),
	]);
	const upcoming = plans.filter((p) => !p.isPast).slice(0, 6);
	const asked = (await searchParams).plan;
	const planId =
		upcoming.find((p) => p.id === asked)?.id ?? upcoming[0]?.id ?? null;
	const items = planId ? await getLightPlanItems(user, planId) : [];
	return (
		<LightsApp
			initial={lighting}
			canEdit={can(user, "present.edit")}
			plans={upcoming.map((p) => ({ id: p.id, title: p.title, when: p.when }))}
			planId={planId}
			items={items}
		/>
	);
}
