"use client";

// Congregation app menu (docs/07 § 36): a round Menu button in the header
// opens a full-screen menu like heartcitychurch.net's — big links to every
// part of the app, then profile, family, Watch live, directions, the
// website and sign out. The slim bottom bar keeps the five main tabs one tap
// away; this holds everything else.

import {
	ArrowLeftRight,
	ArrowUpRight,
	KeyRound,
	LogOut,
	MapPin,
	Menu,
	MonitorPlay,
	ShieldCheck,
	UserRound,
	UsersRound,
	X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { HcMark } from "@/components/brand/hc-mark";
import { signOutAction } from "@/modules/auth/actions";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { YOUTUBE } from "@/modules/media/links";
import { isCongregationTabActive } from "./nav-config";
import type { ShellUser } from "./shell-header";

const BIG_LINKS = [
	{ href: "/my", label: "Home" },
	{ href: "/my/giving", label: "Giving" },
	{ href: "/my/media", label: "Media" },
	{ href: "/my/events", label: "Events" },
	{ href: "/my/serving", label: "Serving" },
	{ href: "/my/groups", label: "Groups" },
] as const;

const DIRECTIONS = `https://maps.apple.com/?q=${encodeURIComponent(`${CHURCH_INFO.address}, TX`)}`;

export function CongregationMenu({ user }: { user: ShellUser }) {
	const pathname = usePathname();
	const [open, setOpen] = useState(false);
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);

	// Close after navigating.
	const [lastPath, setLastPath] = useState(pathname);
	if (pathname !== lastPath) {
		setLastPath(pathname);
		setOpen(false);
	}

	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
		document.addEventListener("keydown", onKey);
		const overflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		return () => {
			document.removeEventListener("keydown", onKey);
			document.body.style.overflow = overflow;
		};
	}, [open]);

	const inGroups = pathname.startsWith("/my/groups");
	const active = (href: string) => {
		if (href === "/my/groups") return inGroups;
		if (href === "/my/events" && inGroups) return false;
		return isCongregationTabActive(href, pathname);
	};

	const sheet = (
		<div
			role="dialog"
			aria-modal="true"
			aria-label="Menu"
			className="hc-warm fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background text-foreground"
		>
			<div className="mx-auto flex w-full max-w-3xl items-center gap-2.5 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 sm:px-6">
				<HcMark className="h-6 w-auto text-hc-teal" title="" />
				<span className="font-extrabold font-heading text-base tracking-tight">
					Heart City Church
				</span>
				<button
					type="button"
					onClick={() => setOpen(false)}
					aria-label="Close menu"
					className="ml-auto flex size-11 items-center justify-center rounded-full bg-hc-deep text-white shadow-md"
				>
					<X className="size-5" aria-hidden="true" />
				</button>
			</div>

			<nav
				aria-label="Menu"
				className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 pt-4 pb-10 sm:px-6"
			>
				<ul className="flex flex-col">
					{BIG_LINKS.map(({ href, label }) => {
						const on = active(href);
						return (
							<li key={href}>
								<Link
									href={href}
									aria-current={on ? "page" : undefined}
									className={`group flex items-center gap-3 py-2 font-extrabold font-heading text-4xl tracking-tight transition-colors ${
										on ? "text-hc-coral" : "hover:text-hc-teal-dark"
									}`}
								>
									{label}
									<span
										aria-hidden="true"
										className={`size-2.5 rounded-full bg-hc-coral transition ${on ? "opacity-100" : "opacity-0 group-hover:opacity-60"}`}
									/>
								</Link>
							</li>
						);
					})}
				</ul>

				<div className="grid grid-cols-2 gap-2.5 text-sm">
					<Pill href="/my/profile" icon={UserRound}>
						My profile
					</Pill>
					<Pill href="/my/family" icon={UsersRound}>
						My family
					</Pill>
					<Pill href={YOUTUBE.liveUrl} icon={MonitorPlay} external>
						Watch live
					</Pill>
					<Pill href={DIRECTIONS} icon={MapPin} external>
						Directions
					</Pill>
					<Pill
						href={`https://${CHURCH_INFO.website}`}
						icon={ArrowUpRight}
						external
					>
						Our website
					</Pill>
					{user.role !== "member" ? (
						<Pill href="/" icon={ArrowLeftRight}>
							Leader app
						</Pill>
					) : null}
					{user.canSignOut ? (
						<Pill href="/account/password" icon={KeyRound}>
							Password
						</Pill>
					) : null}
					{user.canSignOut && user.showTwoStep ? (
						<Pill href="/account/two-step" icon={ShieldCheck}>
							Two-step
						</Pill>
					) : null}
				</div>

				<div className="mt-auto flex items-center gap-3 rounded-2xl bg-card p-3 shadow-sm">
					<span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-hc-teal font-semibold text-white">
						{user.initials}
					</span>
					<span className="min-w-0 flex-1">
						<span className="block truncate font-semibold">{user.name}</span>
						<span className="block truncate text-muted-foreground text-xs">
							{user.email}
						</span>
					</span>
					{user.canSignOut ? (
						<form action={signOutAction}>
							<button
								type="submit"
								className="flex h-10 items-center gap-1.5 rounded-full border px-4 font-medium text-sm hover:bg-muted"
							>
								<LogOut className="size-4" aria-hidden="true" />
								Sign out
							</button>
						</form>
					) : null}
				</div>
			</nav>
		</div>
	);

	return (
		<>
			<button
				type="button"
				onClick={() => setOpen(true)}
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-label="Open menu"
				className="flex items-center gap-2 rounded-full border bg-card py-1 pr-1 pl-3.5 font-bold font-heading text-sm shadow-sm transition-colors hover:bg-accent"
			>
				<Menu className="size-4.5" aria-hidden="true" />
				Menu
				<span className="flex size-8 items-center justify-center rounded-full bg-hc-teal font-semibold text-white text-xs">
					{user.initials}
				</span>
			</button>
			{open && mounted ? createPortal(sheet, document.body) : null}
		</>
	);
}

function Pill({
	href,
	icon: Icon,
	external,
	children,
}: {
	href: string;
	icon: typeof Menu;
	external?: boolean;
	children: React.ReactNode;
}) {
	const cls =
		"flex h-12 items-center gap-2.5 rounded-full bg-card px-4 font-semibold shadow-sm ring-1 ring-border transition hover:bg-accent";
	const body = (
		<>
			<Icon className="size-4 shrink-0 text-hc-teal-dark" aria-hidden="true" />
			<span className="truncate">{children}</span>
		</>
	);
	return external ? (
		<a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
			{body}
		</a>
	) : (
		<Link href={href} className={cls}>
			{body}
		</Link>
	);
}
