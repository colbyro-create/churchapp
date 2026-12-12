"use client";
// Tabs across the top of one check-in event (docs/07 § 72): kept to the
// three things people do there.
import { CalendarDays, MonitorSmartphone, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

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
		<nav
			aria-label="Event"
			className="flex w-full gap-1 overflow-x-auto border-b"
		>
			{items.map((i) => (
				<Link
					key={i.href}
					href={i.href}
					aria-current={i.on ? "page" : undefined}
					className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm ${
						i.on
							? "border-hc-teal font-semibold text-foreground"
							: "border-transparent text-muted-foreground hover:text-foreground"
					}`}
				>
					<i.icon className="size-4" aria-hidden="true" />
					{i.label}
				</Link>
			))}
		</nav>
	);
}
