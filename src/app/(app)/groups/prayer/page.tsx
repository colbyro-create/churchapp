// Leader app — Heart City Prayer settings (docs/07 § 160). The church-wide
// prayer message board isn't a group: just its name, the line under it,
// a few numbers and a link to the board. Removing posts and handling
// reports happens on the board itself (staff see a More menu on each post).
import { Bell, Flag, HandHeart, MessageSquareText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { getPrayerBoardSettings } from "@/modules/groups/prayer-board";
import { updatePrayerBoardFormAction } from "@/modules/groups/prayer-board-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Heart City Prayer" };

export default async function PrayerBoardSettingsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "group.manage")) notFound();
	const [{ msg }, s] = await Promise.all([
		searchParams,
		getPrayerBoardSettings(user),
	]);
	const facts = [
		{
			icon: Bell,
			n: s.alerts,
			label: s.alerts === 1 ? "person gets alerts" : "people get alerts",
		},
		{
			icon: MessageSquareText,
			n: s.postsLast30,
			label: "requests in the last 30 days",
		},
		{
			icon: Flag,
			n: s.openReports,
			label: s.openReports === 1 ? "report to look at" : "reports to look at",
			alert: s.openReports > 0,
		},
	];
	return (
		<main className="flex w-full flex-col gap-5">
			<PageHeader
				back={{ href: "/groups", label: "Groups" }}
				icon={
					<span className="flex size-12 items-center justify-center rounded-2xl bg-hc-sun text-hc-deep">
						<HandHeart className="size-6" aria-hidden />
					</span>
				}
				title={s.name}
				description="The church-wide prayer message board in the members app. Adults share requests, everyone can tap 🙏 to say they're praying, and people who turn on alerts hear about new requests. Children never see it."
				actions={
					<Link href="/my/prayer/board" className={pillLink}>
						Open the board
					</Link>
				}
			/>
			{msg ? (
				<p
					role="status"
					className="rounded-xl bg-hc-teal/15 p-3 font-semibold text-sm"
				>
					{msg}
				</p>
			) : null}
			<div className="grid gap-3 sm:grid-cols-3">
				{facts.map((f) => (
					<div
						key={f.label}
						className={`flex items-center gap-3 rounded-3xl border bg-card p-4 ${f.alert ? "border-hc-coral" : "border-border"}`}
					>
						<f.icon
							className={`size-6 ${f.alert ? "text-hc-coral" : "text-hc-accent"}`}
							aria-hidden
						/>
						<p>
							<span className="block font-bold font-heading text-2xl tabular-nums">
								{f.n}
							</span>
							<span className="text-muted-foreground text-sm">{f.label}</span>
						</p>
					</div>
				))}
			</div>
			<section className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5">
				<h2 className="font-bold font-heading text-xl">How it looks</h2>
				<form
					action={updatePrayerBoardFormAction}
					className="flex max-w-2xl flex-col gap-4"
				>
					<label htmlFor="board-name" className="flex flex-col gap-1.5">
						<span className="font-semibold">Name</span>
						<Input
							id="board-name"
							name="name"
							defaultValue={s.name}
							required
							minLength={2}
							maxLength={80}
						/>
					</label>
					<label className="flex flex-col gap-1.5">
						<span className="font-semibold">Line under the name</span>
						<textarea
							name="description"
							defaultValue={s.description ?? ""}
							maxLength={500}
							rows={3}
							className="w-full rounded-2xl border border-input bg-transparent p-3 text-base"
						/>
					</label>
					<div>
						<Button type="submit">Save</Button>
					</div>
				</form>
			</section>
			<section className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-5 text-sm">
				<h2 className="font-bold font-heading text-xl">Looking after it</h2>
				<p>
					Open the board and tap <strong>⋯</strong> on any post to remove it or
					mark a report handled. Removed posts stay visible to staff with their
					original words.
				</p>
				<p className="text-muted-foreground">
					Private requests don&rsquo;t go here — they go to the{" "}
					<Link href="/prayer" className="text-hc-accent underline">
						prayer request inbox
					</Link>
					.
				</p>
			</section>
		</main>
	);
}
