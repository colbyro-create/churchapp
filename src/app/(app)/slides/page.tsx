// Present section home in the leader app (docs/07 § 128): coming services
// (run them, edit their slides, open the plan) and the libraries — songs,
// media, looks, CCLI. Present has its own section so Services stays about
// plans and teams; each service still links both ways.
import {
	AudioLines,
	FileBarChart,
	Images,
	LayoutGrid,
	ListOrdered,
	Megaphone,
	MonitorPlay,
	MonitorUp,
	Music,
	Palette,
	Pencil,
	Smartphone,
	Tablet,
	Zap,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { PageHeader } from "@/components/page-header";
import { SECTION_CHIP } from "@/components/shell/nav-config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { setQuickTitleFormAction } from "@/modules/present/live-actions";
import { getQuickTitle, listPresentPlans } from "@/modules/present/queries";
import { comingUp, QUICK_SHOW_ID } from "@/modules/present/quick";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Presentation" };

export default async function PresentHomePage({
	searchParams,
}: {
	searchParams: Promise<{ all?: string; msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const edit = can(user, "present.edit");
	const sp = await searchParams;
	const all = sp.all === "1";
	const [plans, quickTitle] = await Promise.all([
		listPresentPlans(user),
		getQuickTitle(user),
	]);
	const upcoming = plans.filter((p) => !p.isPast);
	const { shown: next, hidden } = comingUp(upcoming, all);
	const tiles = [
		{
			href: "/slides/songs",
			label: "Songs",
			note: "Lyrics and parts",
			icon: Music,
		},
		{
			href: "/slides/media",
			label: "Media library",
			note: "Pictures, videos, backdrops, props",
			icon: Images,
		},
		{
			href: "/slides/media/announcements",
			label: "Announcements loop",
			note: "Before and after service",
			icon: Megaphone,
		},
		{
			href: "/slides/looks",
			label: "Slide looks",
			note: "Size, place and letters",
			icon: Palette,
		},
		{
			href: "/slides/screens",
			label: "Screens",
			note: "Projector, stage, livestream, lobby",
			icon: MonitorUp,
		},
		{
			href: "/slides/buttons",
			label: "Show buttons",
			note: "One tap does several things",
			icon: LayoutGrid,
		},
		{
			href: "/slides/tracks",
			label: "Tracks link",
			note: "Multitracks move the words",
			icon: AudioLines,
		},
		...(edit
			? [
					{
						href: "/slides/songs/report",
						label: "CCLI report",
						note: "Songs used, for your licence",
						icon: FileBarChart,
					},
				]
			: []),
	];
	return (
		<main className="flex w-full flex-col gap-6">
			<PageHeader
				back={{ href: "/production", label: "Production" }}
				title="Presentation"
				description="Slides for Sunday: run a service, get its slides ready, and keep the songs and media everyone shares."
				actions={
					<Button asChild>
						<a href="/present" target="_blank" rel="noopener">
							<MonitorPlay className="size-4" aria-hidden="true" />
							Open Present
						</a>
					</Button>
				}
			/>

			{sp.msg || sp.done ? (
				<p
					role="status"
					className={`rounded-2xl px-4 py-3 ${sp.msg ? "bg-hc-coral/10 text-hc-coral" : "bg-hc-teal/10"}`}
				>
					{sp.msg ?? sp.done}
				</p>
			) : null}

			<section className="flex flex-col gap-3 rounded-3xl border border-dashed border-hc-teal bg-card p-5">
				<div className="flex flex-wrap items-center gap-3">
					<span
						className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${SECTION_CHIP}`}
					>
						<Zap className="size-6" aria-hidden="true" />
					</span>
					<div className="min-w-0 flex-1">
						<h2 className="font-bold font-heading text-xl">{quickTitle}</h2>
						<p className="text-muted-foreground text-sm">
							Always here. No service plan? Special event? Open it and put up
							any picture, video, words or verse on the fly.
						</p>
					</div>
					<Button asChild>
						<a
							href={`/present/${QUICK_SHOW_ID}`}
							target="_blank"
							rel="noopener"
						>
							<MonitorPlay className="size-4" aria-hidden="true" />
							Open
						</a>
					</Button>
				</div>
				{edit ? (
					<details>
						<summary className="cursor-pointer font-semibold text-sm">
							Rename it
						</summary>
						<form
							action={setQuickTitleFormAction}
							className="mt-2 flex flex-wrap gap-2"
						>
							<input type="hidden" name="back" value="/slides" />
							<Input
								name="title"
								defaultValue={quickTitle}
								maxLength={60}
								aria-label="Name"
								className="max-w-sm"
							/>
							<Button type="submit" variant="outline">
								Save name
							</Button>
						</form>
					</details>
				) : null}
			</section>

			<section className="flex flex-col gap-3">
				<h2 className="font-bold font-heading text-xl">Coming up</h2>
				{next.length === 0 ? (
					<p className="rounded-3xl border border-dashed p-8 text-center text-muted-foreground">
						No services planned yet. Plans are made in Services; they show up
						here for slides.
					</p>
				) : (
					<ul className="grid gap-3 lg:grid-cols-2">
						{next.map((p, i) => (
							<li
								key={p.id}
								className={`flex flex-col gap-3 rounded-3xl border p-5 ${i === 0 ? "border-hc-teal bg-hc-teal/5" : "bg-card"}`}
							>
								<div>
									<p className="font-bold font-heading text-lg">{p.title}</p>
									<p className="text-muted-foreground text-sm">
										{p.when} · {p.items} {p.items === 1 ? "item" : "items"}
									</p>
								</div>
								<div className="flex flex-wrap gap-2">
									<Button asChild>
										<a href={`/present/${p.id}`} target="_blank" rel="noopener">
											<MonitorPlay className="size-4" aria-hidden="true" />
											Run
										</a>
									</Button>
									<Button asChild variant="outline">
										<Link href={`/slides/plans/${p.id}`}>
											<Pencil className="size-4" aria-hidden="true" />
											Slides
										</Link>
									</Button>
									<Link href={`/services/${p.id}`} className={pillLink}>
										<ListOrdered className="size-4" aria-hidden="true" />
										Service plan
									</Link>
									{i === 0 ? (
										<>
											<a href={`/present/${p.id}/preach`} className={pillLink}>
												<Tablet className="size-4" aria-hidden="true" />
												Preach (iPad)
											</a>
											<a href={`/present/${p.id}/remote`} className={pillLink}>
												<Smartphone className="size-4" aria-hidden="true" />
												Remote
											</a>
										</>
									) : null}
								</div>
							</li>
						))}
					</ul>
				)}
				{hidden > 0 ? (
					<Link href="/slides?all=1" className={`${pillLink} self-start`}>
						Show all ({upcoming.length})
					</Link>
				) : all && upcoming.length > 4 ? (
					<Link href="/slides" className={`${pillLink} self-start`}>
						Show the next 4 only
					</Link>
				) : null}
			</section>

			<section className="flex flex-col gap-3">
				<h2 className="font-bold font-heading text-xl">Library</h2>
				<ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
					{tiles.map((t) => (
						<li key={t.href}>
							<Link
								href={t.href}
								className="flex min-h-24 items-center gap-4 rounded-3xl border bg-card p-5 hover:border-hc-teal"
							>
								<span
									className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${SECTION_CHIP}`}
								>
									<t.icon className="size-6" aria-hidden="true" />
								</span>
								<span>
									<span className="block font-semibold text-lg">{t.label}</span>
									<span className="block text-muted-foreground text-sm">
										{t.note}
									</span>
								</span>
							</Link>
						</li>
					))}
				</ul>
			</section>
		</main>
	);
}
