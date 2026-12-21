"use client";

import {
	ArrowLeftRight,
	Bell,
	KeyRound,
	ListChecks,
	LogOut,
	Moon,
	MoreHorizontal,
	Search,
	Settings,
	ShieldCheck,
	Sparkles,
	Sun,
	UserRound,
	UsersRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use, useEffect, useRef, useState } from "react";
import { HcMark } from "@/components/brand/hc-mark";
import { signOutAction } from "@/modules/auth/actions";
import { CongregationMenu } from "./congregation-menu";
import { titleForPath } from "./nav-config";
import { badgeLabel } from "./nav-rules";

export type ShellUser = {
	initials: string;
	name: string;
	email: string;
	role: string;
	isAdmin: boolean;
	personId: string | null;
	canSignOut: boolean;
	showTwoStep: boolean;
	/** Admins + staff: "Connect Claude" (docs/07 § 105). */
	canConnectClaude?: boolean;
};

function setTheme(theme: "light" | "dark") {
	document.documentElement.classList.toggle("dark", theme === "dark");
	// biome-ignore lint/suspicious/noDocumentCookie: tiny preference cookie, read server-side to avoid a flash.
	document.cookie = `hc-theme=${theme}; path=/; max-age=31536000; samesite=lax`;
}

function TaskCount({ count }: { count: Promise<number | null> }) {
	const n = use(count) ?? 0;
	if (!n) return null;
	return (
		<span className="absolute -top-1 -right-1 min-w-5 rounded-full bg-hc-coral px-1 text-center font-bold text-[11px] text-white leading-5">
			{badgeLabel(n)}
		</span>
	);
}

const iconButton =
	"relative flex size-11 shrink-0 items-center justify-center rounded-full border bg-card transition-colors hover:bg-accent";

