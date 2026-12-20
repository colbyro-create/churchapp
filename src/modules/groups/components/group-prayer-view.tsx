// A group's Prayer tab (docs/07 § 115), shared by both apps: share a
// request (people who can post — in a youth group, its leaders), tap
// "I prayed", mark answered with a short note. Everyone in the group and
// church staff can read these; there are no private requests here.

import { HandHeart, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import {
	answerPrayerFormAction,
	markPrayedFormAction,
	removePrayerFormAction,
} from "../chat-extras-actions";
import type { GroupPrayer, GroupPrayerRow } from "../chat-queries";
import { MAX_ANSWER_NOTE } from "../chat-rules";
import { PrayerShareForm } from "./prayer-share-form";

export function GroupPrayerView({
	prayer,
	timezone,
	warm = false,
	privateHref,
}: {
	prayer: GroupPrayer;
	timezone: string;
	warm?: boolean;
	/** Where to ask the pastors privately (members app only). */
	privateHref?: string;
}) {
	const { access } = prayer;
	const card = warm
		? "hc-card flex flex-col gap-3 p-4"
		: "flex flex-col gap-3 rounded-3xl border border-border bg-card p-4";
	return (
		<div className="flex flex-col gap-4">
			<p className="flex items-start gap-2 text-muted-foreground text-xs">
				<ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
				<span>
					Everyone in this group can read these, and so can church staff.
					{privateHref ? (
						<>
							{" "}
							For something private,{" "}
							<Link href={privateHref} className="text-hc-accent underline">
								ask our pastors
							</Link>
							.
						</>
					) : null}
					{access.oversight
						? " You're reading as church staff — this visit is logged."
						: ""}
				</span>
			</p>
			{access.post ? (
				<section className={card}>
					<PrayerShareForm groupId={prayer.groupId} />
				</section>
			) : access.youth && !access.oversight ? (
				<p className="rounded-2xl bg-hc-sun/20 p-3 text-sm">
					This group includes students, so its leaders share the prayer requests
					here. You can tap &ldquo;I prayed&rdquo;.
				</p>
			) : null}
			<section className={card} aria-labelledby="prayer-open">
				<h2 id="prayer-open" className="font-bold font-heading text-lg">
					Praying for
				</h2>
				{prayer.open.length === 0 ? (
					<p className="text-muted-foreground text-sm">
						No prayer requests right now.
					</p>
				) : (
					<ul className="flex flex-col divide-y divide-border">
						{prayer.open.map((r) => (
							<PrayerItem
								key={r.id}
								r={r}
								timezone={timezone}
								canPray={access.react}
							/>
						))}
					</ul>
				)}
			</section>
			{prayer.answered.length ? (
				<section className={card} aria-labelledby="prayer-answered">
					<h2
						id="prayer-answered"
						className="flex items-center gap-2 font-bold font-heading text-lg"
					>
						<Sparkles className="size-5 text-hc-sun" aria-hidden /> Answered
					</h2>
					<ul className="flex flex-col divide-y divide-border">
						{prayer.answered.map((r) => (
							<PrayerItem
								key={r.id}
								r={r}
								timezone={timezone}
								canPray={false}
							/>
						))}
					</ul>
				</section>
			) : null}
		</div>
	);
}

function PrayerItem({
	r,
	timezone,
	canPray,
}: {
	r: GroupPrayerRow;
	timezone: string;
	canPray: boolean;
}) {
	return (
		<li className="flex flex-col gap-2 py-3">
			<span className="text-muted-foreground text-xs">
				{r.mine ? "You" : r.authorName} ·{" "}
				{formatInCampusTz(r.createdAt, timezone, "date")}
			</span>
			<p className="whitespace-pre-wrap break-words">{r.body}</p>
			{r.answeredAt ? (
				<p className="rounded-xl bg-hc-sun/15 p-2 text-sm">
					<span className="font-semibold">Answered</span>
					{r.answerNote ? ` — ${r.answerNote}` : ""}
				</p>
			) : null}
			<div className="flex flex-wrap items-center gap-2">
				{canPray ? (
					<form action={markPrayedFormAction}>
						<input type="hidden" name="requestId" value={r.id} />
						<Button
							type="submit"
							size="sm"
							variant={r.prayedByMe ? "default" : "outline"}
							aria-pressed={r.prayedByMe}
						>
							<HandHeart className="size-4" aria-hidden />
							{r.prayedByMe ? "You prayed" : "I prayed"}
						</Button>
					</form>
				) : null}
				<span className="text-muted-foreground text-sm">
					{r.prayedCount
						? `${r.prayedCount} ${r.prayedCount === 1 ? "person" : "people"} prayed`
						: ""}
				</span>
			</div>
			{r.canChange ? (
				<details className="text-sm">
					<summary className="cursor-pointer text-muted-foreground">
						More
					</summary>
					<div className="flex flex-col gap-2 pt-2">
						{r.answeredAt ? (
							<form action={answerPrayerFormAction}>
								<input type="hidden" name="requestId" value={r.id} />
								<input type="hidden" name="answered" value="false" />
								<Button type="submit" size="sm" variant="outline">
									Move back to Praying for
								</Button>
							</form>
						) : (
							<form
								action={answerPrayerFormAction}
								className="flex flex-col gap-2"
							>
								<input type="hidden" name="requestId" value={r.id} />
								<label className="flex flex-col gap-1">
									<span>How was it answered? (optional)</span>
									<input
										name="note"
										maxLength={MAX_ANSWER_NOTE}
										className="h-11 rounded-xl border border-input bg-transparent px-2"
									/>
								</label>
								<div>
									<Button type="submit" size="sm">
										Mark answered
									</Button>
								</div>
							</form>
						)}
						<form action={removePrayerFormAction}>
							<input type="hidden" name="requestId" value={r.id} />
							<Button type="submit" size="sm" variant="outline">
								Remove
							</Button>
						</form>
					</div>
				</details>
			) : null}
		</li>
	);
}
