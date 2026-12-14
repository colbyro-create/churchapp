import {
	Bell,
	History,
	Image as ImageIcon,
	MapPin,
	ShieldCheck,
} from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

const SECTIONS = [
	{
		href: "/admin/users",
		title: "Users & roles",
		body: "See who has an account and change their role (admin, leader, member).",
		icon: ShieldCheck,
	},
	{
		href: "/admin/audit",
		title: "Audit log",
		body: "A permanent record of sensitive changes — who did what, and when.",
		icon: History,
	},
	{
		href: "/admin/campuses",
		title: "Location",
		body: "Church location name and time zone.",
		icon: MapPin,
	},
	{
		href: "/admin/notifications",
		title: "Notifications",
		body: "Switch on app notifications (one-time setup) and see how many devices use them.",
		icon: Bell,
	},
	{
		href: "/admin/home",
		title: "Home picture",
		body: "The photo or silent video behind the Sunday card in the members app.",
		icon: ImageIcon,
	},
];

export default function AdminIndexPage() {
	return (
		<main className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			{SECTIONS.map(({ href, title, body, icon: Icon }) => (
				<Link
					key={href}
					href={href}
					className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-5 hover:border-primary"
				>
					<span className="grid size-9 place-items-center rounded-xl bg-primary/15 text-primary">
						<Icon className="size-5" aria-hidden />
					</span>
					<span className="font-heading font-semibold">{title}</span>
					<span className="text-muted-foreground text-sm">{body}</span>
				</Link>
			))}
		</main>
	);
}
