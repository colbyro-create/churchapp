// Members app Groups page cards (docs/07 § 89, "Option B").
// - MyGroupCard: big swipe card — picture (or a brand gradient), a chip on
//   top (coral for the leader's update or a cancelled meeting, calm for
//   the next meeting), and the last chat message underneath.
// - JoinGroupCard: picture card, two across, with a Join pill.
// - GroupArt: the picture or the gradient, shared with the group page hero.

import { Megaphone, MessageCircle, Users } from "lucide-react";
import Link from "next/link";
import type { GroupHighlight } from "../highlight-queries";
import type { FinderGroup } from "../queries";
import { timeAgo } from "../update-rules";

const GRADIENTS = [
	"from-hc-teal to-hc-deep",
	"from-hc-coral to-hc-deep",
	"from-hc-sage to-hc-deep",
	"from-hc-plum to-hc-deep",
];

/** A steady gradient per group (same group, same colors). */
export function gradientFor(id: string): string {
	let h = 0;
	for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
	return GRADIENTS[h % GRADIENTS.length] ?? GRADIENTS[0];
}

export function GroupArt({
	id,
	imageUrl,
	className = "",
}: {
	id: string;
	imageUrl: string | null | undefined;
	className?: string;
}) {
	return imageUrl ? (
		// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
		<img src={imageUrl} alt="" className={`object-cover ${className}`} />
	) : (
		<span
			aria-hidden="true"
			className={`relative block overflow-hidden bg-gradient-to-br ${gradientFor(id)} ${className}`}
		>
			<Users className="-right-4 -bottom-6 absolute size-32 text-white/10" />
		</span>
	);
}

function meetingWhen(d: Date, timezone: string): string {
	const day = d.toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
		timeZone: timezone,
	});
	const time = d
		.toLocaleTimeString("en-US", {
			hour: "numeric",
			minute: "2-digit",
			timeZone: timezone,
		})
		.replace(":00", "");
	return `${day} · ${time}`;
}

const CHIP =
	"inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 font-bold text-xs shadow";

function TopChip({
	group: g,
	highlight: h,
	timezone,
}: {
	group: FinderGroup;
	highlight: GroupHighlight | undefined;
	timezone: string;
}) {
	if (g.myStatus === "pending") {
		return (
			<span className={`${CHIP} bg-hc-sun text-hc-deep`}>Asked to join</span>
		);
	}
	if (h?.update) {
		return (
			<span className={`${CHIP} bg-hc-coral text-white`}>
				<Megaphone className="size-3.5 shrink-0" aria-hidden />
				<span className="truncate">{h.update.text}</span>
			</span>
		);
	}
	if (h?.nextMeeting?.canceled) {
		return (
			<span className={`${CHIP} bg-hc-coral text-white`}>
				<span className="truncate">
					Cancelled · {meetingWhen(h.nextMeeting.startsAt, timezone)}
				</span>
			</span>
		);
	}
	if (h?.nextMeeting) {
		return (
			<span className={`${CHIP} bg-white/90 text-hc-deep`}>
				<span className="truncate">
					Next · {meetingWhen(h.nextMeeting.startsAt, timezone)}
				</span>
			</span>
		);
	}
	return null;
}

export function MyGroupCard({
	group: g,
	imageUrl,
	highlight: h,
	timezone,
	now,
}: {
	group: FinderGroup;
	imageUrl: string | null | undefined;
	highlight: GroupHighlight | undefined;
	timezone: string;
	now: Date;
}) {
	const meta = [g.scheduleText, g.location].filter(Boolean).join(" · ");
	const m = h?.lastMessage;
	return (
		<Link
			href={`/my/groups/${g.id}`}
			className="hc-card flex h-full flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg"
		>
			<span className="relative block">
				<GroupArt id={g.id} imageUrl={imageUrl} className="h-44 w-full" />
				<span
					aria-hidden="true"
					className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"
				/>
				<span className="absolute inset-x-3 top-3 flex">
					<TopChip group={g} highlight={h} timezone={timezone} />
				</span>
				<span className="absolute inset-x-4 bottom-3 text-white">
					{g.myStatus === "leader" ? (
						<span className="mb-1 inline-block rounded-full bg-white/20 px-2 py-0.5 font-bold text-[0.7rem] uppercase tracking-wider">
							You lead
						</span>
					) : null}
					<span className="line-clamp-2 block font-extrabold font-heading text-xl leading-tight">
						{g.name}
					</span>
					{meta ? (
						<span className="line-clamp-1 block text-sm text-white/85">
							{meta}
						</span>
					) : null}
				</span>
			</span>
			<span className="flex flex-1 items-center gap-3 px-4 py-3 text-sm">
				<MessageCircle
					className="size-4 shrink-0 text-hc-accent"
					aria-hidden="true"
				/>
				{g.myStatus === "pending" ? (
					<span className="text-muted-foreground">
						A leader will let you in soon.
					</span>
				) : m ? (
					<span className="flex min-w-0 flex-1 items-baseline gap-2">
						<span className="min-w-0 flex-1 truncate">
							<span className="font-semibold">
								{m.mine ? "You" : m.authorName.split(" ")[0]}:
							</span>{" "}
							<span className="text-muted-foreground">{m.body}</span>
						</span>
						<span className="shrink-0 text-muted-foreground text-xs">
							{timeAgo(m.createdAt, now)}
						</span>
					</span>
				) : (
					<span className="text-muted-foreground">
						No messages yet &mdash; say hi!
					</span>
				)}
			</span>
		</Link>
	);
}

export function JoinGroupCard({
	group: g,
	imageUrl,
	sessionChip,
}: {
	group: FinderGroup;
	imageUrl: string | null | undefined;
	/** "Winter Groups" / "Not meeting this session" (docs/07 § 141). */
	sessionChip?: { label: string; muted?: boolean } | null;
}) {
	const open = g.enrollment.open;
	const ask = open && g.enrollment.mode === "request";
	return (
		<Link
			href={`/my/groups/${g.id}`}
			className="hc-card flex h-full flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg"
		>
			<GroupArt id={g.id} imageUrl={imageUrl} className="aspect-[4/3] w-full" />
			<span className="flex flex-1 flex-col gap-1 p-3">
				{g.typeName ? (
					<span className="font-bold font-heading text-[#b5452d] text-[0.7rem] uppercase tracking-widest dark:text-hc-coral">
						{g.typeName}
					</span>
				) : null}
				<span className="line-clamp-2 font-bold font-heading leading-snug">
					{g.name}
				</span>
				{sessionChip ? (
					<span
						className={`w-fit rounded-full px-2 py-0.5 font-semibold text-[0.7rem] ${sessionChip.muted ? "bg-muted text-muted-foreground" : "bg-hc-teal/15 text-hc-accent"}`}
					>
						{sessionChip.label}
					</span>
				) : null}
				{g.scheduleText ? (
					<span className="line-clamp-2 text-muted-foreground text-xs">
						{g.scheduleText}
					</span>
				) : null}
				<span className="mt-auto pt-2">
					<span
						className={`inline-flex h-10 items-center rounded-full px-4 font-bold font-heading text-sm ${open ? "bg-hc-teal-dark text-white" : "bg-muted text-muted-foreground"}`}
					>
						{!open ? "Full for now" : ask ? "Ask to join" : "Join"}
					</span>
				</span>
			</span>
		</Link>
	);
}
