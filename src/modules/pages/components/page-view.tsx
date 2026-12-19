// Announcements & pages (docs/07 § 110): one page as members and website
// visitors see it, and the card that links to it.
import { ChevronRight, ExternalLink, Megaphone } from "lucide-react";
import Link from "next/link";
import { PageBody } from "./page-body";

type Shown = {
	title: string;
	summary: string | null;
	body: string;
	buttonLabel: string | null;
	buttonUrl: string | null;
};

export function PageView({
	page,
	imageUrl,
}: {
	page: Shown;
	imageUrl: string | null;
}) {
	const external = page.buttonUrl ? !page.buttonUrl.startsWith("/") : false;
	return (
		<article className="flex flex-col gap-5">
			{imageUrl ? (
				// biome-ignore lint/performance/noImgElement: signed storage link
				<img
					src={imageUrl}
					alt=""
					className="aspect-video w-full rounded-3xl object-cover"
				/>
			) : null}
			<header className="flex flex-col gap-2">
				<h1 className="font-extrabold font-heading text-3xl tracking-tight sm:text-4xl">
					{page.title}
				</h1>
				{page.summary ? (
					<p className="text-lg text-muted-foreground">{page.summary}</p>
				) : null}
			</header>
			<PageBody body={page.body} />
			{page.buttonUrl && page.buttonLabel ? (
				<a
					href={page.buttonUrl}
					{...(external
						? { target: "_blank", rel: "noopener noreferrer" }
						: {})}
					className="inline-flex h-12 w-fit items-center gap-2 rounded-full bg-hc-teal-dark px-6 font-semibold text-base text-white hover:opacity-90 dark:bg-hc-teal dark:text-hc-deep"
				>
					{page.buttonLabel}
					{external ? (
						<ExternalLink className="size-5" aria-hidden="true" />
					) : (
						<ChevronRight className="size-5" aria-hidden="true" />
					)}
				</a>
			) : null}
		</article>
	);
}

/** A card for Home and the News list. */
export function AnnouncementCard({
	href,
	title,
	summary,
	imageUrl,
}: {
	href: string;
	title: string;
	summary: string | null;
	imageUrl: string | null;
}) {
	return (
		<Link
			href={href}
			className="hc-card flex h-full flex-col overflow-hidden transition hover:bg-accent"
		>
			{imageUrl ? (
				// biome-ignore lint/performance/noImgElement: signed storage link
				<img
					src={imageUrl}
					alt=""
					className="aspect-video w-full object-cover"
				/>
			) : (
				<span className="flex aspect-video w-full items-center justify-center bg-gradient-to-br from-hc-deep to-hc-teal-dark text-hc-teal">
					<Megaphone className="size-12" aria-hidden="true" />
				</span>
			)}
			<span className="flex flex-col gap-1 p-4">
				<span className="font-extrabold font-heading text-lg leading-tight">
					{title}
				</span>
				{summary ? (
					<span className="line-clamp-2 text-muted-foreground text-sm">
						{summary}
					</span>
				) : null}
			</span>
		</Link>
	);
}
