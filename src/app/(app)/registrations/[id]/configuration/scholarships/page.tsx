// Configuration → Scholarships (docs/07 § 57): how people pay, and whether
// they can ask for help paying when they register.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { PaymentSettingsForm } from "@/modules/registrations/components/money-forms";
import { getRegistrationConfig } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Payments & scholarships · Registration",
};

export default async function ScholarshipsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const r = await getRegistrationConfig(user, id);
	if (!r) notFound();
	return (
		<>
			<div>
				<h2 className="font-bold font-heading text-xl">
					Payments & scholarships
				</h2>
				<p className="text-muted-foreground text-sm">
					Payments are recorded by hand on the Payments tab — nothing is charged
					online.
				</p>
			</div>
			<PaymentSettingsForm
				id={r.id}
				paymentInstructions={r.paymentInstructions ?? ""}
				scholarshipsEnabled={r.scholarshipsEnabled}
				scholarshipInfo={r.scholarshipInfo ?? ""}
			/>
		</>
	);
}
