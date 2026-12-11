// Group cards for the members app (docs/07 § 37). With a picture: the
// picture on top. Without one: the plain card — a coral band and an icon
// square, like events without a picture.

import { Users } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/modules/congregation/components/ui";
import type { FinderGroup, MyGroupStatus } from "../queries";

export function StatusBadge({ status }: { status: MyGroupStatus }) {
	if (status === "leader") return <Badge tone="teal">You lead</Badge>;
	if (status === "member") return <Badge tone="teal">You&apos;re in</Badge>;
	if (status === "pending") return <Badge tone="sun">Asked to join</Badge>;
	return null;
}

export function MemberGroupCard({
	group: g,
	imageUrl,
}: {
	group: FinderGroup;
	imageUrl: string | null | undefined;
}) {
	const meta = [g.scheduleText, g.location].filter(Boolean).join(" · ");
	return (
		<Link
			href={`/my/groups/${g.id}`}
			className="hc-card flex h-full flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg"
		>
			{imageUrl ? (
				// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
				<img
					src={imageUrl}
					alt=""
					className="aspect-video w-full object-cover"
				/>
			) : (
				<span aria-hidden="true" className="h-1.5 bg-hc-coral" />
			)}
			<span className="flex flex-1 gap-3 p-3">
				{imageUrl ? null : (
					<span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-hc-coral/15 text-[#b5452d]">
						<Users className="size-5.5" aria-hidden="true" />
					</span>
				)}
				<span className="flex min-w-0 flex-1 flex-col gap-0.5">
					<span className="line-clamp-2 font-bold font-heading leading-snug">
						{g.name}
					</span>
					{meta ? (
						<span className="line-clamp-2 text-muted-foreground text-xs">
							{meta}
						</span>
					) : null}
					{g.myStatus ? (
						<span className="mt-auto pt-1">
							<StatusBadge status={g.myStatus} />
						</span>
					) : !g.enrollment.open ? (
						<span className="mt-auto pt-1">
							<Badge tone="muted">Full for now</Badge>
						</span>
					) : null}
				</span>
			</span>
		</Link>
	);
}
