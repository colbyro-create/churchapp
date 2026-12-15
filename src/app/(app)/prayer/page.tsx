// Leader app — prayer requests from the members app (docs/07 § 49).
// Admin + staff, and prayer partners (`prayer.read`, docs/07 § 51).
// Archiving needs `prayer.manage`. Opening this page is audited.
import { HandHeart, Mail, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	archivePrayerFormAction,
	markPrayedFormAction,
} from "@/modules/prayer/actions";
import { listPrayerRequests, type PrayerView } from "@/modules/prayer/queries";

export const metadata: Metadata = { title: "Prayer requests" };
export const dynamic = "force-dynamic";

const VIEWS: { key: PrayerView; label: string }[] = [
	{ key: "new", label: "New" },
	{ key: "prayed", label: "Prayed for" },
	{ key: "archived", label: "Archived" },
];

export default async function PrayerInboxPage({
	searchParams,
}: {
	searchParams: Promise<{ view?: string; msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "prayer.read")) notFound();
	const canArchive = can(user, "prayer.manage");
	const sp = await searchParams;
	const view: PrayerView =
		sp.view === "prayed" || sp.view === "archived" ? sp.view : "new";
	const [rows, { timezone }] = await Promise.all([
		listPrayerRequests(user, view),
		getChurchPlace(),
	]);

	return (
		<main className="flex w-full flex-col gap-5">
			<div>
				<h1 className="font-bold font-heading text-2xl">Prayer requests</h1>
				<p className="text-muted-foreground text-sm">
					Sent from the members app. Only admins and staff can see these.
				</p>
			</div>
			<nav aria-label="Show" className="flex gap-2">
				{VIEWS.map((v) => (
					<Link
						key={v.key}
						href={v.key === "new" ? "/prayer" : `/prayer?view=${v.key}`}
						aria-current={v.key === view ? "page" : undefined}
						className={`rounded-full px-4 py-1.5 font-semibold text-sm ${
							v.key === view
								? "bg-primary text-primary-foreground"
								: "border border-border hover:bg-accent"
						}`}
					>
						{v.label}
					</Link>
				))}
			</nav>
			{sp.msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{sp.msg}
				</p>
			) : null}
			{rows.length === 0 ? (
				<div className="flex flex-col items-center gap-2 rounded-3xl border border-border bg-card p-8 text-center">
					<HandHeart className="size-8 text-hc-teal" aria-hidden="true" />
					<p className="font-semibold">
						{view === "new" ? "All caught up" : "Nothing here"}
					</p>
					<p className="text-muted-foreground text-sm">
						{view === "new"
							? "New prayer requests show up here."
							: "Requests move here when you mark them."}
					</p>
				</div>
			) : (
				<ul className="flex flex-col gap-3">
					{rows.map((r) => (
						<li
							key={r.id}
							className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4"
						>
							<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
								{r.personId ? (
									<Link
										href={`/people/${r.personId}`}
										className="inline-flex min-h-11 items-center font-bold hover:underline"
									>
										{r.name}
									</Link>
								) : (
									<span className="font-bold">{r.name}</span>
								)}
								<span className="text-muted-foreground text-xs">
									{formatInCampusTz(r.createdAt, timezone, "datetime")}
								</span>
								{r.wantsContact ? (
									<span className="rounded-full bg-hc-coral/15 px-2 py-0.5 font-semibold text-xs">
										Wants someone to reach out
									</span>
								) : null}
							</div>
							<p className="whitespace-pre-wrap">{r.body}</p>
							{r.wantsContact ? (
								<div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
									{r.phone ? (
										<a
											href={`tel:${r.phone}`}
											className="flex min-h-11 items-center gap-1.5 text-hc-accent hover:underline"
										>
											<Phone className="size-4" aria-hidden="true" />
											{r.phone}
										</a>
									) : null}
									{r.email ? (
										<a
											href={`mailto:${r.email}`}
											className="flex min-h-11 items-center gap-1.5 text-hc-accent hover:underline"
										>
											<Mail className="size-4" aria-hidden="true" />
											{r.email}
										</a>
									) : null}
								</div>
							) : null}
							<div className="flex flex-wrap gap-2">
								{view !== "archived" ? (
									<form action={markPrayedFormAction}>
										<input type="hidden" name="id" value={r.id} />
										<input type="hidden" name="view" value={view} />
										<input
											type="hidden"
											name="prayed"
											value={r.prayedAt ? "0" : "1"}
										/>
										<Button
											type="submit"
											size="sm"
											variant={r.prayedAt ? "outline" : "default"}
											className="rounded-xl"
										>
											{r.prayedAt ? "Not prayed for yet" : "Mark prayed for"}
										</Button>
									</form>
								) : null}
								{canArchive ? (
									<form action={archivePrayerFormAction}>
										<input type="hidden" name="id" value={r.id} />
										<input type="hidden" name="view" value={view} />
										<input
											type="hidden"
											name="archived"
											value={r.archivedAt ? "0" : "1"}
										/>
										<Button
											type="submit"
											size="sm"
											variant="ghost"
											className="rounded-xl"
										>
											{r.archivedAt ? "Restore" : "Archive"}
										</Button>
									</form>
								) : null}
							</div>
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
