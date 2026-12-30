// A group in the leader app (docs/07 § 38): header + left-hand tabs like
// Members, Chat, Events, Resources, Settings and Reports.

import {
	Check,
	ChevronDown,
	ExternalLink,
	Eye,
	EyeOff,
	Link2,
	QrCode,
	Settings,
	Users,
	X,
	Zap,
} from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Menu } from "@/components/menu";
import { menuButton, menuItem } from "@/components/menu-item";
import { PAGE_TITLE } from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrl } from "@/lib/storage/image-url";
import { isChurchWideGroup } from "@/modules/groups/chat-queries";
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
	// Heart City Prayer isn't a group: it has its own page (docs/07 § 160).
	if (await isChurchWideGroup(id)) redirect("/groups/prayer");
	const user = await getCurrentUser();
	const g = await loadLeaderGroup(user, id);
	if (!g) notFound();
	const imageUrl = await signedImageUrl(g.imageKey);
	const base = `/groups/${g.id}`;
	const tabs: GroupTab[] = [
		{ href: base, label: "Members", badge: g.memberCount },
		{ href: `${base}/chat`, label: "Chat" },
		{ href: `${base}/prayer`, label: "Prayer" },
		{ href: `${base}/events`, label: "Events" },
		{ href: `${base}/resources`, label: "Resources" },
		...(g.canEdit ? [{ href: `${base}/settings`, label: "Settings" }] : []),
		...(g.canLead
			? [
					{ href: `${base}/automations`, label: "Automations" },
					...(g.visibility !== "private"
						? [{ href: `${base}/qr`, label: "Invite" }]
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
		<div className="flex w-full flex-col gap-5">
			{can(user, "group.view") ? (
				<BackLink href="/groups">Groups</BackLink>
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
					<span className="flex size-16 items-center justify-center rounded-2xl bg-hc-teal/15 text-hc-teal-dark">
						<Users className="size-7" aria-hidden />
					</span>
				)}
				<div className="min-w-0 flex-1">
					<h1 className={PAGE_TITLE}>{g.name}</h1>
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
				<div className="flex flex-wrap items-center gap-2">
					{g.visibility !== "private" ? (
						<Link
							href={`/my/groups/${g.id}`}
							className="flex h-11 items-center gap-1.5 rounded-full border border-border px-4 text-base hover:bg-accent"
						>
							<ExternalLink className="size-4" aria-hidden />
							View in members app
						</Link>
					) : null}
					{g.canEdit || g.canLead ? (
						<Menu
							label={
								<>
									Actions <ChevronDown className="size-4" aria-hidden />
								</>
							}
							summaryClassName={menuButton}
						>
							{g.canEdit ? (
								<Link href={`${base}/settings`} className={menuItem}>
									<Settings className="size-4" aria-hidden /> Settings
								</Link>
							) : null}
							{g.canEdit ? (
								<Link href={`${base}?add=1#add`} className={menuItem}>
									<Users className="size-4" aria-hidden /> Add member
								</Link>
							) : null}
							{g.canLead ? (
								<Link href={`${base}/automations`} className={menuItem}>
									<Zap className="size-4" aria-hidden /> Automations
								</Link>
							) : null}
							{g.canLead && g.visibility !== "private" ? (
								<Link href={`${base}/qr`} className={menuItem}>
									<QrCode className="size-4" aria-hidden /> Invite link & QR
									code
								</Link>
							) : null}
							{g.canManage ? (
								<Link
									href={`${base}/settings#delete`}
									className={`${menuItem} text-destructive`}
								>
									<X className="size-4" aria-hidden /> Delete group
								</Link>
							) : null}
						</Menu>
					) : null}
				</div>
			</header>
			<div className="flex flex-col gap-5 md:flex-row md:items-start">
				<GroupTabs tabs={tabs} />
				<div className="min-w-0 flex-1">{children}</div>
			</div>
		</div>
	);
}
