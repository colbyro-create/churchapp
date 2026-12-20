// Set up → More options → Leader approval (docs/07 § 114).

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { ApprovalSettingForm } from "@/modules/registrations/components/approval-setting";
import { getSetupOverview } from "@/modules/registrations/setup-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Leader approval · Registration" };

export default async function ApprovalPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const o = await getSetupOverview(user, id);
	if (!o) notFound();
	return (
		<>
			<ul className="flex list-disc flex-col gap-1 pl-5 text-muted-foreground text-sm">
				<li>
					People register as usual and their spots are held, but they're told a
					leader will look it over.
				</li>
				<li>
					You'll see them at the top of the Registrations tab under "Waiting for
					your OK".
				</li>
				<li>
					Approve: they get the confirmation email and their ticket. Decline:
					they're cancelled, the spots open up, and they get a kind email.
				</li>
				<li>Turning this off doesn't approve anyone already waiting.</li>
			</ul>
			<ApprovalSettingForm id={id} on={Boolean(o.facts.requiresApproval)} />
		</>
	);
}
