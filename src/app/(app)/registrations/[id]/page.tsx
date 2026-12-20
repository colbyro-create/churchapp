// Registrations tab (leader app, docs/07 § 56): Active / Cancelled /
// Waitlist on the left; a search, "N attendees", New registration and the
// attendee table (#, submitted, first, last, selection, answers, ⋮).

import { Lock, MoreVertical, Plus, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pillLink } from "@/components/big-tabs";
import { Menu } from "@/components/menu";
import { menuItem } from "@/components/menu-item";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	cancelRegistrantFormAction,
	confirmRegistrantFormAction,
} from "@/modules/registrations/actions";
import { listWaitingApproval } from "@/modules/registrations/approval-queries";
import { AddPeopleForm } from "@/modules/registrations/components/add-people-form";
import { ApprovalQueue } from "@/modules/registrations/components/approval-queue";
import { signupMoney } from "@/modules/registrations/money-queries";
import {
	getRoster,
	type RosterRow,
	searchPeopleToAdd,
} from "@/modules/registrations/queries";
import { submissionLabel } from "@/modules/registrations/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Registrations" };

const LISTS = [
	{ key: "active", label: "Active" },
	{ key: "cancelled", label: "Cancelled" },
	{ key: "waitlist", label: "Waitlist" },
] as const;
type ListKey = (typeof LISTS)[number]["key"];

