// Configuration → Forms (docs/07 § 58): waivers and releases people read,
// tick and sign with their typed name when they register. Each signed copy
// keeps the exact words agreed to, even if you edit the form later.

import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { AgreementForm } from "@/modules/registrations/components/extras-forms";
import { removeAgreementFormAction } from "@/modules/registrations/extras-actions";
import { getFormsConfig } from "@/modules/registrations/extras-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Forms · Registration" };

export default async function FormsConfigPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const forms = await getFormsConfig(user, id);
	return (
		<>
			<div>
				<h2 className="font-bold font-heading text-xl">Forms</h2>
				<p className="text-muted-foreground text-sm">
					Waivers and releases — a medical release, a photo release, a code of
					conduct. People tick each one and type their name to sign before they
					register. Leaders adding people by hand skip this.
				</p>
			</div>
			{forms.map((f) => (
				<section
					key={f.id}
					className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-4"
				>
					<div className="flex flex-wrap items-baseline justify-between gap-2">
						<h3 className="font-bold font-heading">{f.title}</h3>
						<span className="text-muted-foreground text-xs">
							{f.isActive ? "Asked at sign-up" : "Off"} · signed{" "}
							{f._count.signatures} time{f._count.signatures === 1 ? "" : "s"}
						</span>
					</div>
					<p className="line-clamp-3 whitespace-pre-wrap text-muted-foreground text-sm">
						{f.body}
					</p>
					<details>
						<summary className="cursor-pointer text-hc-accent text-sm">
							Edit
						</summary>
						<div className="mt-3 flex flex-col gap-3">
							<AgreementForm registrationId={id} initial={f} />
							{f._count.signatures ? (
								<p className="text-muted-foreground text-xs">
									Changes apply to new sign-ups. People who already signed keep
									the words they agreed to.
								</p>
							) : null}
							<form action={removeAgreementFormAction}>
								<input type="hidden" name="id" value={f.id} />
								<input type="hidden" name="registrationId" value={id} />
								<Button
									type="submit"
									variant="ghost"
									className="text-destructive"
								>
									Remove {f.title}
								</Button>
							</form>
						</div>
					</details>
				</section>
			))}
			<section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
				<h3 className="font-bold font-heading">Add a form</h3>
				<AgreementForm registrationId={id} />
			</section>
		</>
	);
}
