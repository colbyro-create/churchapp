import Link from "next/link";
import { notFound } from "next/navigation";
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
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-4">
			<Link
				href={`/people/${person.id}#more`}
				className="text-muted-foreground text-sm hover:underline"
			>
				← {displayName(person)}
			</Link>
			<h1 className="font-bold font-heading text-2xl">
				More about {displayName(person)}
			</h1>
			<ValuesForm personId={person.id} fields={editable} />
		</main>
	);
}
