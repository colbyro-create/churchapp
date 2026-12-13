"use client";
// Tabs across the top of one check-in event (docs/07 § 72): kept to the
// three things people do there.
import { CalendarDays, MonitorSmartphone, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { bigTab, bigTabsRow } from "@/components/big-tabs";

export function EventNav({
	id,
	canManage,
	canRun = false,
}: {
	id: string;
	canManage: boolean;
	canRun?: boolean;
}) {
	const path = usePathname();
	const base = `/checkins/${id}`;
	const onSettings = path.startsWith(`${base}/settings`);
	const items = [
		{
			href: base,
			label: "Dates",
			icon: CalendarDays,
			on: !onSettings,
		},
		...(canManage
			? [
					{
						href: `${base}/settings`,
						label: "Settings",
						icon: Settings,
						on: onSettings,
					},
				]
			: []),
		...(canRun
			? [
					{
						href: `/station/${id}`,
						label: "Kids station",
						icon: MonitorSmartphone,
						on: false,
					},
				]
			: []),
	];
	return (
		<nav aria-label="Event" className={bigTabsRow}>
			{items.map((i) => (
				<Link
					key={i.href}
					href={i.href}
					aria-current={i.on ? "page" : undefined}
					className={bigTab(i.on)}
				>
					<i.icon className="size-5" aria-hidden="true" />
					{i.label}
				</Link>
			))}
		</nav>
	);
}
