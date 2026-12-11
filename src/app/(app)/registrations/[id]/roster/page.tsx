// Old address (before docs/07 § 56): the roster is the Registrations tab.
import { redirect } from "next/navigation";

export default async function OldRoster({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	redirect(`/registrations/${id}`);
}
