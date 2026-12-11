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
				href={chat.churchWide ? "/my" : `/my/groups/${id}`}
				className="font-semibold text-hc-accent text-sm hover:underline"
			>
				← {chat.churchWide ? "Home" : chat.groupName}
			</Link>
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				{chat.churchWide ? chat.groupName : "Chat"}
			</h1>
			{chat.churchWide ? (
				<p className="-mt-2 text-muted-foreground text-sm">
					Share what you need prayer for, and pray for each other. Everyone 18
					and over at Heart City can read and reply here. For something private,
					use{" "}
					<Link href="/my/prayer" className="text-hc-accent underline">
						Ask for prayer
					</Link>{" "}
					— only our pastors and staff see those.
				</p>
			) : null}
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
