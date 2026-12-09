import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { listCampuses } from "@/modules/campuses/queries";
import { createPersonFormAction } from "@/modules/people/actions";
import { PersonForm } from "@/modules/people/components/person-form";
import { listMembershipStatuses } from "@/modules/people/queries";

export const dynamic = "force-dynamic";

export default async function NewPersonPage() {
	const user = await getCurrentUser();
	if (!can(user, "people.create")) {
		redirect("/people");
	}

	const [allCampuses, statuses] = await Promise.all([
		listCampuses(user),
		listMembershipStatuses(user),
	]);
	const campuses = allCampuses.filter((c) => c.isActive);
	const defaultCampus = campuses.find((c) => c.isDefault) ?? campuses[0];
	const visitor = statuses.find((s) => s.name === "Visitor");

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<div>
				<Link
					href="/people"
					className="text-muted-foreground text-sm hover:underline"
				>
					← People
				</Link>
				<h1 className="mt-2 font-bold text-2xl tracking-tight">New person</h1>
			</div>
			<PersonForm
				mode="full"
				action={createPersonFormAction}
				values={{
					campusId: defaultCampus?.id,
					membershipStatusId: visitor?.id ?? null,
				}}
				campuses={campuses}
				statuses={statuses}
				submitLabel="Add person"
				cancelHref="/people"
			/>
		</main>
	);
}
