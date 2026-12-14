// Congregation app — a group's chat (docs/07 § 42). The church-wide prayer
// group (docs/07 § 49–50, § 84) shows a Join panel until you've joined;
// Back goes to the group's own page.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import { leaveChurchChatFormAction } from "@/modules/groups/chat-actions";
import { getGroupChat } from "@/modules/groups/chat-queries";
import { ChatView } from "@/modules/groups/components/chat-view";
import { ChurchJoinPanel } from "@/modules/groups/components/church-join-panel";
import { pushPublicKey } from "@/modules/notifications/config";

export const metadata: Metadata = { title: "Group chat" };
export const dynamic = "force-dynamic";

export default async function MyGroupChatPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const [{ id }, { msg }] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const chat = await getGroupChat(user, id);
	if (!chat) notFound();
	// Church-wide group you haven't joined (staff may still read along).
	const mustJoin = chat.churchWide && !chat.access.post;
	if (!("messages" in chat) && !mustJoin) notFound();
	const { timezone } = await getChurchPlace();
	return (
		<main className="flex flex-col gap-4">
			<BackLink href={`/my/groups/${id}`}>{chat.groupName}</BackLink>
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				{chat.churchWide ? chat.groupName : "Chat"}
			</h1>
			{chat.churchWide ? (
				<p className="-mt-2 text-muted-foreground text-sm">
					Share what you need prayer for, and pray for each other. Adults at
					Heart City who join can read and reply here. For something private,
					use{" "}
					<Link href="/my/prayer" className="text-hc-accent underline">
						Ask for prayer
					</Link>{" "}
					— only our pastors and staff see those.
				</p>
			) : null}
			{mustJoin ? (
				<ChurchJoinPanel
					groupId={id}
					needsRecord={!user.personId}
					firstName={user.firstName}
					lastName={user.lastName}
					msg={msg ?? null}
				/>
			) : null}
			{"messages" in chat ? (
				<ChatView
					chat={chat}
					timezone={timezone}
					now={new Date()}
					pushKey={pushPublicKey()}
					warm
				/>
			) : null}
			{chat.churchWide && !mustJoin && user.personId ? (
				<form action={leaveChurchChatFormAction} className="pt-2">
					<input type="hidden" name="groupId" value={id} />
					<button
						type="submit"
						className="font-semibold text-muted-foreground text-sm underline-offset-2 hover:underline"
					>
						Leave the prayer group
					</button>
				</form>
			) : null}
		</main>
	);
}
