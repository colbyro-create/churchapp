// Registrations (leader app, docs/07 § 56): one table like the Groups list —
// picture, name, date, attendees, who can see it, open/closed, latest
// sign-up. Search and a status filter above; "New registration" top right.
// People without registration.view use the members app instead.

import { Eye, Lock, Plus, Search, Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { signedImageUrls } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	listRegistrations,
	type RegistrationRow,
} from "@/modules/registrations/queries";
import { registrationStatus } from "@/modules/registrations/status";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Registrations" };

function Thumb({ url, className }: { url: string | null; className: string }) {
	return url ? (
		// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
		<img src={url} alt="" className={`object-cover ${className}`} />
	) : (
		<span
			aria-hidden
			className={`flex items-center justify-center bg-hc-coral/15 text-hc-coral ${className}`}
		>
			<Ticket className="size-5" />
		</span>
	);
}

function Visibility({ isPublic }: { isPublic: boolean }) {
	return isPublic ? (
		<span className="flex items-center gap-1 text-xs">
			<Eye className="size-3.5" aria-hidden /> Public
		</span>
	) : (
		<span className="flex items-center gap-1 text-muted-foreground text-xs">
			<Lock className="size-3.5" aria-hidden /> Members only
		</span>
	);
}

export default async function RegistrationsPage({
	searchParams,
}: {
	searchParams: Promise<{ q?: string; status?: string; deleted?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "registration.view")) redirect("/my/events");
	const { q = "", status = "", deleted } = await searchParams;
	const archived = status === "archived";
	const [all, { timezone }] = await Promise.all([
		listRegistrations(user, new Date(), { archived }),
		getChurchPlace(),
	]);
	const needle = q.trim().toLowerCase();
	const rows = all
		.filter((r) => (needle ? r.eventName.toLowerCase().includes(needle) : true))
		.filter((r) =>
			status === "open"
				? r.window.open
				: status === "closed"
					? !r.window.open
					: true,
		);
	const pictures = await signedImageUrls(rows.map((r) => r.imageKey));
	const pic = (r: RegistrationRow) =>
		r.imageKey ? (pictures.get(r.imageKey) ?? null) : null;
	const filtered = Boolean(needle || status);
	const canCreate = can(user, "registration.manage");
	const when = (r: RegistrationRow) =>
		r.startsAt ? formatInCampusTz(r.startsAt, timezone, "date") : "No date";
	const attendees = (r: RegistrationRow) =>
		`${r.confirmed}${r.capacity !== null ? ` / ${r.capacity}` : ""}`;

	return (
		<main className="flex w-full flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h1 className="font-bold font-heading text-3xl">Registrations</h1>
				{canCreate ? (
					<Button asChild>
						<Link href="/registrations/new">
							<Plus className="size-4" aria-hidden /> New registration
						</Link>
					</Button>
				) : null}
			</div>

			{deleted ? (
				<p className="rounded-2xl bg-muted p-3 font-medium">
					Registration deleted.
				</p>
			) : null}
			{archived ? (
				<p className="text-muted-foreground">
					Archived registrations are kept for the records. Open one and tap{" "}
					<strong>Bring back</strong> to put it back on the list.
				</p>
			) : null}

			<section className="overflow-hidden rounded-3xl border border-border bg-card">
				<form
					action="/registrations"
					className="flex flex-col gap-2 border-border border-b p-3 sm:flex-row sm:items-center"
				>
					<label className="flex items-center gap-2 rounded-xl bg-muted px-3 py-1.5 text-sm">
						<span className="font-semibold text-muted-foreground">Show</span>
						<select
							name="status"
							defaultValue={status}
							className="bg-transparent py-0.5 font-medium outline-none"
						>
							<option value="">All upcoming</option>
							<option value="open">Open</option>
							<option value="closed">Closed</option>
							<option value="archived">Archived</option>
						</select>
					</label>
					<label className="flex flex-1 items-center gap-2 rounded-xl border border-border px-3 py-1.5">
						<Search className="size-4 text-muted-foreground" aria-hidden />
						<input
							name="q"
							defaultValue={q}
							placeholder="Search"
							aria-label="Search registrations"
							className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
						/>
					</label>
					<div className="flex gap-2">
						<Button type="submit" variant="outline" size="sm">
							Filter
						</Button>
						{filtered ? (
							<Button asChild variant="ghost" size="sm">
								<Link href="/registrations">Clear</Link>
							</Button>
						) : null}
					</div>
				</form>

				<div className="border-border border-b px-4 py-3 font-bold font-heading text-lg">
					{rows.length} {archived ? "archived" : "active"}{" "}
					{rows.length === 1 ? "registration" : "registrations"}
				</div>

				{rows.length === 0 ? (
					<div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
						<Ticket className="size-8 text-hc-coral" aria-hidden />
						<p className="font-medium">
							{archived && !needle
								? "Nothing archived yet."
								: filtered
									? "Nothing matches."
									: "No registrations right now."}
						</p>
						{!filtered && can(user, "registration.manage") ? (
							<p className="max-w-sm text-muted-foreground text-sm">
								Tap <strong>New registration</strong>. You can connect it to a
								calendar event afterwards from its <strong>Connections</strong>{" "}
								tab.
							</p>
						) : null}
					</div>
				) : (
					<>
						<table className="hidden w-full text-sm md:table">
							<thead>
								<tr className="border-border border-b text-left text-muted-foreground text-xs uppercase tracking-widest">
									<th className="w-36 py-2 pl-4" aria-label="Picture" />
									<th className="py-2 pl-3 font-semibold">Name</th>
									<th className="py-2 font-semibold">Date</th>
									<th className="py-2 font-semibold">Attendees</th>
									<th className="py-2 font-semibold">Visibility</th>
									<th className="py-2 font-semibold">Registration</th>
									<th className="py-2 pr-4 font-semibold">Most recent</th>
								</tr>
							</thead>
							<tbody>
								{rows.map((r) => {
									const st = registrationStatus(r);
									return (
										<tr
											key={r.id}
											className="border-border border-b last:border-0 hover:bg-accent/50"
										>
											<td className="py-3 pl-4">
												<Link
													href={`/registrations/${r.id}`}
													tabIndex={-1}
													aria-hidden
												>
													<Thumb
														url={pic(r)}
														className="aspect-video w-32 rounded-lg"
													/>
												</Link>
											</td>
											<td className="py-3 pr-3 pl-3">
												<Link
													href={`/registrations/${r.id}`}
													className="font-semibold text-base hover:underline"
												>
													{r.eventName}
												</Link>
											</td>
											<td className="py-3 pr-3 whitespace-nowrap">{when(r)}</td>
											<td className="py-3 pr-3 tabular-nums">
												{attendees(r)}
												{r.waitlisted ? (
													<span className="block text-muted-foreground text-xs">
														{r.waitlisted} waiting
													</span>
												) : null}
											</td>
											<td className="py-3 pr-3">
												<Visibility isPublic={r.isPublic} />
											</td>
											<td
												className={`py-3 pr-3 ${st.open ? "" : "text-muted-foreground"}`}
											>
												{st.text}
											</td>
											<td className="py-3 pr-4 text-muted-foreground text-xs">
												{r.lastSignupAt
													? formatInCampusTz(
															r.lastSignupAt,
															timezone,
															"datetime",
														)
													: "—"}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>

						<ul className="flex flex-col divide-y divide-border md:hidden">
							{rows.map((r) => {
								const st = registrationStatus(r);
								return (
									<li key={r.id}>
										<Link
											href={`/registrations/${r.id}`}
											className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50"
										>
											<Thumb
												url={pic(r)}
												className="aspect-video w-20 shrink-0 rounded-lg"
											/>
											<span className="min-w-0 flex-1">
												<span className="block font-semibold">
													{r.eventName}
												</span>
												<span className="block text-muted-foreground text-xs">
													{when(r)} · {attendees(r)} signed up
												</span>
												<span className="mt-1 flex flex-wrap items-center gap-3 text-xs">
													<Visibility isPublic={r.isPublic} />
													<span
														className={st.open ? "" : "text-muted-foreground"}
													>
														{st.text}
													</span>
												</span>
											</span>
										</Link>
									</li>
								);
							})}
						</ul>
					</>
				)}
			</section>
		</main>
	);
}
