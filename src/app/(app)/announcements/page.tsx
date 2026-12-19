// Leader app — News & pages list (docs/07 § 110).
import { Eye, Home, Megaphone, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { VisibilityPill } from "@/components/visibility-choice";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrls } from "@/lib/storage/image-url";
import { listPagesForStaff } from "@/modules/pages/queries";
import { onHomeNow } from "@/modules/pages/rules";

export const metadata: Metadata = { title: "News & pages" };
export const dynamic = "force-dynamic";

export default async function AnnouncementsPage({
	searchParams,
}: {
	searchParams: Promise<{ deleted?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "pages.manage")) notFound();
	const { deleted } = await searchParams;
	const now = new Date();
	const rows = await listPagesForStaff(user, now);
	const pics = await signedImageUrls(rows.map((r) => r.imageKey));
	return (
		<main className="flex w-full flex-col gap-5">
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h1 className="font-bold font-heading text-2xl">News &amp; pages</h1>
					<p className="text-muted-foreground text-sm">
						Announcements and pages for the members app. Public ones are listed
						under News; tick &ldquo;Home&rdquo; to put one on the Home screen.
					</p>
				</div>
				<Link
					href="/announcements/new"
					className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 font-semibold text-primary-foreground"
				>
					<Plus className="size-5" aria-hidden="true" />
					New page
				</Link>
			</div>
			{deleted ? (
				<p role="status" className="rounded-xl bg-hc-teal/15 p-3 text-sm">
					Page deleted.
				</p>
			) : null}
			{rows.length === 0 ? (
				<div className="flex flex-col items-start gap-3 rounded-3xl border border-border bg-card p-6">
					<Megaphone className="size-8 text-hc-accent" aria-hidden="true" />
					<p className="font-semibold">No pages yet.</p>
					<p className="text-muted-foreground text-sm">
						Write an announcement for Sunday, a page about baptism, or anything
						you want the church to read in the app.
					</p>
					<Link href="/announcements/new" className={pillLink}>
						<Plus aria-hidden="true" />
						Write the first one
					</Link>
				</div>
			) : (
				<ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
					{rows.map((r) => {
						const pic = r.imageKey ? pics.get(r.imageKey) : null;
						return (
							<li key={r.id}>
								<Link
									href={`/announcements/${r.id}`}
									className="flex h-full flex-col overflow-hidden rounded-3xl border border-border bg-card transition hover:bg-muted"
								>
									{pic ? (
										// biome-ignore lint/performance/noImgElement: signed storage link
										<img
											src={pic}
											alt=""
											className="aspect-video w-full object-cover"
										/>
									) : (
										<span className="flex aspect-video w-full items-center justify-center bg-gradient-to-br from-hc-deep to-hc-teal-dark text-hc-teal">
											<Megaphone className="size-10" aria-hidden="true" />
										</span>
									)}
									<span className="flex flex-1 flex-col gap-2 p-4">
										<span className="font-bold font-heading text-lg leading-tight">
											{r.title}
										</span>
										{r.summary ? (
											<span className="line-clamp-2 text-muted-foreground text-sm">
												{r.summary}
											</span>
										) : null}
										<span className="mt-auto flex flex-wrap items-center gap-2 pt-1">
											<VisibilityPill value={r.visibility} />
											{onHomeNow(r, now) ? (
												<span className="inline-flex items-center gap-1 rounded-full bg-hc-coral/20 px-2.5 py-0.5 font-semibold text-xs">
													<Home className="size-3.5" aria-hidden="true" />
													On Home
												</span>
											) : null}
											{r.views30 !== null ? (
												<span className="inline-flex items-center gap-1 text-muted-foreground text-xs">
													<Eye className="size-3.5" aria-hidden="true" />
													{r.views30} {r.views30 === 1 ? "view" : "views"} · 30
													days
												</span>
											) : null}
										</span>
									</span>
								</Link>
							</li>
						);
					})}
				</ul>
			)}
		</main>
	);
}
