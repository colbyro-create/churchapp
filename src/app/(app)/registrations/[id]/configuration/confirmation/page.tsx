// Configuration → Confirmation message (docs/07 § 56): what people see
// right after registering and in their email.

import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { ConfirmationForm } from "@/modules/registrations/components/config-forms";
import { getRegistrationConfig } from "@/modules/registrations/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
	title: "Confirmation message · Registration",
};

export default async function ConfirmationPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ saved?: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const { saved } = await searchParams;
	const r = await getRegistrationConfig(user, id);
	if (!r) notFound();
	return (
		<>
			<div>
				<h2 className="font-bold font-heading text-xl">Confirmation message</h2>
				<p className="text-muted-foreground text-sm">
					Thank people and tell them what happens next: where to meet, what to
					bring, how to pay.
				</p>
			</div>
			{saved ? (
				<p
					role="status"
					className="flex items-center gap-2 rounded-2xl bg-hc-teal/15 p-3 text-sm"
				>
					<CheckCircle2 className="size-4" aria-hidden /> Saved.
				</p>
			) : null}
			<section className="rounded-3xl border border-border bg-card p-4">
				<ConfirmationForm id={r.id} message={r.confirmationMessage ?? ""} />
			</section>
		</>
	);
}
