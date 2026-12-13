// People overview (docs/07 § 75): the People home page — ages by gender,
// membership types, recently created profiles, your workflow cards and
// possible duplicates. Big panels that fill the screen.

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	AgeChart,
	StatusDonut,
} from "@/modules/people/components/overview-charts";
import { getPeopleOverview } from "@/modules/people/overview";
import { statusSlices, timeAgo } from "@/modules/people/overview-rules";

export const dynamic = "force-dynamic";

function Panel({
	title,
	className = "",
	footer,
	children,
}: {
	title: string;
	className?: string;
	footer?: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<section className={`flex min-w-0 flex-col gap-3 ${className}`}>
			<h2 className="font-bold font-heading text-xl">{title}</h2>
			<div className="flex flex-1 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm">
				<div className="flex-1">{children}</div>
				{footer ? (
					<div className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-t px-5 py-3">
						{footer}
					</div>
				) : null}
			</div>
		</section>
	);
}

function FooterLink({
	href,
	children,
}: {
	href: string;
	children: React.ReactNode;
}) {
	return (
		<Link
			href={href}
			className="inline-flex min-h-11 items-center font-semibold text-base text-hc-accent hover:underline"
		>
			{children}
		</Link>
	);
}

function initialsOf(name: string): string {
	const parts = name.trim().split(/\s+/);
	return (
		(parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")
	).toUpperCase();
}

function Row({
	href,
	name,
	right,
	sub,
}: {
	href: string;
	name: string;
	right?: string;
	sub?: string;
}) {
	return (
		<li className="border-b last:border-b-0">
			<Link
				href={href}
				className="flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-muted/60"
			>
				<span
					aria-hidden="true"
					className="flex size-11 shrink-0 items-center justify-center rounded-full bg-hc-deep font-semibold text-base text-white dark:bg-hc-sand dark:text-hc-deep"
				>
					{initialsOf(name)}
				</span>
				<span className="min-w-0 flex-1">
					<span className="block truncate font-medium text-base">{name}</span>
					{sub ? (
						<span className="block truncate text-muted-foreground text-sm">
							{sub}
						</span>
					) : null}
				</span>
				{right ? (
					<span className="shrink-0 text-muted-foreground text-sm">
						{right}
					</span>
				) : null}
			</Link>
		</li>
	);
}

function Empty({ children }: { children: React.ReactNode }) {
	return (
		<div className="flex h-full min-h-60 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
			<CheckCircle2
				className="size-12 text-hc-teal"
				strokeWidth={1.5}
				aria-hidden="true"
			/>
			<p className="font-semibold text-lg text-muted-foreground">{children}</p>
		</div>
	);
}

export default async function PeopleOverviewPage() {
	const user = await getCurrentUser();
	if (!can(user, "people.read")) notFound();
	const now = new Date();
	const [o, statuses] = await Promise.all([
		getPeopleOverview(user, now),
		db.membershipStatus.findMany({ select: { id: true, name: true } }),
	]);
	const statusId = new Map(statuses.map((s) => [s.name, s.id]));
	const slices = o.stats ? statusSlices(o.stats.byStatus) : [];

	return (
		<main className="flex w-full flex-col gap-8">
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h1 className="font-bold font-heading text-3xl">Overview</h1>
					{o.stats && !o.stats.includesChildren ? (
						<p className="mt-1 text-base text-muted-foreground">
							Adults only. Children (18 and under) are counted for admins and
							staff.
						</p>
					) : null}
				</div>
				{can(user, "people.create") ? (
					<Button asChild size="lg" className="h-12 px-5 text-base">
						<Link href="/people/new">New profile</Link>
					</Button>
				) : null}
			</div>

			{o.stats ? (
				<div className="grid gap-6 lg:grid-cols-3">
					<Panel title="Ages" className="lg:col-span-2">
						<AgeChart
							rows={o.stats.ageByGender}
							totals={o.stats.genderTotals}
						/>
					</Panel>
					<Panel title="Membership types">
						<StatusDonut
							slices={slices}
							total={o.stats.total}
							hrefFor={(s) => {
								const id = statusId.get(s.key);
								return id
									? `/people?status=${id}`
									: s.label === "No status"
										? "/people?missing=status"
										: null;
							}}
						/>
					</Panel>
				</div>
			) : null}

			<div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
				<Panel
					title="Recently created profiles"
					footer={
						<>
							<FooterLink href="/people">See everyone</FooterLink>
							{can(user, "people.create") ? (
								<Button asChild className="h-11 px-5 text-base">
									<Link href="/people/new">New profile</Link>
								</Button>
							) : null}
						</>
					}
				>
					{o.recent.length === 0 ? (
						<Empty>No profiles yet.</Empty>
					) : (
						<ul>
							{o.recent.map((p) => (
								<Row
									key={p.id}
									href={`/people/${p.id}`}
									name={p.name}
									right={timeAgo(p.createdAt, now)}
								/>
							))}
						</ul>
					)}
				</Panel>

				{o.tasks ? (
					<Panel
						title="My workflow cards"
						footer={
							<FooterLink href="/people/workflows">
								View all workflows
							</FooterLink>
						}
					>
						{o.tasks.length === 0 ? (
							<Empty>You’re all caught up!</Empty>
						) : (
							<ul>
								{o.tasks.map((t) => (
									<Row
										key={t.id}
										href={`/people/workflows/cards/${t.id}`}
										name={t.name}
										sub={`${t.workflowName} · ${t.stepName}`}
										right={t.due === "overdue" ? "Overdue" : undefined}
									/>
								))}
							</ul>
						)}
					</Panel>
				) : null}

				{o.duplicates ? (
					<Panel
						title="Potential duplicates"
						footer={
							<FooterLink href="/people/duplicates">
								View duplicates
								{o.duplicateCount > 6 ? ` (${o.duplicateCount})` : ""}
							</FooterLink>
						}
					>
						{o.duplicates.length === 0 ? (
							<Empty>No possible duplicates.</Empty>
						) : (
							<ul>
								{o.duplicates.map((d) => (
									<Row
										key={`${d.a.id}-${d.b.id}`}
										href={`/people/merge?keep=${d.a.id}&other=${d.b.id}`}
										name={d.a.name}
										sub={
											d.b.name === d.a.name
												? "Same name twice"
												: `and ${d.b.name}`
										}
									/>
								))}
							</ul>
						)}
					</Panel>
				) : null}
			</div>
		</main>
	);
}
