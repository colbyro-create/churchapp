// Congregation app — a group's chat (docs/07 § 42).

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import { getGroupChat } from "@/modules/groups/chat-queries";
import { ChatView } from "@/modules/groups/components/chat-view";
import { pushPublicKey } from "@/modules/notifications/config";

export const metadata: Metadata = { title: "Group chat" };
export const dynamic = "force-dynamic";

export default async function MyGroupChatPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const chat = await getGroupChat(user, id);
	if (!chat || !("messages" in chat)) notFound();
	const { timezone } = await getChurchPlace();
	return (
		<main className="flex flex-col gap-4">
			<Link
				href={`/my/groups/${id}`}
				className="font-semibold text-hc-teal-dark text-sm hover:underline"
			>
				← {chat.groupName}
			</Link>
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				Chat
			</h1>
			<ChatView
				chat={chat}
				timezone={timezone}
				now={new Date()}
				pushKey={pushPublicKey()}
				warm
			/>
		</main>
	);
}
