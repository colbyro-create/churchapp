// Old address (before docs/07 § 56): settings moved under Configuration.
import { redirect } from "next/navigation";

export default async function OldSettings({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	redirect(`/registrations/${id}/configuration/settings`);
}
