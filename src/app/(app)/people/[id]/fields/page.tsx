import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { ValuesForm } from "@/modules/custom-fields/components/values-form";
import { getProfileFields } from "@/modules/custom-fields/queries";
import { displayName } from "@/modules/people/display";
import { getPerson } from "@/modules/people/queries";

export const dynamic = "force-dynamic";

export default async function EditPersonFieldsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const person = await getPerson(user, id);
	if (!person) notFound();
	const { fields, editableIds } = await getProfileFields(user, person.id);
	const editable = fields.filter((f) => editableIds.includes(f.id));
	if (editable.length === 0) notFound();

	return (
		<main className="flex w-full flex-col gap-4">
			<BackLink href={`/people/${person.id}#more`}>
				{displayName(person)}
			</BackLink>
			<h1 className="font-bold font-heading text-2xl">
				More about {displayName(person)}
			</h1>
			<ValuesForm personId={person.id} fields={editable} />
		</main>
	);
}
