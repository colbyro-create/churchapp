// Every series the Sermons page shows (docs/07 § 116).

import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getChurchPlace } from "@/modules/calendar/queries";
import { SeriesTile } from "@/modules/media/components/sermon-ui";
import { getSermonLibrary } from "@/modules/media/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Series" };

export default async function MySeriesListPage() {
	const user = await getCurrentUser();
	const [lib, { timezone }] = await Promise.all([
		getSermonLibrary(user),
		getChurchPlace(),
	]);
	return (
		<main className="flex flex-col gap-5">
			<BackLink href="/my/media">Sermons</BackLink>
			<h1 className="font-extrabold font-heading text-3xl tracking-tight">
				Series
			</h1>
			<ul className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
				{lib.series.map((s) => (
					<SeriesTile key={s.id} series={s} tz={timezone} inGrid />
				))}
			</ul>
		</main>
	);
}
