// Leader app — Send a message (docs/07 § 115).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { emailEnabled } from "@/lib/email/send";
import { MessageComposer } from "@/modules/messages/components/composer";
import { composerChoices } from "@/modules/messages/queries";
import { pushConfig } from "@/modules/notifications/config";

export const metadata: Metadata = { title: "Send a message" };
export const dynamic = "force-dynamic";

export default async function NewMessagePage() {
	const user = await getCurrentUser();
	if (!can(user, "messages.send")) notFound();
	const choices = await composerChoices(user);
	return (
		<main className="flex w-full flex-col gap-5">
			<BackLink href="/announcements/messages">Messages</BackLink>
			<h1 className="font-bold font-heading text-2xl">Send a message</h1>
			<MessageComposer
				choices={choices}
				pushOn={!!pushConfig()}
				emailOn={emailEnabled()}
			/>
		</main>
	);
}