export default async function RegistrationRosterPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{
		s?: string;
		q?: string;
		add?: string;
		find?: string;
	}>;
}) {
	const user = await getCurrentUser();
	const { id } = await params;
	const sp = await searchParams;
	const list: ListKey = LISTS.some((l) => l.key === sp.s)
		? (sp.s as ListKey)
		: "active";
	const q = (sp.q ?? "").trim();
	const r = await getRoster(user, id);
	if (!r) notFound();
	const [{ timezone }, waitingOk] = await Promise.all([
		getChurchPlace(),
		listWaitingApproval(user, id),
	]);
	const canEdit = can(user, "registration.edit");
	const canLink = can(user, "people.read");
	const base = `/registrations/${r.id}`;
	const counts: Record<ListKey, number> = {
		active: r.confirmed,
		cancelled: r.cancelled,
		waitlist: r.waitlisted,
	};
	const status = {
		active: "confirmed",
		cancelled: "cancelled",
		waitlist: "waitlisted",
	}[list];
	const needle = q.toLowerCase();
	const rows = r.rows
		.filter((x) => x.status === status)
		.filter((x) =>
			needle
				? `${x.name} ${x.submissionNumber ?? ""}`.toLowerCase().includes(needle)
				: true,
		);
	const here = `${base}?s=${list}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
	const adding = canEdit && sp.add === "1";
	const find = (sp.find ?? "").trim();
	const inIds = new Set(
		r.rows.filter((x) => x.status !== "cancelled").map((x) => x.personId),
	);
	const found =
		adding && find.length >= 2
			? (await searchPeopleToAdd(user, find)).filter((p) => !inIds.has(p.id))
			: [];
	const showSelection = r.selections.some((s) => s.id !== "");
	const answered = (x: RosterRow) =>
		r.questions.filter((qq) => x.answers[qq.id]).length;

	return (
		<div className="flex flex-col gap-5 md:flex-row md:items-start">
			<nav aria-label="Lists" className="md:w-48 md:shrink-0">
				<ul className="-mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:flex-col md:px-0">
					{LISTS.map((l) => {
						const on = l.key === list;
						return (
							<li key={l.key}>
								<Link
									href={`${base}?s=${l.key}`}
									aria-current={on ? "page" : undefined}
									className={`flex shrink-0 items-center justify-between gap-4 rounded-xl px-3 py-2 text-sm ${
										on
											? "bg-hc-teal/15 font-semibold text-hc-teal-dark dark:text-hc-teal"
											: "hover:bg-accent"
									}`}
								>
									{l.label}
									<span className="tabular-nums">{counts[l.key]}</span>
								</Link>
							</li>
						);
					})}
				</ul>
			</nav>

			<div className="flex min-w-0 flex-1 flex-col gap-4">
				<ApprovalQueue
					registrationId={r.id}
					rows={waitingOk}
					timezone={timezone}
					canEdit={canEdit}
				/>
				{adding ? (
					<section
						id="add"
						className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4"
					>
						<div className="flex items-center justify-between gap-2">
							<h2 className="font-bold font-heading">New registration</h2>
							<Link href={here} className={`${pillLink}`}>
								Done
							</Link>
						</div>
						<form className="flex gap-2" action={base}>
							<input type="hidden" name="add" value="1" />
							<input type="hidden" name="s" value={list} />
							<label htmlFor="add-q" className="sr-only">
								Find someone
							</label>
							<input
								id="add-q"
								name="find"
								defaultValue={find}
								placeholder="Find someone by name"
								className="h-10 min-w-0 flex-1 rounded-xl border border-input bg-transparent px-3 text-base md:text-sm"
							/>
							<Button type="submit" variant="outline">
								<Search className="size-4" aria-hidden /> Find
							</Button>
						</form>
						{find.length >= 2 ? (
							found.length ? (
								<AddPeopleForm
									registrationId={r.id}
									people={found}
									hasCapacity={
										r.capacity !== null ||
										r.selections.some((s) => s.capacity !== null)
									}
									selections={r.selections.filter((s) => s.id !== "")}
									addOns={(await signupMoney(r.id)).addOns}
								/>
							) : (
								<p className="text-muted-foreground text-sm">
									Nobody new matches “{find}”.
								</p>
							)
						) : null}
					</section>
				) : null}

				<section className="rounded-3xl border border-border bg-card">
					<form action={base} className="border-border border-b p-3">
						<input type="hidden" name="s" value={list} />
						<label className="flex items-center gap-2 rounded-xl border border-border px-3 py-1.5">
							<Search className="size-4 text-muted-foreground" aria-hidden />
							<input
								name="q"
								defaultValue={q}
								placeholder="Search by name or #"
								aria-label="Search by name or number"
								className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
							/>
						</label>
					</form>
					<div className="flex flex-wrap items-center justify-between gap-2 border-border border-b px-4 py-3">
						<h2 className="font-bold font-heading text-lg">
							{rows.length} {rows.length === 1 ? "attendee" : "attendees"}
							{r.capacity !== null && list === "active" ? (
								<span className="font-normal text-muted-foreground text-sm">
									{" "}
									of {r.capacity} spots
								</span>
							) : null}
						</h2>
						{canEdit && !adding ? (
							<Button asChild size="sm">
								<Link href={`${base}?s=${list}&add=1#add`}>
									<Plus className="size-4" aria-hidden /> New registration
								</Link>
							</Button>
						) : null}
					</div>

					{rows.length === 0 ? (
						<p className="px-4 py-8 text-center text-muted-foreground text-sm">
							{q
								? "Nobody matches."
								: list === "active"
									? "Nobody yet."
									: "Nobody here."}
						</p>
					) : (
						<>
							<table className="hidden w-full text-sm md:table">
								<thead>
									<tr className="border-border border-b text-left text-muted-foreground text-xs uppercase tracking-widest">
										<th className="py-2 pl-4 font-semibold">#</th>
										<th className="py-2 font-semibold">
											{list === "waitlist" ? "In line" : "Submitted"}
										</th>
										<th className="py-2 font-semibold">First name</th>
										<th className="py-2 font-semibold">Last name</th>
										{showSelection ? (
											<th className="py-2 font-semibold">Selection</th>
										) : null}
										{r.showAnswers && r.questions.length ? (
											<th className="py-2 font-semibold">Questions</th>
										) : null}
										<th className="w-12 py-2 pr-4" aria-label="Actions" />
									</tr>
								</thead>
								<tbody>
									{rows.map((x) => (
										<tr
											key={x.id}
											className={`border-border border-b last:border-0 hover:bg-accent/50 ${
												list === "active"
													? "shadow-[inset_4px_0_0_var(--color-hc-teal)]"
													: ""
											}`}
										>
											<td className="py-2.5 pl-4 tabular-nums">
												{x.submissionId ? (
													<Link
														href={`${base}/submissions/${x.submissionId}`}
														className="font-medium text-hc-accent hover:underline"
													>
														{submissionLabel(x.submissionNumber)}
													</Link>
												) : (
													"—"
												)}
											</td>
											<td className="py-2.5 pr-3 whitespace-nowrap">
												{list === "waitlist" && x.position
													? `#${x.position}`
													: formatInCampusTz(x.signedUpAt, timezone, "date")}
											</td>
											{x.hidden ? (
												<td
													colSpan={2}
													className="py-2.5 pr-3 text-muted-foreground"
												>
													<span className="flex items-center gap-1.5">
														<Lock className="size-3.5" aria-hidden /> Child
														(hidden)
													</span>
												</td>
											) : (
												<>
													<td className="py-2.5 pr-3">{x.firstName}</td>
													<td className="py-2.5 pr-3">{x.lastName}</td>
												</>
											)}
											{showSelection ? (
												<td className="py-2.5 pr-3">{x.selection}</td>
											) : null}
											{r.showAnswers && r.questions.length ? (
												<td className="py-2.5 pr-3 tabular-nums text-muted-foreground">
													{x.hidden
														? "—"
														: `${answered(x)} / ${r.questions.length}`}
												</td>
											) : null}
											<td className="py-2.5 pr-4 text-right">
												<RowMenu
													x={x}
													base={base}
													here={here}
													canEdit={canEdit}
													canLink={canLink}
												/>
											</td>
										</tr>
									))}
								</tbody>
							</table>

							<ul className="flex flex-col divide-y divide-border md:hidden">
								{rows.map((x) => (
									<li key={x.id} className="flex items-center gap-3 px-4 py-3">
										<div className="min-w-0 flex-1">
											<p className="font-medium">
												{x.hidden ? (
													<span className="flex items-center gap-1.5 text-muted-foreground">
														<Lock className="size-3.5" aria-hidden /> Child
														(hidden)
													</span>
												) : (
													x.name
												)}
											</p>
											<p className="text-muted-foreground text-xs">
												{x.submissionId ? (
													<Link
														href={`${base}/submissions/${x.submissionId}`}
														className="text-hc-accent hover:underline"
													>
														{submissionLabel(x.submissionNumber)}
													</Link>
												) : null}
												{showSelection ? ` · ${x.selection}` : ""}
												{list === "waitlist" && x.position
													? ` · #${x.position} in line`
													: ""}
											</p>
										</div>
										<RowMenu
											x={x}
											base={base}
											here={here}
											canEdit={canEdit}
											canLink={canLink}
										/>
									</li>
								))}
							</ul>
						</>
					)}
				</section>
			</div>
		</div>
	);
}

