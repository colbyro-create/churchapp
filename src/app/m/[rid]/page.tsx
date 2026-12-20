// The link in a church message email (docs/07 § 115): marks it opened,
// then shows the message in the members app (sign-in needed there).
import { notFound, redirect } from "next/navigation";
import { openFromEmail } from "@/modules/messages/core";

export const dynamic = "force-dynamic";

export default async function MessageLink({
	params,
}: {
	params: Promise<{ rid: string }>;
}) {
	const { rid } = await params;
	if (!/^[a-z0-9]{10,40}$/.test(rid)) notFound();
	const messageId = await openFromEmail(rid);
	if (!messageId) notFound();
	redirect(`/my/messages/${messageId}`);
}
