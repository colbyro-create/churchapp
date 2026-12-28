// Station: find a family by phone or last name (docs/07 § 69).
import { Search, UserPlus } from "lucide-react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getStation, searchFamilies } from "@/modules/attendance/checkin";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export default async function StationSearchPage({
	params,
	searchParams,
}: {
	params: Promise<{ eventId: string }>;
	searchParams: Promise<{ q?: string; msg?: string; done?: string }>;
}) {
	const [{ eventId }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const q = (sp.q ?? "").slice(0, 40);
	const [station, hits] = await Promise.all([
		getStation(user, eventId),
		q ? searchFamilies(user, q) : Promise.resolve([]),
	]);
	return (
		<div className="flex flex-col gap-5">
			<Done msg={sp.done} />
			<Msg msg={sp.msg} />
			{station.session.closed ? (
				<p className="rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4">
					<span className="font-semibold">No check-in today.</span> There's no{" "}
					{station.event.name} service with check-ins on today. To check kids
					in, open today's plan in Services and turn check-ins on.
				</p>
			) : null}
			<form method="get" className="flex gap-2">
				<label htmlFor="q" className="sr-only">
					Phone number or last name
				</label>
				<input
					id="q"
					name="q"
					defaultValue={q}
					autoComplete="off"
					placeholder="Last 4 of phone, or last name"
					className="h-14 min-w-0 flex-1 rounded-2xl border bg-card px-4 text-lg"
				/>
				<button
					type="submit"
					className="flex h-14 items-center gap-2 rounded-2xl bg-primary px-5 font-semibold text-primary-foreground"
				>
					<Search className="size-5" aria-hidden="true" />
					Find
				</button>
			</form>

			{q ? (
				hits.length === 0 ? (
					<p className="rounded-2xl border bg-card p-5 text-muted-foreground">
						No family found for “{q}”. Try another number or spelling, or add
						them as a new family.
					</p>
				) : (
					<ul className="grid gap-3 sm:grid-cols-2">
						{hits.map((h) => (
							<li key={h.householdId}>
								<Link
									href={`/station/${eventId}/family/${h.householdId}`}
									className="flex h-full flex-col gap-1 rounded-2xl border bg-card p-5 hover:bg-muted/50"
								>
									<span className="font-bold text-lg">{h.name}</span>
									{h.adults.length ? (
										<span className="text-muted-foreground text-sm">
											{h.adults.join(", ")}
										</span>
									) : null}
									<span className="text-sm">
										{h.children.length
											? `Kids: ${h.children.join(", ")}`
											: "No children on record"}
									</span>
								</Link>
							</li>
						))}
					</ul>
				)
			) : null}

			{station.prechecked.length ? (
				<section aria-labelledby="prechecked">
					<h2
						id="prechecked"
						className="mb-2 font-semibold text-muted-foreground text-sm"
					>
						Pre-checked in the app — tap to confirm when they arrive
					</h2>
					<ul className="grid gap-2 sm:grid-cols-2">
						{station.prechecked.map((h) => (
							<li key={h.householdId}>
								<Link
									href={`/station/${eventId}/family/${h.householdId}`}
									className="flex items-center justify-between rounded-2xl border border-primary/50 bg-primary/5 p-4 font-semibold hover:bg-primary/10"
								>
									{h.name}
									<span className="font-normal text-muted-foreground text-sm">
										{h.children} {h.children === 1 ? "child" : "children"}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</section>
			) : null}

			<Link
				href={`/station/${eventId}/new-family`}
				className="flex items-center justify-center gap-2 rounded-2xl border border-dashed p-4 font-semibold"
			>
				<UserPlus className="size-5" aria-hidden="true" />
				New family (first time here)
			</Link>

			<section aria-labelledby="rooms-now">
				<h2
					id="rooms-now"
					className="mb-2 font-semibold text-muted-foreground text-sm"
				>
					Rooms right now
				</h2>
				<ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
					{station.rooms.map((r) => (
						<li key={r.id} className="rounded-2xl border bg-card p-3">
							<p className="font-semibold">{r.name}</p>
							<p className="font-extrabold font-heading text-2xl tabular-nums">
								{r.here}
								{r.capacity ? (
									<span className="font-normal text-muted-foreground text-sm">
										{" "}
										/ {r.capacity}
									</span>
								) : null}
							</p>
							<p className="text-muted-foreground text-xs">{r.ruleText}</p>
						</li>
					))}
				</ul>
			</section>
		</div>
	);
}
