// Congregation app — a group's chat (docs/07 § 42). The church-wide prayer
// group (docs/07 § 49–50) shows a Join panel until you've joined.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	joinChurchChatFormAction,
	leaveChurchChatFormAction,
} from "@/modules/groups/chat-actions";
import { getGroupChat } from "@/modules/groups/chat-queries";
import { ChatView } from "@/modules/groups/components/chat-view";
import { pushPublicKey } from "@/modules/notifications/config";

export const metadata: Metadata = { title: "Group chat" };
export const dynamic = "force-dynamic";

const INPUT =
	"h-12 w-full rounded-xl border border-border bg-background px-3.5 text-base outline-none focus:ring-2 focus:ring-ring";

function JoinPanel({
	groupId,
	needsRecord,
	msg,
}: {
	groupId: string;
	needsRecord: boolean;
	msg: string | null;
}) {
	return (
		<section className="hc-card flex flex-col gap-4 p-5">
			<p className="font-extrabold font-heading text-xl">
				Join to read and share prayer requests
			</p>
			<p className="text-muted-foreground text-sm">
				Once you join, you&rsquo;ll see everyone&rsquo;s messages, can post your
				own, and can turn on alerts. You can leave any time.
			</p>
			{msg ? (
				<p role="alert" className="font-semibold text-destructive text-sm">
					{msg}
				</p>
			) : null}
			<form action={joinChurchChatFormAction} className="flex flex-col gap-3">
				<input type="hidden" name="groupId" value={groupId} />
				{needsRecord ? (
					<>
						<p className="text-sm">
							We don&rsquo;t have you in our church records yet — tell us your
							name so people know who&rsquo;s posting.
						</p>
						<div className="grid gap-3 sm:grid-cols-2">
							<label className="flex flex-col gap-1 font-semibold text-sm">
								First name
								<input
									name="firstName"
									required
									autoComplete="given-name"
									className={INPUT}
								/>
							</label>
							<label className="flex flex-col gap-1 font-semibold text-sm">
								Last name
								<input
									name="lastName"
									required
									autoComplete="family-name"
									className={INPUT}
								/>
							</label>
						</div>
						<label className="flex flex-col gap-1 font-semibold text-sm">
							Phone (optional)
							<input
								name="phone"
								type="tel"
								autoComplete="tel"
								className={INPUT}
							/>
						</label>
					</>
				) : null}
				<button
					type="submit"
					className="inline-flex h-12 w-fit items-center rounded-full bg-primary px-6 font-bold font-heading text-primary-foreground transition hover:opacity-90"
				>
					Join the prayer group
				</button>
			</form>
		</section>
	);
}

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
				<JoinPanel
					groupId={id}
					needsRecord={!user.personId}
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
