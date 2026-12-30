// Members app — Prayer (docs/07 §§ 49, 139). Two ways: a private request
// (pastors, staff and prayer partners only; you see your own and when
// someone has prayed) or the Heart City Prayer board everyone shares in.
import { Check, ChevronRight, HandHeart, Lock, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { listChurchChats } from "@/modules/groups/chat-queries";
import { PRAYER_BOARD_PATH } from "@/modules/groups/prayer-board-path";
import { submitPrayerFormAction } from "@/modules/prayer/actions";
import { listMyPrayerRequests } from "@/modules/prayer/queries";
import { PRAYER_MAX_LENGTH } from "@/modules/prayer/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Prayer" };

export default async function AskForPrayerPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; sent?: string }>;
}) {
	const user = await getCurrentUser();
	const { msg, sent } = await searchParams;
	const [mine, { timezone }, chats] = await Promise.all([
		listMyPrayerRequests(user),
		getChurchPlace(),
		listChurchChats(user),
	]);
	const group = chats[0] ?? null;
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my">Home</BackLink>
			<header className="flex items-start gap-4">
				<span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-hc-sun text-hc-deep">
					<HandHeart className="size-7" aria-hidden="true" />
				</span>
				<div>
					<h1 className="font-extrabold font-heading text-3xl tracking-tight">
						Prayer
					</h1>
					<p className="text-muted-foreground text-sm">
						We&rsquo;d love to pray with you. Choose how you&rsquo;d like to
						share.
					</p>
				</div>
			</header>
			<div className="grid gap-3 sm:grid-cols-2">
				<a
					href="#private"
					className="hc-card flex items-center gap-4 p-4 hover:bg-muted/40"
				>
					<span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-hc-deep text-white">
						<Lock className="size-6" aria-hidden="true" />
					</span>
					<span className="min-w-0 flex-1">
						<span className="block font-bold font-heading text-lg">
							Private prayer request
						</span>
						<span className="block text-muted-foreground text-sm">
							Only our pastors, staff and prayer team see it.
						</span>
					</span>
					<ChevronRight className="size-5 shrink-0" aria-hidden="true" />
				</a>
				{group ? (
					<Link
						href={PRAYER_BOARD_PATH}
						className="hc-card flex items-center gap-4 p-4 hover:bg-muted/40"
					>
						<span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-hc-teal text-white">
							<Users className="size-6" aria-hidden="true" />
						</span>
						<span className="min-w-0 flex-1">
							<span className="block font-bold font-heading text-lg">
								{group.name}
							</span>
							<span className="block text-muted-foreground text-sm">
								A message board: share a request and tap 🙏 to pray for others.
							</span>
						</span>
						<ChevronRight className="size-5 shrink-0" aria-hidden="true" />
					</Link>
				) : null}
			</div>
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			{sent ? (
				<p
					role="status"
					className="flex items-center gap-2 rounded-xl bg-hc-teal/15 p-3 font-semibold text-sm"
				>
					<Check className="size-4 text-hc-accent" aria-hidden="true" />
					Thank you. We&rsquo;ve received your request and will be praying.
				</p>
			) : null}
			<section id="private" className="hc-card scroll-mt-24 p-4">
				<h2 className="mb-1 flex items-center gap-2 font-bold font-heading text-lg">
					<Lock className="size-4" aria-hidden="true" />
					Private prayer request
				</h2>
				<p className="mb-3 text-muted-foreground text-sm">
					Only our pastors, church staff and prayer team see what you write
					here.
				</p>
				<form action={submitPrayerFormAction} className="flex flex-col gap-3">
					<label htmlFor="prayer-body" className="flex flex-col gap-1.5">
						<span className="font-bold font-heading">
							How can we pray for you?
						</span>
						<textarea
							id="prayer-body"
							name="body"
							required
							minLength={3}
							maxLength={PRAYER_MAX_LENGTH}
							rows={6}
							className="w-full rounded-xl border border-input bg-background p-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
						/>
					</label>
					<label className="flex items-start gap-2.5 text-sm">
						<input
							type="checkbox"
							name="wantsContact"
							className="mt-0.5 size-4 accent-hc-teal"
						/>
						<span>
							I&rsquo;d like someone to reach out to me
							<span className="block text-muted-foreground text-xs">
								A pastor or staff member will call or email you.
							</span>
						</span>
					</label>
					<div>
						<Button type="submit" className="rounded-xl">
							Send request
						</Button>
					</div>
				</form>
			</section>
			{mine.length ? (
				<section className="flex flex-col gap-2">
					<h2 className="font-bold font-heading text-lg">Your requests</h2>
					<ul className="hc-card flex flex-col divide-y p-0">
						{mine.map((r) => (
							<li key={r.id} className="flex flex-col gap-1 p-4">
								<span className="flex items-center gap-2 text-muted-foreground text-xs">
									{formatInCampusTz(r.createdAt, timezone, "date")}
									{r.prayedAt ? (
										<span className="inline-flex items-center gap-1 rounded-full bg-hc-teal/15 px-2 py-0.5 font-semibold text-hc-accent">
											<Check className="size-3" aria-hidden="true" />
											Prayed for
										</span>
									) : (
										<span className="rounded-full bg-muted px-2 py-0.5 font-semibold">
											Received
										</span>
									)}
								</span>
								<p className="line-clamp-3 whitespace-pre-wrap text-sm">
									{r.body}
								</p>
							</li>
						))}
					</ul>
				</section>
			) : null}
		</main>
	);
}
