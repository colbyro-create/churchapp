import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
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
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/people", label: "People" }}
				title="New person"
			/>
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
