// Members app — a message from the church (docs/07 § 115). Opening it
// marks it opened (only that — nothing else is kept).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { markOpenedByUser } from "@/modules/messages/core";
import { getMyMessage } from "@/modules/messages/queries";

export const metadata: Metadata = { title: "Message" };
export const dynamic = "force-dynamic";

export default async function MyMessagePage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const m = await getMyMessage(user, id);
	if (!m) notFound();
	if (!m.preview) await markOpenedByUser(user, id);
	const { timezone } = await getChurchPlace();
	return (
		<main className="flex flex-col gap-4">
			<BackLink href="/my/notifications">Notifications</BackLink>
			{m.preview ? (
				<p className="rounded-xl bg-hc-sun/20 p-3 text-sm">
					Preview — you're seeing this as church staff.
				</p>
			) : null}
			<article className="hc-card flex flex-col gap-4 p-5">
				<p className="text-muted-foreground text-sm">
					From Heart City Church ·{" "}
					{formatInCampusTz(m.sentAt, timezone, "date")}
				</p>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					{m.title}
				</h1>
				<p className="whitespace-pre-wrap text-lg leading-relaxed">{m.body}</p>
				{m.attach?.href ? (
					<Link
						href={m.attach.href}
						className="inline-flex h-12 w-fit items-center rounded-full bg-hc-teal-dark px-6 font-bold text-white"
					>
						{m.attach.button}: {m.attach.label}
					</Link>
				) : null}
			</article>
		</main>
	);
}
