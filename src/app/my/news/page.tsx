// Members app — News: every Public announcement and page (docs/07 § 110).
import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { signedImageUrls } from "@/lib/storage/image-url";
import { AnnouncementCard } from "@/modules/pages/components/page-view";
import { listPublicPages } from "@/modules/pages/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "News" };

export default async function NewsPage() {
	const pages = await listPublicPages();
	const pics = await signedImageUrls(pages.map((p) => p.imageKey));
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my">Home</BackLink>
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				News
			</h1>
			{pages.length === 0 ? (
				<p className="hc-card p-5 text-muted-foreground">
					Nothing new right now. Check back soon!
				</p>
			) : (
				<ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{pages.map((p) => (
						<li key={p.id}>
							<AnnouncementCard
								href={`/my/news/${p.slug}`}
								title={p.title}
								summary={p.summary}
								imageUrl={p.imageKey ? (pics.get(p.imageKey) ?? null) : null}
							/>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
