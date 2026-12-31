// Production section home (docs/07 § 162): two halves — Lighting (our DMX
// console) and Presentation (Heart City Present: slides, songs, media).
import {
	Lightbulb,
	MonitorPlay,
	Presentation,
	Settings2,
	Sliders,
	Zap,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { getLighting } from "@/modules/present/lighting-db";
import { getQuickTitle, listPresentPlans } from "@/modules/present/queries";
import { QUICK_SHOW_ID } from "@/modules/present/quick";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Production" };

export default async function ProductionPage() {
	const user = await getCurrentUser();
	if (!can(user, "present.view")) notFound();
	const edit = can(user, "present.edit");
	const [lighting, plans, quickTitle] = await Promise.all([
		getLighting(user),
		listPresentPlans(user),
		getQuickTitle(user),
	]);
	const next = plans.find((p) => !p.isPast) ?? null;
	return (
		<main className="flex w-full flex-col gap-6">
			<PageHeader
				title="Production"
				description="Sunday from the booth: the lights on one side, the slides on the other."
			/>
			<div className="grid gap-5 lg:grid-cols-2">
				{/* Lighting half */}
				<section className="flex flex-col gap-5 rounded-3xl bg-hc-deep p-6 text-white">
					<div className="flex items-center gap-4">
						<span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-hc-sun text-hc-deep">
							<Lightbulb className="size-7" aria-hidden="true" />
						</span>
						<div className="min-w-0">
							<h2 className="font-bold font-heading text-2xl">Lighting</h2>
							<p className="text-white/75">
								{lighting.fixtures.length === 0
									? "No lights set up yet."
									: `${lighting.fixtures.length} ${lighting.fixtures.length === 1 ? "light" : "lights"} · ${lighting.looks.length} ${lighting.looks.length === 1 ? "look" : "looks"}`}
							</p>
						</div>
					</div>
					{lighting.looks.length ? (
						<ul className="flex flex-wrap gap-2">
							{lighting.looks.slice(0, 8).map((l) => (
								<li
									key={l.id}
									className="rounded-full px-3 py-1.5 font-semibold text-sm"
									style={{ background: l.color, color: "#fff" }}
								>
									{l.name}
								</li>
							))}
						</ul>
					) : (
						<p className="text-white/75">
							Plug the USB DMX box into the Sunday computer, add your lights,
							then save looks like “Walk-in”, “Worship” and “Preaching”.
						</p>
					)}
					<div className="mt-auto flex flex-wrap gap-2">
						<Button asChild className="bg-white text-hc-deep hover:bg-white/90">
							<Link href="/lights">
								<Lightbulb className="size-4" aria-hidden="true" />
								Open HC Lights
							</Link>
						</Button>
						<Button
							asChild
							variant="outline"
							className="border-white/30 bg-transparent text-white hover:bg-white/10"
						>
							<Link href="/production/lighting">
								<Sliders className="size-4" aria-hidden="true" />
								Simple console
							</Link>
						</Button>
						{edit ? (
							<Button
								asChild
								variant="outline"
								className="border-white/30 bg-transparent text-white hover:bg-white/10"
							>
								<Link href="/production/lighting/setup">
									<Settings2 className="size-4" aria-hidden="true" />
									Set up lights
								</Link>
							</Button>
						) : null}
					</div>
				</section>

				{/* Presentation half */}
				<section className="flex flex-col gap-5 rounded-3xl border bg-card p-6">
					<div className="flex items-center gap-4">
						<span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-hc-teal text-white">
							<Presentation className="size-7" aria-hidden="true" />
						</span>
						<div className="min-w-0">
							<h2 className="font-bold font-heading text-2xl">Presentation</h2>
							<p className="text-muted-foreground">
								Slides, songs, media and screens.
							</p>
						</div>
					</div>
					{next ? (
						<div className="rounded-2xl border border-hc-teal bg-hc-teal/5 p-4">
							<p className="text-muted-foreground text-sm">Next service</p>
							<p className="font-bold font-heading text-lg">{next.title}</p>
							<p className="text-muted-foreground text-sm">
								{next.when} · {next.items} {next.items === 1 ? "item" : "items"}
							</p>
							<div className="mt-3 flex flex-wrap gap-2">
								<Button asChild>
									<a
										href={`/present/${next.id}`}
										target="_blank"
										rel="noopener"
									>
										<MonitorPlay className="size-4" aria-hidden="true" />
										Run slides
									</a>
								</Button>
								<Link href={`/slides/plans/${next.id}`} className={pillLink}>
									Edit slides
								</Link>
							</div>
						</div>
					) : (
						<p className="rounded-2xl border border-dashed p-4 text-muted-foreground">
							No services planned yet. Plans made in Services show up here.
						</p>
					)}
					<div className="mt-auto flex flex-wrap gap-2">
						<Button asChild variant="outline">
							<a
								href={`/present/${QUICK_SHOW_ID}`}
								target="_blank"
								rel="noopener"
							>
								<Zap className="size-4" aria-hidden="true" />
								{quickTitle}
							</a>
						</Button>
						<Link href="/slides" className={pillLink}>
							Songs, media and everything else
						</Link>
					</div>
				</section>
			</div>
		</main>
	);
}
