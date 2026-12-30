// Members app — Heart City Prayer, the church-wide prayer message board
// (docs/07 § 160). Opens straight to the board: share a request, read
// everyone's, tap 🙏 to let them know you're praying.
import { HandHeart } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import { ChurchJoinPanel } from "@/modules/groups/components/church-join-panel";
import { PrayerBoardView } from "@/modules/groups/components/prayer-board-view";
import { getPrayerBoard } from "@/modules/groups/prayer-board";
import { pushPublicKey } from "@/modules/notifications/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Heart City Prayer" };

export default async function PrayerBoardPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const [user, { msg }] = await Promise.all([getCurrentUser(), searchParams]);
	const [board, { timezone }] = await Promise.all([
		getPrayerBoard(user),
		getChurchPlace(),
	]);
	const name = board.state === "missing" ? "Heart City Prayer" : board.name;
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my/prayer">Prayer</BackLink>
			<header className="flex items-start gap-4">
				<span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-hc-sun text-hc-deep">
					<HandHeart className="size-7" aria-hidden="true" />
				</span>
				<div className="min-w-0">
					<h1 className="font-extrabold font-heading text-3xl tracking-tight">
						{name}
					</h1>
					<p className="text-muted-foreground text-sm">
						{board.state === "open" && board.description
							? board.description
							: "Share what you need prayer for, and pray for each other."}
					</p>
				</div>
			</header>
			{board.state === "open" ? (
				<PrayerBoardView
					chat={board.chat}
					alerts={board.alerts}
					timezone={timezone}
					now={new Date()}
					pushKey={pushPublicKey()}
				/>
			) : board.state === "needs_record" ? (
				<ChurchJoinPanel
					groupId={board.groupId}
					needsRecord
					firstName={user.firstName}
					lastName={user.lastName}
					msg={msg ?? null}
				/>
			) : (
				<p className="hc-card p-5 text-muted-foreground">
					{board.state === "adults_only"
						? "Heart City Prayer is for adults 18 and over. Ask a parent or one of our leaders to pray with you."
						: "Heart City Prayer isn't set up yet. Please check back soon."}
				</p>
			)}
		</main>
	);
}
