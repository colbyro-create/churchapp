// Congregation app — edit your own info (people.update on your own record).

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { updateMyInfoFormAction } from "@/modules/people/actions";
import { PersonForm } from "@/modules/people/components/person-form";
import { SaveError } from "@/modules/people/components/save-error";
import { getPerson } from "@/modules/people/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit my info" };

export default async function EditMyProfilePage({
	searchParams,
}: {
	searchParams: Promise<{ error?: string }>;
}) {
	const { error } = await searchParams;
	const user = await getCurrentUser();
	const person = user.personId ? await getPerson(user, user.personId) : null;
	if (
		!person ||
		!can(user, "people.update", { id: person.id, userId: person.userId })
	) {
		notFound();
	}
	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<div>
				<BackLink href="/my/profile">Profile</BackLink>
				<h1 className="mt-2 font-bold text-2xl tracking-tight">Edit my info</h1>
			</div>
			<SaveError code={error} />
			<PersonForm
				mode="own"
				action={updateMyInfoFormAction}
				values={{
					...person,
					campusId: person.campus.id,
					membershipStatusId: person.membershipStatus?.id ?? null,
				}}
				campuses={[]}
				statuses={[]}
				submitLabel="Save"
				cancelHref="/my/profile"
				returnTo="/my/profile?saved=1"
				errorTo="/my/profile/edit"
			/>
		</main>
	);
}
