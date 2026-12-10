// Group → Chat (leader app, docs/07 § 42). Readable by the group (and its
// families) and by admins + staff (logged). No private messages.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import { getGroupChat } from "@/modules/groups/chat-queries";
import { ChatView } from "@/modules/groups/components/chat-view";
import { loadLeaderGroup } from "@/modules/groups/queries";
import { pushPublicKey } from "@/modules/notifications/config";

export const metadata: Metadata = { title: "Group chat" };
export const dynamic = "force-dynamic";

export default async function GroupChatPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g) notFound();
	const chat = await getGroupChat(user, id);
	if (!chat) notFound();
	if (!("messages" in chat)) {
		return (
			<p className="rounded-3xl border border-border bg-card p-5 text-sm">
				Only people in this group and church staff can read its chat.
			</p>
		);
	}
	const { timezone } = await getChurchPlace();
	return (
		<ChatView
			chat={chat}
			timezone={timezone}
			now={new Date()}
			pushKey={pushPublicKey()}
		/>
	);
}
