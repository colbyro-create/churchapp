// A group in the leader app (docs/07 § 38): header + left-hand tabs like
// Members, Chat, Events, Resources, Settings and Reports.

import {
	Check,
	ExternalLink,
	Eye,
	EyeOff,
	Link2,
	Users,
	X,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrl } from "@/lib/storage/image-url";
import {
	type GroupTab,
	GroupTabs,
} from "@/modules/groups/components/group-tabs";
import { loadLeaderGroup } from "@/modules/groups/queries";

export default async function GroupLayout({
	params,
	children,
}: {
	params: Promise<{ id: string }>;
	children: React.ReactNode;
}) {
	const { id } = await params;
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g) notFound();
	const imageUrl = await signedImageUrl(g.imageKey);
	const base = `/groups/${g.id}`;
	const tabs: GroupTab[] = [
		{ href: base, label: "Members", badge: g.memberCount },
		{ href: `${base}/chat`, label: "Chat" },
		{ href: `${base}/events`, label: "Events" },
		{ href: `${base}/resources`, label: "Resources" },
		...(g.canEdit ? [{ href: `${base}/settings`, label: "Settings" }] : []),
		...(g.canLead
			? [
					{ href: `${base}/automations`, label: "Automations" },
					...(g.visibility !== "private"
						? [{ href: `${base}/qr`, label: "QR code" }]
						: []),
				]
			: []),
		{ href: `${base}/overview`, label: "Overview", section: "reports" },
		{ href: `${base}/attendance`, label: "Attendance", section: "reports" },
	];
	const Vis = { public: Eye, link: Link2, private: EyeOff }[g.visibility];
	const visLabel = { public: "Public", link: "Link only", private: "Private" }[
		g.visibility
	];

	return (
		<div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
			{can(user, "group.view") ? (
				<Link
					href="/groups"
					className="text-muted-foreground text-sm hover:underline"
				>
					← Groups
				</Link>
			) : null}
			<header className="flex flex-wrap items-center gap-4">
				{imageUrl ? (
					// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
					<img
						src={imageUrl}
						alt=""
						className="aspect-video w-36 rounded-2xl object-cover sm:w-44"
					/>
				) : (
					<span className="flex size-16 items-center justify-center rounded-2xl bg-hc-coral/20 text-hc-coral">
						<Users className="size-7" aria-hidden />
					</span>
				)}
				<div className="min-w-0 flex-1">
					<h1 className="font-extrabold font-heading text-2xl leading-tight">
						{g.name}
					</h1>
					{g.scheduleText ? (
						<p className="text-muted-foreground text-sm">{g.scheduleText}</p>
					) : null}
					<div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
						{g.typeName ? (
							<span className="rounded-md bg-muted px-2 py-0.5 font-medium">
								{g.typeName}
							</span>
						) : null}
						<span className="flex items-center gap-1 text-muted-foreground">
							<Vis className="size-3.5" aria-hidden /> {visLabel}
						</span>
						<span className="flex items-center gap-1 text-muted-foreground">
							{g.enrollment.open ? (
								<>
									<Check className="size-3.5" aria-hidden /> Accepting members
								</>
							) : (
								<>
									<X className="size-3.5" aria-hidden /> Not taking new people
								</>
							)}
						</span>
					</div>
				</div>
				{g.visibility !== "private" ? (
					<Link
						href={`/my/groups/${g.id}`}
						className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-sm hover:bg-accent"
					>
						<ExternalLink className="size-4" aria-hidden />
						View in members app
					</Link>
				) : null}
			</header>
			<div className="flex flex-col gap-5 md:flex-row md:items-start">
				<GroupTabs tabs={tabs} />
				<div className="min-w-0 flex-1">{children}</div>
			</div>
		</div>
	);
}
