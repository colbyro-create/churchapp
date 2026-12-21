"use client";

// Leader app bar on phones (docs/07 § 117): Home, three sections, More.
// More opens a sheet with every other section plus My tasks; "Choose your
// bar" picks which three sections sit on the bar (remembered on this phone).

import { Check, House, LayoutGrid, ListChecks, Pencil, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use, useEffect, useState } from "react";
import { activeSection, SECTIONS } from "./nav-config";
import {
	badgeLabel,
	PHONE_BAR_COOKIE,
	PHONE_BAR_SIZE,
	phoneBarKeys,
	toggleBarKey,
} from "./nav-rules";
import type { SectionBadges } from "./section-badges";

function Dot({
	badges,
	keys,
}: {
	badges: Promise<SectionBadges>;
	keys: string[];
}) {
	const all = use(badges);
	if (!keys.some((k) => (all[k]?.count ?? 0) > 0)) return null;
	return (
		<span className="absolute top-1 right-[calc(50%-1.1rem)] size-2.5 rounded-full bg-hc-coral ring-2 ring-card">
			<span className="sr-only">Something is waiting</span>
		</span>
	);
}

function TileCount({
	badges,
	k,
}: {
	badges: Promise<SectionBadges>;
	k: string;
}) {
	const n = use(badges)[k]?.count ?? 0;
	if (!n) return null;
	return (
		<span className="absolute top-2 right-2 min-w-6 rounded-full bg-hc-coral px-1.5 text-center font-bold text-white text-xs leading-6">
			{badgeLabel(n)}
		</span>
	);
}

