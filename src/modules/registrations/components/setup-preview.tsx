// What members will see (docs/07 § 97): a small phone showing the top of
// the members-app sign-up page, drawn from the registration as it is now.
// It's a picture only — the real page is one tap away.

import { ExternalLink, ImageIcon } from "lucide-react";
import Link from "next/link";
import type { SetupPreview as Preview } from "../setup-queries";
import { price } from "../setup-rules";

export function SetupPreview({
	p,
	imageUrl,
	href,
}: {
	p: Preview;
	imageUrl: string | null;
	href: string;
}) {
	const tickets = p.tickets.length
		? p.tickets
		: [{ name: "Registration", priceCents: p.costCents }];
	const button = p.draft
		? "Not open yet"
		: p.isClosed
			? "Sign-ups closed"
			: "Register";
	return (
		<figure className="flex flex-col items-center gap-2">
			<div
				aria-hidden="true"
				className="w-full max-w-[250px] rounded-[30px] bg-neutral-900 p-2 shadow-lg"
			>
				<div className="overflow-hidden rounded-[23px] bg-white text-[13px] text-hc-deep">
					{imageUrl ? (
						// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
						<img
							src={imageUrl}
							alt=""
							className="aspect-video w-full object-cover"
						/>
					) : (
						<div className="flex aspect-video w-full items-end bg-gradient-to-br from-hc-teal to-hc-deep p-3">
							<ImageIcon className="size-5 text-white/60" />
						</div>
					)}
					<div className="flex flex-col gap-2 p-3">
						<p className="font-extrabold font-heading text-base leading-tight">
							{p.name}
						</p>
						<p className="-mt-1 text-neutral-600">
							{p.dateText ?? "No date"}
							{p.location ? ` · ${p.location}` : ""}
						</p>
						{p.description ? (
							<p className="line-clamp-2 text-neutral-600">{p.description}</p>
						) : null}
						<ul className="flex flex-col gap-1.5">
							{tickets.slice(0, 3).map((t) => (
								<li
									key={t.name}
									className="flex justify-between gap-2 rounded-xl border border-neutral-200 px-2.5 py-2"
								>
									<span className="truncate">{t.name}</span>
									<b className="whitespace-nowrap">
										{t.priceCents ? price(t.priceCents) : "Free"}
									</b>
								</li>
							))}
						</ul>
						<p
							className={`rounded-full py-2 text-center font-bold ${
								p.draft || p.isClosed
									? "bg-neutral-200 text-neutral-500"
									: "bg-hc-teal-dark text-white"
							}`}
						>
							{button}
						</p>
					</div>
				</div>
			</div>
			<figcaption className="flex flex-col items-center gap-1 text-center text-muted-foreground text-sm">
				What members see in the app
				<Link
					href={href}
					className="inline-flex h-11 items-center gap-1.5 rounded-full border border-border px-4 font-semibold text-foreground hover:bg-muted"
				>
					<ExternalLink className="size-4" aria-hidden /> Open the real page
				</Link>
			</figcaption>
		</figure>
	);
}
