// Registrations (leader app, docs/07 § 56, § 97): clean rows — picture,
// name, date · price, a "12 of 40" bar and a status pill. Drafts show how
// far their Set up is. People without registration.view use the members app.

import { Plus, Search, Ticket } from "lucide-react";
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
import { getSetupOverview } from "@/modules/registrations/setup-queries";
import { doneCount, price } from "@/modules/registrations/setup-rules";
import { registrationStatus } from "@/modules/registrations/status";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Registrations" };

function Thumb({ url }: { url: string | null }) {
	const cls = "aspect-video w-20 shrink-0 rounded-xl sm:w-28";
	return url ? (
		// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
		<img src={url} alt="" className={`object-cover ${cls}`} />
	) : (
		<span
			aria-hidden
			className={`flex items-center justify-center bg-hc-coral/15 text-hc-coral ${cls}`}
		>
			<Ticket className="size-6" />
		</span>
	);
}

type Pill = { text: string; cls: string };

function pillFor(r: RegistrationRow): Pill {
	if (r.draft)
		return { text: "Draft", cls: "bg-hc-sun/25 text-hc-ink dark:text-hc-sun" };
	const st = registrationStatus(r);
	if (st.open && r.spotsLeft === 0)
		return { text: "Full", cls: "bg-hc-coral/15 text-hc-coral" };
	if (st.open) return { text: "Open", cls: "bg-hc-teal/15 text-hc-accent" };
	return { text: st.text, cls: "bg-muted text-muted-foreground" };
}

function priceText(r: RegistrationRow): string {
	if (!r.price) return "Free";
	const { min, max } = r.price;
	if (min === max) return price(max);
	return `${min === 0 ? "Free" : price(min)} – ${price(max)}`;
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
					? !r.window.open && !r.draft
					: status === "drafts"
						? r.draft
						: true,
		);
	const pictures = await signedImageUrls(rows.map((r) => r.imageKey));
	const pic = (r: RegistrationRow) =>
		r.imageKey ? (pictures.get(r.imageKey) ?? null) : null;
	const filtered = Boolean(needle || status);
	const canCreate = can(user, "registration.manage");
	const setup = new Map<string, number>();
	if (canCreate) {
		const drafts = await Promise.all(
			rows.filter((r) => r.draft).map((r) => getSetupOverview(user, r.id)),
		);
		for (const o of drafts) if (o) setup.set(o.id, doneCount(o.steps));
	}
	const when = (r: RegistrationRow) =>
		r.startsAt ? formatInCampusTz(r.startsAt, timezone, "date") : "No date";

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
							{canCreate ? <option value="drafts">Drafts</option> : null}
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
								Tap <strong>New registration</strong>. Its Set up walks you
								through each step, including putting it on the calendar, and
								nothing shows in the members app until you publish it.
							</p>
						) : null}
					</div>
				) : (
					<ul className="flex flex-col divide-y divide-border">
						{rows.map((r) => {
							const pill = pillFor(r);
							const steps = setup.get(r.id);
							const pct =
								r.capacity && r.capacity > 0
									? Math.min(100, Math.round((r.confirmed / r.capacity) * 100))
									: null;
							const href =
								r.draft && canCreate
									? `/registrations/${r.id}/configuration`
									: `/registrations/${r.id}`;
							return (
								<li key={r.id}>
									<Link
										href={href}
										className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 sm:gap-4"
									>
										<Thumb url={pic(r)} />
										<span className="min-w-0 flex-1">
											<span className="block truncate font-semibold text-base">
												{r.eventName}
											</span>
											<span className="block text-muted-foreground text-sm">
												{when(r)} · {priceText(r)}
											</span>
											{r.draft ? (
												<span className="mt-1 block text-sm">
													{steps !== undefined
														? `Setup ${steps} of 7`
														: "Not published yet"}
												</span>
											) : (
												<span className="mt-1.5 flex items-center gap-2 text-sm sm:max-w-sm">
													<span className="whitespace-nowrap tabular-nums">
														{r.confirmed}
														{r.capacity !== null ? ` of ${r.capacity}` : ""}{" "}
														signed up
													</span>
													{pct !== null ? (
														<span
															aria-hidden
															className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
														>
															<span
																className={`block h-full rounded-full ${pct >= 100 ? "bg-hc-coral" : "bg-hc-teal"}`}
																style={{ width: `${pct}%` }}
															/>
														</span>
													) : null}
													{r.waitlisted ? (
														<span className="whitespace-nowrap text-muted-foreground">
															+{r.waitlisted} waiting
														</span>
													) : null}
												</span>
											)}
										</span>
										<span
											className={`shrink-0 rounded-full px-3 py-1 font-semibold text-sm ${pill.cls}`}
										>
											{pill.text}
										</span>
									</Link>
								</li>
							);
						})}
					</ul>
				)}
			</section>
		</main>
	);
}
