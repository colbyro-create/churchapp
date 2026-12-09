import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { Columns, HBars } from "@/modules/stats/components/bars";
import { MISSING_FIELDS, MISSING_LABEL } from "@/modules/stats/compute";
import { getPeopleStats } from "@/modules/stats/queries";

export const dynamic = "force-dynamic";

function Section({
	title,
	note,
	children,
}: {
	title: string;
	note?: string;
	children: ReactNode;
}) {
	return (
		<section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
			<h2 className="font-semibold text-sm">{title}</h2>
			{note ? (
				<p className="mb-3 text-muted-foreground text-xs">{note}</p>
			) : (
				<div className="mb-3" />
			)}
			{children}
		</section>
	);
}

function Tile({ value, label }: { value: number; label: string }) {
	return (
		<div className="rounded-2xl border border-border bg-card p-4">
			<p className="font-extrabold font-heading text-3xl tabular-nums">
				{value}
			</p>
			<p className="text-muted-foreground text-xs">{label}</p>
		</div>
	);
}

export default async function PeopleStatsPage() {
	const user = await getCurrentUser();
	if (!can(user, "people.stats")) notFound();
	const [stats, statuses] = await Promise.all([
		getPeopleStats(user),
		db.membershipStatus.findMany({ select: { id: true, name: true } }),
	]);
	const statusId = new Map(statuses.map((s) => [s.name, s.id]));
	const canList = can(user, "people.read");

	return (
		<main className="mx-auto flex w-full max-w-4xl flex-col gap-4">
			<Link
				href="/people"
				className="text-muted-foreground text-sm hover:underline"
			>
				← People
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">People stats</h1>
				<p className="text-muted-foreground text-sm">
					{stats.includesChildren
						? "Everyone in the app, including children."
						: "Adults only. Children (18 and under) are counted for admins and staff."}
				</p>
			</div>

			<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
				<Tile value={stats.total} label="People" />
				<Tile value={stats.households} label="Households" />
				<Tile value={stats.newThisMonth} label="New this month" />
				<Tile value={stats.canSignIn} label="Can sign in" />
			</div>

			<div className="grid gap-4 md:grid-cols-2">
				<Section title="Status">
					<HBars
						bars={stats.byStatus}
						total={stats.total}
						hrefFor={(b) => {
							if (!canList) return null;
							if (b.key === "none") return "/people?missing=status";
							const id = statusId.get(b.key);
							return id ? `/people?status=${id}` : null;
						}}
					/>
				</Section>
				<Section title="Ages" note="From birthdays on file.">
					<HBars bars={stats.byAge} total={stats.total} />
				</Section>
			</div>

			<Section
				title="New people by month"
				note="By the date they first connected (or were added, if that's blank)."
			>
				<Columns bars={stats.newByMonth} />
			</Section>

			<Section
				title="Missing information"
				note="Tap a row to see exactly who's missing it."
			>
				<HBars
					bars={MISSING_FIELDS.map((f) => ({
						key: f,
						label: MISSING_LABEL[f],
						count: stats.missing[f],
					}))}
					total={stats.total}
					hrefFor={(b) =>
						canList && b.count > 0 ? `/people?missing=${b.key}` : null
					}
				/>
			</Section>
		</main>
	);
}
