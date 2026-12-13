// Assignments tab (docs/07 § 58): put people in places — cabins, buses,
// small groups. Everyone who can see the registration sees the board;
// changing places needs registration.edit. Kinds and places are set up under
// Configuration → Assignments.

import type { Metadata } from "next";
import Link from "next/link";
import { pillLink } from "@/components/big-tabs";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	BulkPlaceForm,
	PlaceSelect,
} from "@/modules/registrations/components/extras-forms";
import { getAssignmentsBoard } from "@/modules/registrations/extras-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Assignments · Registration" };

export default async function AssignmentsPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ place?: string }>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const { place = "" } = await searchParams;
	const { types, rows } = await getAssignmentsBoard(user, id);
	const edit = can(user, "registration.edit");
	const manage = can(user, "registration.manage");

	if (!types.length) {
		return (
			<div className="flex flex-col items-start gap-3 rounded-3xl border border-border bg-card p-6">
				<h2 className="font-bold font-heading text-xl">Assignments</h2>
				<p className="max-w-prose text-muted-foreground text-sm">
					Put people into cabins, buses, rooms or small groups. First add the
					kinds of assignment and their places.
				</p>
				{manage ? (
					<Link
						href={`/registrations/${id}/configuration/assignments`}
						className="rounded-xl bg-primary px-4 py-2 font-medium text-primary-foreground text-sm"
					>
						Set up assignments
					</Link>
				) : (
					<p className="text-sm">Ask a registration manager to set them up.</p>
				)}
			</div>
		);
	}

	// Filter by one place ("typeId:optionId") or "typeId:" = not placed yet.
	const [fType, fOpt] = place.split(":");
	const shown = place
		? rows.filter((r) => (r.places[fType] ?? "") === (fOpt ?? ""))
		: rows;

	return (
		<div className="flex flex-col gap-5 md:flex-row md:items-start">
			<nav aria-label="Places" className="flex shrink-0 flex-col gap-4 md:w-56">
				<Link
					href={`/registrations/${id}/assignments`}
					className={`flex justify-between rounded-xl px-3 py-2 text-sm ${!place ? "bg-hc-teal/15 font-semibold text-hc-accent" : "hover:bg-accent"}`}
				>
					Everyone <span>{rows.length}</span>
				</Link>
				{types.map((t) => {
					const unplaced = rows.filter((r) => !r.places[t.id]).length;
					return (
						<div key={t.id} className="flex flex-col gap-0.5">
							<p className="px-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
								{t.name}
							</p>
							{t.options.map((o) => {
								const key = `${t.id}:${o.id}`;
								return (
									<Link
										key={o.id}
										href={`?place=${key}`}
										className={`flex justify-between gap-2 rounded-xl px-3 py-1.5 text-sm ${place === key ? "bg-hc-teal/15 font-semibold text-hc-accent" : "hover:bg-accent"}`}
									>
										<span className="truncate">{o.name}</span>
										<span className="tabular-nums">
											{o.taken}
											{o.capacity !== null ? `/${o.capacity}` : ""}
										</span>
									</Link>
								);
							})}
							<Link
								href={`?place=${t.id}:`}
								className={`flex justify-between rounded-xl px-3 py-1.5 text-sm ${place === `${t.id}:` ? "bg-hc-teal/15 font-semibold text-hc-accent" : "text-muted-foreground hover:bg-accent"}`}
							>
								Not placed <span className="tabular-nums">{unplaced}</span>
							</Link>
						</div>
					);
				})}
				{manage ? (
					<Link
						href={`/registrations/${id}/configuration/assignments`}
						className={`${pillLink}`}
					>
						Edit kinds and places
					</Link>
				) : null}
			</nav>
			<div className="flex min-w-0 flex-1 flex-col gap-3">
				{edit && shown.length ? (
					<BulkPlaceForm registrationId={id} types={types} />
				) : null}
				<div className="overflow-x-auto rounded-3xl border border-border bg-card">
					<table className="w-full text-sm">
						<thead className="border-border border-b text-left text-muted-foreground text-xs uppercase tracking-wide">
							<tr>
								{edit ? (
									<th className="w-10 px-3 py-3">
										<span className="sr-only">Pick</span>
									</th>
								) : null}
								<th className="px-3 py-3">Name</th>
								<th className="px-3 py-3">Selection</th>
								{types.map((t) => (
									<th key={t.id} className="px-3 py-3">
										{t.name}
									</th>
								))}
							</tr>
						</thead>
						<tbody className="divide-y divide-border">
							{shown.map((r) => (
								<tr key={r.id}>
									{edit ? (
										<td className="px-3 py-2">
											<input
												type="checkbox"
												name="pick"
												value={r.id}
												form="bulk-place"
												aria-label={`Pick ${r.first} ${r.last}`}
												className="size-4 accent-[var(--color-hc-teal)]"
											/>
										</td>
									) : null}
									<td className="px-3 py-2">
										<span className="font-medium">
											{r.first} {r.last}
										</span>
										{r.status === "waitlisted" ? (
											<span className="ml-2 rounded-full bg-hc-sun/40 px-2 py-0.5 text-xs">
												Waitlist
											</span>
										) : null}
									</td>
									<td className="px-3 py-2 text-muted-foreground">
										{r.selection}
									</td>
									{types.map((t) => (
										<td key={t.id} className="px-3 py-2">
											{edit ? (
												<PlaceSelect
													registrationId={id}
													registrantId={r.id}
													type={t}
													value={r.places[t.id] ?? ""}
													label={`${t.name} for ${r.first} ${r.last}`}
												/>
											) : (
												(t.options.find((o) => o.id === r.places[t.id])?.name ??
												"—")
											)}
										</td>
									))}
								</tr>
							))}
							{!shown.length ? (
								<tr>
									<td
										colSpan={3 + types.length}
										className="px-3 py-8 text-center text-muted-foreground"
									>
										No one here yet.
									</td>
								</tr>
							) : null}
						</tbody>
					</table>
				</div>
			</div>
		</div>
	);
}
