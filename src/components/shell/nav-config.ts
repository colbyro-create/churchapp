import {
	Bell,
	CalendarDays,
	HandCoins,
	House,
	LayoutDashboard,
	LayoutGrid,
	ListChecks,
	type LucideIcon,
	Megaphone,
	Music,
	QrCode,
	Search,
	Settings,
	Ticket,
	Users,
	UsersRound,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

/** Floating pill / bottom tab bar. */
export const PRIMARY_NAV: NavItem[] = [
	{ href: "/", label: "Home", icon: House },
	{ href: "/tasks", label: "Tasks", icon: ListChecks },
	{ href: "/notifications", label: "Notifications", icon: Bell },
	{ href: "/browse", label: "Browse", icon: LayoutGrid },
	{ href: "/search", label: "Search", icon: Search },
];

export type ModuleTile = {
	key: string;
	label: string;
	description: string;
	icon: LucideIcon;
	/** Tailwind classes for the rounded-square icon chip. */
	chip: string;
	href?: string;
};

/** Browse → 3×3 module tiles. Tiles without href show "Coming soon". */
export const MODULE_TILES: ModuleTile[] = [
	{
		key: "calendar",
		label: "Calendar",
		description: "Events, rooms and approvals",
		icon: CalendarDays,
		chip: "bg-hc-teal text-white",
		href: "/calendar",
	},
	{
		key: "check-ins",
		label: "Check-Ins",
		description: "Kids check-in and attendance",
		icon: QrCode,
		chip: "bg-hc-sun text-hc-deep",
	},
	{
		key: "giving",
		label: "Giving",
		description: "Gifts and statements via Overflow",
		icon: HandCoins,
		chip: "bg-emerald-500 text-white",
	},
	{
		key: "groups",
		label: "Groups",
		description: "Small groups and classes",
		icon: UsersRound,
		chip: "bg-violet-500 text-white",
	},
	{
		key: "people",
		label: "People",
		description: "Profiles, households and lists",
		icon: Users,
		chip: "bg-hc-coral text-white",
		href: "/people",
	},
	{
		key: "publishing",
		label: "Publishing",
		description: "Sermons, pages and announcements",
		icon: Megaphone,
		chip: "bg-sky-500 text-white",
	},
	{
		key: "registrations",
		label: "Registrations",
		description: "Sign-ups for events",
		icon: Ticket,
		chip: "bg-pink-500 text-white",
	},
	{
		key: "services",
		label: "Services",
		description: "Plans, order of service and teams",
		icon: Music,
		chip: "bg-hc-teal-dark text-white",
		href: "/services",
	},
	{
		key: "account",
		label: "Account settings",
		description: "Users, roles and audit log",
		icon: Settings,
		chip: "bg-slate-500 text-white",
		href: "/admin",
	},
];

/** Page title + icon for the header, by path prefix (longest match wins). */
export const PAGE_TITLES: {
	prefix: string;
	title: string;
	icon: LucideIcon;
}[] = [
	{ prefix: "/tasks", title: "Tasks", icon: ListChecks },
	{ prefix: "/notifications", title: "Notifications", icon: Bell },
	{ prefix: "/browse", title: "Browse", icon: LayoutGrid },
	{ prefix: "/search", title: "Search", icon: Search },
	{ prefix: "/people", title: "People", icon: Users },
	{ prefix: "/households", title: "People", icon: Users },
	{ prefix: "/services", title: "Services", icon: Music },
	{ prefix: "/calendar", title: "Calendar", icon: CalendarDays },
	{ prefix: "/admin", title: "Account settings", icon: Settings },
	{ prefix: "/", title: "My Dashboard", icon: LayoutDashboard },
];

export function titleForPath(pathname: string) {
	return (
		PAGE_TITLES.find((t) =>
			t.prefix === "/" ? pathname === "/" : pathname.startsWith(t.prefix),
		) ?? PAGE_TITLES[PAGE_TITLES.length - 1]
	);
}

export function isActive(href: string, pathname: string): boolean {
	if (href === "/") return pathname === "/";
	if (href === "/browse") {
		return [
			"/browse",
			"/people",
			"/households",
			"/services",
			"/calendar",
			"/admin",
		].some((p) => pathname.startsWith(p));
	}
	return pathname.startsWith(href);
}
