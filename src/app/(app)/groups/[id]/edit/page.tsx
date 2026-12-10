import { redirect } from "next/navigation";

/** Old address → Settings tab. */
export default async function EditGroupRedirect({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	redirect(`/groups/${id}/settings`);
}
