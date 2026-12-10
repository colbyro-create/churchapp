// Congregation app — a parent edits their child (household.family_edit).

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { updateFamilyMemberFormAction } from "@/modules/households/family-actions";
import { ADULT_HOUSEHOLD_ROLES } from "@/modules/households/schema";
import { PersonForm } from "@/modules/people/components/person-form";
import { displayName } from "@/modules/people/display";
import { getPerson } from "@/modules/people/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit" };

export default async function EditChildPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	// getPerson enforces people.read (own household only for members).
	const person = await getPerson(user, id).catch(() => null);
	if (!person?.household) notFound();
	const members = person.household.members;
	const isChildHere = members.find((m) => m.id === person.id)?.role === "child";
	const allowed =
		isChildHere &&
		can(user, "household.family_edit", {
			householdId: person.household.id,
			adultPersonIds: members
				.filter(
					(m) => m.role !== null && ADULT_HOUSEHOLD_ROLES.includes(m.role),
				)
				.map((m) => m.id),
		});
	if (!allowed) notFound();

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
					Edit {displayName(person)}
				</h1>
			</div>
			<PersonForm
				mode="own"
				action={updateFamilyMemberFormAction}
				values={{
					...person,
					campusId: person.campus.id,
					membershipStatusId: person.membershipStatus?.id ?? null,
				}}
				campuses={[]}
				statuses={[]}
				submitLabel="Save"
				cancelHref="/my/family"
				returnTo="/my/family"
			/>
		</main>
	);
}
