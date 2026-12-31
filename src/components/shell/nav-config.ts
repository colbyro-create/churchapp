import {
	Bell,
	CalendarDays,
	CircleUserRound,
	HandHeart,
	Heart,
	House,
	LayoutGrid,
	ListChecks,
	type LucideIcon,
	Megaphone,
	MonitorPlay,
	Music,
	Presentation,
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
	KidsIcon,
	ServingIcon,
} from "@/components/brand/tab-icons";

/** Every leader section icon uses one calm teal chip: colour means
 * something (teal = go, coral = needs you, sunshine = heads-up), so the
 * section icons stay neutral (docs/07 § 123). */
export const SECTION_CHIP =
	"bg-hc-teal/15 text-hc-teal-dark dark:bg-hc-teal/20 dark:text-hc-teal";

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
		chip: SECTION_CHIP,
		blurb: "Events, rooms and approvals",
	},
	{
		key: "people",
		label: "People",
		href: "/people/overview",
		icon: CircleUserRound,
		match: ["/people", "/households"],
		chip: SECTION_CHIP,
		blurb: "Profiles, lists and forms",
	},
	{
		key: "services",
		label: "Services",
		href: "/services",
		icon: Music,
		match: ["/services"],
		chip: SECTION_CHIP,
		blurb: "Plans, teams and sermons",
	},
	{
		key: "present",
		label: "Production",
		href: "/production",
		icon: Presentation,
		match: ["/production", "/slides"],
		chip: SECTION_CHIP,
		blurb: "Lighting and presentation",
	},
	{
		key: "groups",
		label: "Groups",
		href: "/groups",
		icon: Users,
		match: ["/groups"],
		chip: SECTION_CHIP,
		blurb: "Small groups and classes",
	},
	{
		key: "check-ins",
		label: "Check-ins",
		href: "/checkins",
		icon: QrCode,
		match: ["/checkins", "/attendance"],
		chip: SECTION_CHIP,
		blurb: "Kids check-in and headcounts",
	},
	{
		key: "kids",
		label: "Kids",
		href: "/kids",
		icon: KidsIcon,
		match: ["/kids"],
		chip: SECTION_CHIP,
		blurb: "Weekly take-home lessons",
	},
	{
		key: "registrations",
		label: "Registrations",
		href: "/registrations",
		icon: Ticket,
		match: ["/registrations"],
		chip: SECTION_CHIP,
		blurb: "Sign-ups for events",
	},
	{
		key: "news",
		label: "News",
		href: "/announcements",
		icon: Megaphone,
		match: ["/announcements"],
		chip: SECTION_CHIP,
		blurb: "Announcements and messages",
	},
	{
		key: "account",
		label: "Settings",
		href: "/admin",
		icon: Settings,
		match: ["/admin"],
		chip: SECTION_CHIP,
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
		chip: SECTION_CHIP,
		href: "/calendar",
	},
	{
		key: "check-ins",
		label: "Check-Ins",
		description: "Kids check-in and attendance",
		icon: QrCode,
		chip: SECTION_CHIP,
		href: "/checkins",
	},
	{
		key: "groups",
		label: "Groups",
		description: "Small groups and classes",
		icon: Users,
		chip: SECTION_CHIP,
		href: "/groups",
	},
	{
		key: "people",
		label: "People",
		description: "Profiles, households and lists",
		icon: CircleUserRound,
		chip: SECTION_CHIP,
		href: "/people/overview",
	},
	{
		key: "kids",
		label: "Kids",
		description: "Weekly take-home lessons for parents",
		icon: KidsIcon,
		chip: SECTION_CHIP,
		href: "/kids",
	},
	{
		key: "news",
		label: "News & pages",
		description: "Announcements, pages and page views",
		icon: Megaphone,
		chip: SECTION_CHIP,
		href: "/announcements",
	},
	{
		key: "registrations",
		label: "Registrations",
		description: "Sign-ups for events",
		icon: Ticket,
		chip: SECTION_CHIP,
		href: "/registrations",
	},
	{
		key: "services",
		label: "Services",
		description: "Plans, order of service and teams",
		icon: Music,
		chip: SECTION_CHIP,
		href: "/services",
	},
	{
		key: "present",
		label: "Production",
		description: "Lighting and presentation for Sunday",
		icon: Presentation,
		chip: SECTION_CHIP,
		href: "/production",
	},
	{
		key: "account",
		label: "Account settings",
		description: "Users, roles and audit log",
		icon: Settings,
		chip: SECTION_CHIP,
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
		chip: SECTION_CHIP,
	},
	{
		prefix: "/my/signups",
		title: "Sign up",
		icon: Ticket,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/my/family",
		title: "Family",
		icon: UsersRound,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/my/groups",
		title: "Groups",
		icon: GroupsIcon,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/my/news",
		title: "News",
		icon: Megaphone,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/my/kids",
		title: "Kids",
		icon: KidsIcon,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/my/prayer",
		title: "Prayer",
		icon: HandHeart,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/my/giving",
		title: "Giving",
		icon: GivingIcon,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/my/media",
		title: "Sermons",
		icon: MonitorPlay,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/my/serving",
		title: "Serving",
		icon: ServingIcon,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/my/profile",
		title: "Profile",
		icon: UserRound,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/my",
		title: "Heart City",
		icon: Heart,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/groups",
		title: "Groups",
		icon: Users,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/tasks",
		title: "Tasks",
		icon: ListChecks,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/notifications",
		title: "Notifications",
		icon: Bell,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/browse",
		title: "Browse",
		icon: LayoutGrid,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/search",
		title: "Search",
		icon: Search,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/kids",
		title: "Kids",
		icon: KidsIcon,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/prayer",
		title: "Prayer requests",
		icon: HandHeart,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/people",
		title: "People",
		icon: CircleUserRound,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/households",
		title: "People",
		icon: CircleUserRound,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/services",
		title: "Services",
		icon: Music,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/production",
		title: "Production",
		icon: Presentation,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/slides",
		title: "Production",
		icon: Presentation,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/calendar",
		title: "Calendar",
		icon: CalendarDays,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/announcements",
		title: "News & pages",
		icon: Megaphone,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/registrations",
		title: "Registrations",
		icon: Ticket,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/admin",
		title: "Account settings",
		icon: Settings,
		chip: SECTION_CHIP,
	},
	{
		prefix: "/",
		title: "Home",
		icon: House,
		chip: SECTION_CHIP,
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
	"/my/kids",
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
