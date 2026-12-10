import {
	Bell,
	CalendarDays,
	HandCoins,
	HandHeart,
	Heart,
	House,
	LayoutDashboard,
	LayoutGrid,
	ListChecks,
	type LucideIcon,
	Megaphone,
	MonitorPlay,
	Music,
	QrCode,
	Search,
	Settings,
	Ticket,
	UserRound,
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
		chip: "bg-hc-teal text-hc-deep",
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
		description: "Gifts and statements via Planning Center",
		icon: HandCoins,
		chip: "bg-hc-sage text-hc-deep",
	},
	{
		key: "groups",
		label: "Groups",
		description: "Small groups and classes",
		icon: UsersRound,
		chip: "bg-hc-plum text-white",
		href: "/groups",
	},
	{
		key: "people",
		label: "People",
		description: "Profiles, households and lists",
		icon: Users,
		chip: "bg-hc-coral text-hc-deep",
		href: "/people",
	},
	{
		key: "publishing",
		label: "Publishing",
		description: "Sermons, pages and announcements",
		icon: Megaphone,
		chip: "bg-hc-teal-dark text-white",
	},
	{
		key: "registrations",
		label: "Registrations",
		description: "Sign-ups for events",
		icon: Ticket,
		chip: "bg-hc-coral text-hc-deep",
		href: "/registrations",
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
		chip: "bg-hc-deep text-white ring-1 ring-white/20",
		href: "/admin",
	},
];

/** Page title + icon for the header, by path prefix (longest match wins). */
export const PAGE_TITLES: {
	prefix: string;
	title: string;
	icon: LucideIcon;
	/** Icon chip colors in the header. */
	chip: string;
}[] = [
	// Congregation app (/my) — listed first so "/my…" never falls through.
	{
		prefix: "/my/events",
		title: "Events",
		icon: CalendarDays,
		chip: "bg-hc-teal text-hc-deep",
	},
	{
		prefix: "/my/signups",
		title: "Sign up",
		icon: Ticket,
		chip: "bg-hc-coral text-hc-deep",
	},
	{
		prefix: "/my/family",
		title: "Family",
		icon: UsersRound,
		chip: "bg-hc-sun text-hc-deep",
	},
	{
		prefix: "/my/groups",
		title: "Groups",
		icon: Users,
		chip: "bg-hc-coral text-hc-deep",
	},
	{
		prefix: "/my/giving",
		title: "Giving",
		icon: HandCoins,
		chip: "bg-hc-sun text-hc-deep",
	},
	{
		prefix: "/my/media",
		title: "Media",
		icon: MonitorPlay,
		chip: "bg-hc-coral text-hc-deep",
	},
	{
		prefix: "/my/serving",
		title: "Serving",
		icon: HandHeart,
		chip: "bg-hc-teal-dark text-white",
	},
	{
		prefix: "/my/profile",
		title: "Profile",
		icon: UserRound,
		chip: "bg-hc-teal-dark text-white",
	},
	{
		prefix: "/my",
		title: "Heart City",
		icon: Heart,
		chip: "bg-hc-teal text-hc-deep",
	},
	{
		prefix: "/groups",
		title: "Groups",
		icon: Users,
		chip: "bg-hc-coral text-hc-deep",
	},
	{
		prefix: "/tasks",
		title: "Tasks",
		icon: ListChecks,
		chip: "bg-hc-sun text-hc-deep",
	},
	{
		prefix: "/notifications",
		title: "Notifications",
		icon: Bell,
		chip: "bg-hc-coral text-hc-deep",
	},
	{
		prefix: "/browse",
		title: "Browse",
		icon: LayoutGrid,
		chip: "bg-hc-teal text-hc-deep",
	},
	{
		prefix: "/search",
		title: "Search",
		icon: Search,
		chip: "bg-hc-teal text-hc-deep",
	},
	{
		prefix: "/people",
		title: "People",
		icon: Users,
		chip: "bg-hc-coral text-hc-deep",
	},
	{
		prefix: "/households",
		title: "People",
		icon: Users,
		chip: "bg-hc-coral text-hc-deep",
	},
	{
		prefix: "/services",
		title: "Services",
		icon: Music,
		chip: "bg-hc-teal-dark text-white",
	},
	{
		prefix: "/calendar",
		title: "Calendar",
		icon: CalendarDays,
		chip: "bg-hc-teal text-hc-deep",
	},
	{
		prefix: "/registrations",
		title: "Sign-ups",
		icon: Ticket,
		chip: "bg-hc-coral text-hc-deep",
	},
	{
		prefix: "/admin",
		title: "Account settings",
		icon: Settings,
		chip: "bg-hc-plum text-white",
	},
	{
		prefix: "/",
		title: "My Dashboard",
		icon: LayoutDashboard,
		chip: "bg-hc-sun text-hc-deep",
	},
];

function under(prefix: string, pathname: string): boolean {
	return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function titleForPath(pathname: string) {
	return (
		PAGE_TITLES.find((t) =>
			t.prefix === "/" ? pathname === "/" : under(t.prefix, pathname),
		) ?? PAGE_TITLES[PAGE_TITLES.length - 1]
	);
}

/**
 * Congregation app tab bar (docs/07 § 33): Home, Giving, Media, Events,
 * Serving. Profile and family live in the account menu (top right);
 * groups show on Home and Events.
 */
export const CONGREGATION_NAV: NavItem[] = [
	{ href: "/my", label: "Home", icon: House },
	{ href: "/my/giving", label: "Giving", icon: HandCoins },
	{ href: "/my/media", label: "Media", icon: MonitorPlay },
	{ href: "/my/events", label: "Events", icon: CalendarDays },
	{ href: "/my/serving", label: "Serving", icon: HandHeart },
];

export function isCongregationTabActive(
	href: string,
	pathname: string,
): boolean {
	if (href === "/my") return pathname === "/my";
	// Sign-ups and groups belong to the Events tab.
	if (href === "/my/events") {
		return ["/my/events", "/my/signups", "/my/groups"].some((p) =>
			under(p, pathname),
		);
	}
	return under(href, pathname);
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
			"/registrations",
			"/admin",
		].some((p) => pathname.startsWith(p));
	}
	return pathname.startsWith(href);
}