export function ShellHeader({
	user,
	app,
	tasks,
}: {
	user: ShellUser;
	/** Leader app: your follow-up task count (null = no Tasks button). */
	tasks?: Promise<number | null> | null;
	/** Leader app (/) or congregation app (/my) — changes home and links. */
	app: "leader" | "congregation";
}) {
	const congregation = app === "congregation";
	const home = congregation ? "/my" : "/";
	const pathname = usePathname();
	const { title, icon: Icon, chip } = titleForPath(pathname);
	const [open, setOpen] = useState(false);
	const [dark, setDark] = useState(true);
	const menuRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		setDark(document.documentElement.classList.contains("dark"));
	}, []);

	useEffect(() => {
		if (!open) return;
		const onDown = (e: PointerEvent) => {
			if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
		};
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
		document.addEventListener("pointerdown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);

	// Close the menu after navigating.
	const [lastPath, setLastPath] = useState(pathname);
	if (pathname !== lastPath) {
		setLastPath(pathname);
		setOpen(false);
	}

	return (
		<header
			className={`hc-chrome sticky top-0 z-30 border-b backdrop-blur ${congregation ? "bg-card/90" : "bg-background/85"}`}
		>
			<div className="flex h-16 w-full items-center gap-3 px-4 sm:px-6 lg:px-8">
				{congregation ? (
					<Link
						href={home}
						aria-label="Heart City Church home"
						className="flex min-h-11 min-w-0 items-center gap-2.5"
					>
						<HcMark className="h-6 w-auto shrink-0 text-hc-teal" title="" />
						<span className="truncate font-extrabold font-heading text-base tracking-tight">
							Heart City Church
						</span>
					</Link>
				) : (
					<>
						{/* The side menu holds the logo on iPad and computer. */}
						<Link
							href={home}
							aria-label="Heart City Church home"
							className="-m-2.5 shrink-0 p-2.5 md:hidden"
						>
							<HcMark className="h-6 w-auto text-hc-teal" title="" />
						</Link>
						<span className="h-6 w-px bg-border md:hidden" aria-hidden="true" />
						<h1 className="flex min-w-0 items-center gap-2 font-bold font-heading text-lg tracking-tight sm:text-xl">
							<span
								className={`hidden size-8 shrink-0 items-center justify-center rounded-xl sm:flex ${chip}`}
							>
								<Icon className="size-4.5" aria-hidden="true" />
							</span>
							<span className="truncate">{title}</span>
						</h1>
						<div className="ml-auto flex items-center gap-2">
							<Link
								href="/search"
								aria-label="Search"
								className="hidden h-11 w-64 items-center gap-2 rounded-full border bg-card px-4 text-muted-foreground text-sm transition-colors hover:bg-accent xl:flex"
							>
								<Search className="size-4.5" aria-hidden="true" />
								Search…
							</Link>
							<Link
								href="/search"
								aria-label="Search"
								className={`${iconButton} xl:hidden`}
							>
								<Search className="size-5" aria-hidden="true" />
							</Link>
							{tasks ? (
								<Link
									href="/tasks"
									aria-label="My tasks"
									className={`${iconButton} hidden md:flex`}
								>
									<ListChecks className="size-5" aria-hidden="true" />
									<Suspense fallback={null}>
										<TaskCount count={tasks} />
									</Suspense>
								</Link>
							) : null}
							<Link
								href="/notifications"
								aria-label="Notifications"
								className={iconButton}
							>
								<Bell className="size-5" aria-hidden="true" />
							</Link>
						</div>
					</>
				)}

				{congregation ? (
					<div className="ml-auto">
						<CongregationMenu user={user} />
					</div>
				) : (
					<div ref={menuRef} className="relative">
						<button
							type="button"
							onClick={() => setOpen((v) => !v)}
							aria-haspopup="menu"
							aria-expanded={open}
							aria-label="Account menu"
							className="flex items-center gap-1.5 rounded-full border bg-card py-1 pr-2 pl-1 transition-colors hover:bg-accent"
						>
							<span className="flex size-8 items-center justify-center rounded-full bg-hc-teal font-semibold text-sm text-white">
								{user.initials}
							</span>
							<MoreHorizontal
								className="size-4 text-muted-foreground"
								aria-hidden="true"
							/>
						</button>

						{open ? (
							<div
								role="menu"
								className="absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border bg-popover p-1.5 text-sm shadow-2xl"
							>
								<div className="px-3 py-2.5">
									<p className="truncate font-semibold">{user.name}</p>
									<p className="truncate text-muted-foreground text-xs">
										{user.email}
									</p>
									<p className="mt-1 text-muted-foreground text-xs capitalize">
										{user.role}
									</p>
								</div>
								<div className="my-1 h-px bg-border" />
								{congregation ? (
									<>
										<MenuLink href="/my/profile" icon={UserRound}>
											My profile
										</MenuLink>
										<MenuLink href="/my/family" icon={UsersRound}>
											My family
										</MenuLink>
									</>
								) : user.personId ? (
									<MenuLink href={`/people/${user.personId}`} icon={UserRound}>
										My profile
									</MenuLink>
								) : null}
								{!congregation ? (
									<MenuLink href="/my" icon={ArrowLeftRight}>
										Congregation app
									</MenuLink>
								) : user.role !== "member" ? (
									<MenuLink href="/" icon={ArrowLeftRight}>
										Leader app
									</MenuLink>
								) : null}
								{user.canSignOut ? (
									<>
										<MenuLink href="/account/password" icon={KeyRound}>
											Set or change password
										</MenuLink>
										{user.showTwoStep ? (
											<MenuLink href="/account/two-step" icon={ShieldCheck}>
												Two-step verification
											</MenuLink>
										) : null}
									</>
								) : null}
								{user.canConnectClaude && !congregation ? (
									<MenuLink href="/claude" icon={Sparkles}>
										Connect Claude
									</MenuLink>
								) : null}
								{user.isAdmin && !congregation ? (
									<MenuLink href="/admin" icon={Settings}>
										Account settings
									</MenuLink>
								) : null}
								{congregation ? null : (
									<button
										type="button"
										role="menuitem"
										onClick={() => {
											const next = dark ? "light" : "dark";
											setTheme(next);
											setDark(!dark);
										}}
										className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-accent"
									>
										{dark ? (
											<Sun
												className="size-4 text-muted-foreground"
												aria-hidden="true"
											/>
										) : (
											<Moon
												className="size-4 text-muted-foreground"
												aria-hidden="true"
											/>
										)}
										{dark ? "Light mode" : "Dark mode"}
									</button>
								)}
								{user.canSignOut ? (
									<>
										<div className="my-1 h-px bg-border" />
										<form action={signOutAction}>
											<button
												type="submit"
												role="menuitem"
												className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-accent"
											>
												<LogOut
													className="size-4 text-muted-foreground"
													aria-hidden="true"
												/>
												Sign out
											</button>
										</form>
									</>
								) : null}
							</div>
						) : null}
					</div>
				)}
			</div>
		</header>
	);
}

function MenuLink({
	href,
	icon: Icon,
	children,
}: {
	href: string;
	icon: typeof Settings;
	children: React.ReactNode;
}) {
	return (
		<Link
			href={href}
			role="menuitem"
			className="flex items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-accent"
		>
			<Icon className="size-4 text-muted-foreground" aria-hidden="true" />
			{children}
		</Link>
	);
}
