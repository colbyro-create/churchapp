"use client";
import { CalendarDays, MonitorSmartphone, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const SOON = ["Label designs", "Allergy notes", "Parent pre-check"];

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
	const items = [
		{
			href: base,
			label: "Dates & counts",
			icon: CalendarDays,
			on: !path.startsWith(`${base}/settings`),
		},
		...(canManage
			? [
					{
						href: `${base}/settings`,
						label: "Settings",
						icon: Settings,
						on: path.startsWith(`${base}/settings`),
					},
				]
			: []),
	];
	return (
		<nav aria-label="Event" className="flex gap-1 overflow-x-auto md:flex-col">
			{items.map((i) => (
				<Link
					key={i.href}
					href={i.href}
					aria-current={i.on ? "page" : undefined}
					className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm ${i.on ? "bg-hc-teal/15 font-semibold" : "hover:bg-muted"}`}
				>
					<i.icon className="size-4" aria-hidden="true" />
					{i.label}
				</Link>
			))}
			<p className="mt-3 hidden px-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide md:block">
				Kids check-in
			</p>
			{canRun ? (
				<Link
					href={`/station/${id}`}
					className="flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-muted"
				>
					<MonitorSmartphone className="size-4" aria-hidden="true" />
					Check-in station
				</Link>
			) : null}
			{canManage ? (
				<Link
					href={`${base}/settings#rooms`}
					className="hidden shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-muted md:flex"
				>
					Rooms
				</Link>
			) : null}
			{SOON.map((s) => (
				<span
					key={s}
					className="hidden items-center justify-between px-3 py-1.5 text-muted-foreground text-sm md:flex"
				>
					{s}
					<span className="rounded-full bg-muted px-1.5 text-[10px]">Soon</span>
				</span>
			))}
		</nav>
	);
}
