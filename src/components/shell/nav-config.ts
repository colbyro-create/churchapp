import {
	Bell,
	CalendarDays,
	HandHeart,
	Heart,
	House,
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
import type { ComponentType } from "react";
import {
	GivingIcon,
	GroupsIcon,
	ServingIcon,
} from "@/components/brand/tab-icons";

export type NavItem = {
	href: string;
	label: string;
	icon: LucideIcon | typeof GroupsIcon;
};

/**
 * Leader app sections (side menu, phone bar, Home launchpad; docs/07 § 117), in order.
 * `key` matches MODULE_TILES / allowedModules; `match` = paths that light it.
 */
export const SECTIONS: {
	key: string;
	label: string;
	href: string;
	icon: LucideIcon;
	match: string[];
	/** Icon chip colors (side menu, Home launchpad, phone More sheet). */
	chip: string;
	/** One line under the name on a Home launchpad tile. */
	blurb: string;
}[] = [
	{
		key: "calendar",
		label: "Calendar",
		href: "/calendar",
		icon: CalendarDays,
		match: ["/calendar"],
		chip: "bg-hc-teal text-hc-deep",
		blurb: "Events, rooms and approvals",
	},
	{
		key: "people",
		label: "People",
		href: "/people/overview",
		icon: Users,
		match: ["/people", "/households"],
		chip: "bg-hc-coral text-hc-deep",
		blurb: "Profiles, lists and forms",
	},
	{
		key: "services",
		label: "Services",
		href: "/services",
		icon: Music,
		match: ["/services"],
		chip: "bg-hc-sun text-hc-deep",
		blurb: "Plans, teams and sermons",
	},
	{
		key: "groups",
		label: "Groups",
		href: "/groups",
		icon: UsersRound,
		match: ["/groups"],
		chip: "bg-hc-sage text-white",
		blurb: "Small groups and classes",
	},
	{
		key: "check-ins",
		label: "Check-ins",
		href: "/checkins",
		icon: QrCode,
		match: ["/checkins", "/attendance"],
		chip: "bg-hc-plum text-white",
		blurb: "Kids check-in and headcounts",
	},
	{
		key: "registrations",
		label: "Registrations",
		href: "/registrations",
		icon: Ticket,
		match: ["/registrations"],
		chip: "bg-hc-sand text-hc-deep",
		blurb: "Sign-ups for events",
	},
	{
		key: "news",
		label: "News",
		href: "/announcements",
		icon: Megaphone,
		match: ["/announcements"],
		chip: "bg-hc-teal-dark text-white",
		blurb: "Announcements and messages",
	},
	{
		key: "account",
		label: "Settings",
		href: "/admin",
		icon: Settings,
		match: ["/admin"],
		chip: "bg-slate-300 text-hc-deep",
		blurb: "Users, invites, Home picture",
	},
];

export function activeSection(pathname: string): string | null {
	for (const s of SECTIONS)
		if (s.match.some((m) => pathname === m || pathname.startsWith(`${m}/`)))
			return s.key;
	return null;
}

export type ModuleTile = {
	key: string;
	label: string;
	description: string;
	icon: LucideIcon;
	/** Tailwind classes for the rounded-square icon chip. */
	chip: string;
	href?: string;
};

/** Browse → module tiles (no Giving: that stays in Planning Center). Tiles without href show "Coming soon". */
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
		href: "/checkins",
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
		href: "/people/overview",
	},
	{
		key: "news",
		label: "News & pages",
		description: "Announcements, pages and page views",
		icon: Megaphone,
		chip: "bg-hc-teal-dark text-white",
		href: "/announcements",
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
	icon: ComponentType<{ className?: string; "aria-hidden"?: "true" | boolean }>;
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
		icon: GroupsIcon,
		chip: "bg-hc-coral text-hc-deep",
	},
	{
		prefix: "/my/news",
		title: "News",
		icon: Megaphone,
		chip: "bg-hc-teal-dark text-white",
	},
	{
		prefix: "/my/prayer",
		title: "Prayer",
		icon: HandHeart,
		chip: "bg-hc-sun text-hc-deep",
	},
	{
		prefix: "/my/giving",
		title: "Giving",
		icon: GivingIcon,
		chip: "bg-hc-sun text-hc-deep",
	},
	{
		prefix: "/my/media",
		title: "Sermons",
		icon: MonitorPlay,
		chip: "bg-hc-coral text-hc-deep",
	},
	{
		prefix: "/my/serving",
		title: "Serving",
		icon: ServingIcon,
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
		prefix: "/prayer",
		title: "Prayer requests",
		icon: HandHeart,
		chip: "bg-hc-plum text-white",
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
		prefix: "/announcements",
		title: "News & pages",
		icon: Megaphone,
		chip: "bg-hc-teal-dark text-white",
	},
	{
		prefix: "/registrations",
		title: "Registrations",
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
		title: "Home",
		icon: House,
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

/** Members app bottom bar (docs/07 § 49). Events, sign-ups, sermons and
 * prayer open from Home, so Home stays lit on those pages. */
export const CONGREGATION_NAV: NavItem[] = [
	{ href: "/my", label: "Home", icon: House },
	{ href: "/my/groups", label: "Groups", icon: GroupsIcon },
	{ href: "/my/serving", label: "Serving", icon: ServingIcon },
	{ href: "/my/giving", label: "Giving", icon: GivingIcon },
];

const HOME_PAGES = [
	"/my/invite",
	"/my/check-in",
	"/my/events",
	"/my/signups",
	"/my/media",
	"/my/prayer",
	"/my/notifications",
];

export function isCongregationTabActive(
	href: string,
	pathname: string,
): boolean {
	if (href === "/my") {
		return pathname === "/my" || HOME_PAGES.some((p) => under(p, pathname));
	}
	return under(href, pathname);
}

/** Exact section match for the full-screen Menu's big links. */
export function isCongregationMenuActive(
	href: string,
	pathname: string,
): boolean {
	return href === "/my" ? pathname === "/my" : under(href, pathname);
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