export function PhoneBar({
	allowed,
	badges,
	initialBar,
	showTasks,
}: {
	allowed: string[];
	badges: Promise<SectionBadges>;
	/** Keys from the cookie, or null for the default. */
	initialBar: string[] | null;
	showTasks: boolean;
}) {
	const pathname = usePathname();
	const on = pathname === "/" ? "home" : activeSection(pathname);
	const [chosen, setChosen] = useState<string[] | null>(initialBar);
	const [open, setOpen] = useState(false);
	const [editing, setEditing] = useState(false);
	const [draft, setDraft] = useState<string[]>([]);
	const bar = phoneBarKeys(allowed, chosen);
	const rest = SECTIONS.filter(
		(s) => allowed.includes(s.key) && !bar.includes(s.key),
	);
	const moreOn =
		pathname.startsWith("/tasks") ||
		(on !== null && on !== "home" && !bar.includes(on));

	// Close the sheet after navigating.
	const [lastPath, setLastPath] = useState(pathname);
	if (pathname !== lastPath) {
		setLastPath(pathname);
		setOpen(false);
		setEditing(false);
	}

	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [open]);

	function save() {
		const next = phoneBarKeys(allowed, draft);
		setChosen(next);
		// biome-ignore lint/suspicious/noDocumentCookie: tiny per-device preference, read server-side to avoid a jump.
		document.cookie = `${PHONE_BAR_COOKIE}=${next.join(",")}; path=/; max-age=31536000; samesite=lax`;
		setEditing(false);
	}

	const item = (
		key: string,
		href: string,
		name: string,
		Icon: typeof House,
	) => (
		<li key={key} className="min-w-0 flex-1">
			<Link
				href={href}
				aria-current={on === key ? "page" : undefined}
				className={`relative flex flex-col items-center gap-0.5 px-1 py-2 font-semibold text-[11px] ${
					on === key ? "text-hc-accent" : "text-muted-foreground"
				}`}
			>
				<Icon className="size-6" aria-hidden="true" />
				<span className="max-w-full truncate">{name}</span>
				{key === "home" ? null : (
					<Suspense fallback={null}>
						<Dot badges={badges} keys={[key]} />
					</Suspense>
				)}
			</Link>
		</li>
	);

	return (
		<>
			<nav
				aria-label="Main"
				className="hc-chrome fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
			>
				<ul className="mx-auto flex max-w-md items-stretch">
					{item("home", "/", "Home", House)}
					{bar.map((k) => {
						const s = SECTIONS.find((x) => x.key === k);
						return s ? item(s.key, s.href, s.label, s.icon) : null;
					})}
					<li className="min-w-0 flex-1">
						<button
							type="button"
							onClick={() => setOpen(true)}
							aria-haspopup="dialog"
							aria-expanded={open}
							className={`relative flex w-full flex-col items-center gap-0.5 px-1 py-2 font-semibold text-[11px] ${
								moreOn ? "text-hc-accent" : "text-muted-foreground"
							}`}
						>
							<LayoutGrid className="size-6" aria-hidden="true" />
							More
							<Suspense fallback={null}>
								<Dot badges={badges} keys={rest.map((s) => s.key)} />
							</Suspense>
						</button>
					</li>
				</ul>
			</nav>

			{open ? (
				<div className="fixed inset-0 z-50 md:hidden">
					<button
						type="button"
						aria-label="Close"
						onClick={() => setOpen(false)}
						className="absolute inset-0 bg-black/60"
					/>
					<div
						role="dialog"
						aria-modal="true"
						aria-label={editing ? "Choose your bar" : "More"}
						className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl border-t bg-card px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-2xl"
					>
						<div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-muted-foreground/40" />
						<div className="mb-4 flex items-center justify-between gap-3">
							<h2 className="font-extrabold font-heading text-xl">
								{editing ? "Choose your bar" : "More"}
							</h2>
							<button
								type="button"
								onClick={() => setOpen(false)}
								aria-label="Close"
								className="flex size-11 items-center justify-center rounded-full border"
							>
								<X className="size-5" aria-hidden="true" />
							</button>
						</div>

						{editing ? (
							<>
								<p className="mb-3 text-muted-foreground text-sm">
									Pick up to {PHONE_BAR_SIZE} to keep on the bar. Home and More
									are always there. This is saved on this phone.
								</p>
								<ul className="flex flex-col gap-2">
									{SECTIONS.filter((s) => allowed.includes(s.key)).map(
										({ key, label, icon: Icon, chip }) => {
											const picked = draft.includes(key);
											const full = !picked && draft.length >= PHONE_BAR_SIZE;
											return (
												<li key={key}>
													<button
														type="button"
														onClick={() =>
															setDraft((d) => toggleBarKey(d, key))
														}
														disabled={full}
														aria-pressed={picked}
														className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3 text-left font-semibold text-base transition disabled:opacity-45 ${
															picked ? "border-hc-teal bg-hc-teal/10" : ""
														}`}
													>
														<span
															className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${chip}`}
														>
															<Icon className="size-5" aria-hidden="true" />
														</span>
														{label}
														<span
															className={`ml-auto flex size-7 items-center justify-center rounded-full border-2 ${
																picked
																	? "border-hc-teal bg-hc-teal text-hc-deep"
																	: "border-muted-foreground/40"
															}`}
														>
															{picked ? (
																<Check className="size-4" aria-hidden="true" />
															) : null}
														</span>
													</button>
												</li>
											);
										},
									)}
								</ul>
								<div className="mt-4 flex gap-2">
									<button
										type="button"
										onClick={() => setEditing(false)}
										className="h-12 flex-1 rounded-full border font-semibold"
									>
										Cancel
									</button>
									<button
										type="button"
										onClick={save}
										className="h-12 flex-1 rounded-full bg-hc-teal-dark font-semibold text-white dark:bg-hc-teal dark:text-hc-deep"
									>
										Save
									</button>
								</div>
							</>
						) : (
							<>
								<ul className="grid grid-cols-3 gap-3">
									{rest.map(({ key, label, href, icon: Icon, chip }) => (
										<li key={key}>
											<Link
												href={href}
												className="relative flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border bg-background/60 p-2 text-center font-semibold text-sm"
											>
												<span
													className={`flex size-10 items-center justify-center rounded-xl ${chip}`}
												>
													<Icon className="size-5" aria-hidden="true" />
												</span>
												<span className="max-w-full truncate">{label}</span>
												<Suspense fallback={null}>
													<TileCount badges={badges} k={key} />
												</Suspense>
											</Link>
										</li>
									))}
									{showTasks ? (
										<li>
											<Link
												href="/tasks"
												className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border bg-background/60 p-2 text-center font-semibold text-sm"
											>
												<span className="flex size-10 items-center justify-center rounded-xl bg-muted text-foreground">
													<ListChecks className="size-5" aria-hidden="true" />
												</span>
												My tasks
											</Link>
										</li>
									) : null}
								</ul>
								{allowed.length > 0 ? (
									<button
										type="button"
										onClick={() => {
											setDraft(bar);
											setEditing(true);
										}}
										className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full border font-semibold"
									>
										<Pencil className="size-4" aria-hidden="true" />
										Choose your bar
									</button>
								) : null}
							</>
						)}
					</div>
				</div>
			) : null}
		</>
	);
}
