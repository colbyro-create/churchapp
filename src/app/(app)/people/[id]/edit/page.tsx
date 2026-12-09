import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { listCampuses } from "@/modules/campuses/queries";
import { updatePersonFormAction } from "@/modules/people/actions";
import { PersonForm } from "@/modules/people/components/person-form";
import { displayName } from "@/modules/people/display";
import { getPerson, listMembershipStatuses } from "@/modules/people/queries";

export const dynamic = "force-dynamic";

export default async function EditPersonPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const person = await getPerson(user, id);
	if (!person) notFound();

	// Resource-scoped: People editors, or anyone on their own profile.
	if (!can(user, "people.update", { id: person.id, userId: person.userId })) {
		redirect(`/people/${person.id}`);
	}
	// No resource → true only for People editors (full form).
	const full = can(user, "people.update");

	const [campuses, statuses] = full
		? await Promise.all([listCampuses(user), listMembershipStatuses(user)])
		: [[], []];

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<div>
				<Link
					href={`/people/${person.id}`}
					className="text-muted-foreground text-sm hover:underline"
				>
					← {displayName(person)}
				</Link>
				<h1 className="mt-2 font-bold text-2xl tracking-tight">
					{full ? "Edit profile" : "Edit my profile"}
				</h1>
			</div>
			<PersonForm
				mode={full ? "full" : "own"}
				action={updatePersonFormAction}
				values={{
					...person,
					campusId: person.campus.id,
					membershipStatusId: person.membershipStatus?.id ?? null,
				}}
				campuses={campuses.filter(
					(c) => c.isActive || c.id === person.campus.id,
				)}
				statuses={statuses}
				submitLabel="Save"
				cancelHref={`/people/${person.id}`}
			/>
		</main>
	);
}
