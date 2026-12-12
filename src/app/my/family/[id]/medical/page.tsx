// Members app — allergies + medical notes for someone in your household
// (docs/07 § 73). medical.edit, scoped to the household's grown-ups.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { MedicalForm } from "@/modules/medical/components/medical-form";
import { canEditMedical, getMedical } from "@/modules/medical/queries";
import { displayName } from "@/modules/people/display";
import { getPerson } from "@/modules/people/queries";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Allergies & medical" };

export default async function MyFamilyMedicalPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const [{ id }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	if (!(await canEditMedical(user, id))) notFound();
	const [person, notes] = await Promise.all([
		getPerson(user, id).catch(() => null),
		getMedical(user, id),
	]);
	if (!person || !notes) notFound();
	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<div>
				<Link
					href="/my/family"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Family
				</Link>
				<h1 className="mt-2 font-bold text-2xl tracking-tight">
					Allergies &amp; medical · {displayName(person)}
				</h1>
				<p className="text-muted-foreground text-sm">
					Tell the kids team what they need to know to keep{" "}
					{person.nickname || person.firstName} safe.
				</p>
			</div>
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />
			<section className="hc-card p-4 sm:p-5">
				<MedicalForm
					personId={person.id}
					notes={notes}
					returnTo={`/my/family/${person.id}/medical`}
					firstName={person.nickname || person.firstName}
				/>
			</section>
		</main>
	);
}