function RowMenu(p: {
	x: RosterRow;
	base: string;
	here: string;
	canEdit: boolean;
	canLink: boolean;
}) {
	const { x } = p;
	return (
		<Menu
			label={
				<>
					<MoreVertical className="size-4" aria-hidden />
					<span className="sr-only">Options for {x.name}</span>
				</>
			}
			summaryClassName="justify-center rounded-lg p-1.5 hover:bg-accent"
		>
			{x.submissionId ? (
				<Link
					href={`${p.base}/submissions/${x.submissionId}`}
					className={menuItem}
				>
					Open registration
				</Link>
			) : null}
			{p.canEdit && x.status === "waitlisted" ? (
				<form action={confirmRegistrantFormAction}>
					<input type="hidden" name="id" value={x.id} />
					<input type="hidden" name="back" value={p.here} />
					<button type="submit" className={menuItem}>
						Let in now
					</button>
				</form>
			) : null}
			{p.canEdit && x.status !== "cancelled" ? (
				<form action={cancelRegistrantFormAction}>
					<input type="hidden" name="id" value={x.id} />
					<input type="hidden" name="back" value={p.here} />
					<button type="submit" className={`${menuItem} text-destructive`}>
						Cancel
					</button>
				</form>
			) : null}
			{p.canLink && x.personId && !x.hidden ? (
				<Link href={`/people/${x.personId}`} className={menuItem}>
					Profile
				</Link>
			) : null}
		</Menu>
	);
}
