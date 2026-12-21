// Search sermons by title, series, speaker, Bible passage or topic
// (docs/07 § 116).

import { Search } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import { SermonRow } from "@/modules/media/components/sermon-ui";
import { searchSermons } from "@/modules/media/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Search sermons" };

type Props = { searchParams: Promise<{ q?: string }> };

export default async function MySermonSearchPage({ searchParams }: Props) {
	const q = ((await searchParams).q ?? "").trim().slice(0, 80);
	const user = await getCurrentUser();
	const [results, { timezone }] = await Promise.all([
		q ? searchSermons(user, q) : Promise.resolve([]),
		getChurchPlace(),
	]);
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my/media">Sermons</BackLink>
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				Search sermons
			</h1>
			<form action="/my/media/search" className="flex gap-2">
				<label className="relative min-w-0 flex-1">
					<span className="sr-only">Search</span>
					<Search
						className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-4 size-5 text-muted-foreground"
						aria-hidden="true"
					/>
					<input
						name="q"
						type="search"
						defaultValue={q}
						placeholder="Title, series, speaker, verse…"
						className="h-12 w-full rounded-full border border-border bg-background pr-4 pl-12 text-base"
					/>
				</label>
				<button
					type="submit"
					className="h-12 shrink-0 rounded-full bg-hc-coral px-5 font-bold font-heading text-hc-deep"
				>
					Search
				</button>
			</form>
			{q ? (
				results.length ? (
					<ol className="hc-card flex flex-col p-1.5">
						{results.map((s) => (
							<li key={s.id}>
								<SermonRow sermon={s} tz={timezone} />
							</li>
						))}
					</ol>
				) : (
					<p className="hc-card p-6 text-center text-muted-foreground">
						No messages match “{q}”.
					</p>
				)
			) : null}
		</main>
	);
}
