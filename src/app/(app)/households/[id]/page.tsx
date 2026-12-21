import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	addHouseholdMemberFormAction,
	removeHouseholdMemberFormAction,
	renameHouseholdFormAction,
	setHouseholdRoleFormAction,
} from "@/modules/households/actions";
import { getHouseholdForManage } from "@/modules/households/queries";
import {
	HOUSEHOLD_ROLE_LABEL,
	HOUSEHOLD_ROLES,
	type HouseholdRoleValue,
} from "@/modules/households/schema";
import { displayName, initials } from "@/modules/people/display";
import { listPeople } from "@/modules/people/queries";

export const dynamic = "force-dynamic";

const selectClass =
	"h-11 rounded-xl border border-input bg-transparent px-2.5 text-base focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

function RoleSelect({
	name,
	defaultValue,
}: {
	name: string;
	defaultValue: HouseholdRoleValue;
}) {
	return (
		<select
			name={name}
			defaultValue={defaultValue}
			aria-label="Household role"
			className={selectClass}
		>
			{HOUSEHOLD_ROLES.map((r) => (
				<option key={r} value={r}>
					{HOUSEHOLD_ROLE_LABEL[r]}
				</option>
			))}
		</select>
	);
}

export default async function ManageHouseholdPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ q?: string; error?: string }>;
}) {
	const [{ id }, { q, error }] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	if (!can(user, "household.manage")) redirect("/");
	const household = await getHouseholdForManage(user, id);
	if (!household) notFound();

	const memberIds = new Set(household.members.map((m) => m.id));
	const results = q?.trim()
		? (await listPeople(user, { search: q }))
				.filter((p) => !memberIds.has(p.id))
				.slice(0, 10)
		: [];
	const head = household.members.find(
		(m) => m.id === household.primaryPersonId,
	);

	return (
		<main className="flex w-full flex-col gap-4">
			<BackLink href={head ? `/people/${head.id}` : "/people"}>
				{head ? displayName(head) : "People"}
			</BackLink>

			<h1 className="font-bold text-2xl tracking-tight">{household.name}</h1>

			{error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-destructive text-sm"
				>
					{error}
				</p>
			) : null}

			<section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
				<h2 className="mb-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
					Members
				</h2>
				{household.members.length === 0 ? (
					<p className="text-muted-foreground text-sm">No one here yet.</p>
				) : (
					<ul className="divide-y divide-border">
						{household.members.map((m) => (
							<li key={m.id} className="flex flex-col gap-2 py-3">
								<Link
									href={`/people/${m.id}`}
									className="flex items-center gap-3 font-medium hover:underline"
								>
									<span
										aria-hidden
										className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/15 font-semibold text-primary text-xs"
									>
										{initials(m)}
									</span>
									<span className="min-w-0 truncate">{displayName(m)}</span>
								</Link>
								<div className="flex items-center gap-1 sm:pl-12">
									<form
										action={setHouseholdRoleFormAction}
										className="flex flex-1 items-center gap-1.5"
									>
										<input
											type="hidden"
											name="householdId"
											value={household.id}
										/>
										<input type="hidden" name="personId" value={m.id} />
										<RoleSelect name="role" defaultValue={m.role} />
										<Button
											type="submit"
											size="sm"
											variant="outline"
											className="rounded-full"
										>
											Save
										</Button>
									</form>
									<form action={removeHouseholdMemberFormAction}>
										<input
											type="hidden"
											name="householdId"
											value={household.id}
										/>
										<input type="hidden" name="personId" value={m.id} />
										<Button
											type="submit"
											size="sm"
											variant="ghost"
											className="rounded-full text-destructive"
										>
											Remove
										</Button>
									</form>
								</div>
							</li>
						))}
					</ul>
				)}
			</section>

			<section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
				<h2 className="mb-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
					Add someone
				</h2>
				<form method="get" className="flex gap-2">
					<Input
						name="q"
						placeholder="Search by name or email"
						defaultValue={q ?? ""}
						className="h-10 rounded-xl"
					/>
					<Button type="submit" variant="outline" className="h-10 rounded-full">
						Search
					</Button>
				</form>
				{q?.trim() ? (
					results.length === 0 ? (
						<p className="mt-3 text-muted-foreground text-sm">
							No one found. Add them on the People page first, then come back.
						</p>
					) : (
						<ul className="mt-2 divide-y divide-border">
							{results.map((p) => (
								<li
									key={p.id}
									className="flex flex-wrap items-center gap-3 py-3"
								>
									<span className="min-w-0 flex-1 truncate">
										{displayName(p)}
									</span>
									{p.householdId ? (
										<span className="text-muted-foreground text-xs">
											In another household — adding moves them here
										</span>
									) : null}
									{
										<form
											action={addHouseholdMemberFormAction}
											className="flex items-center gap-1.5"
										>
											<input
												type="hidden"
												name="householdId"
												value={household.id}
											/>
											<input type="hidden" name="personId" value={p.id} />
											<RoleSelect name="role" defaultValue="adult" />
											<Button type="submit" size="sm" className="rounded-full">
												{p.householdId ? "Move here" : "Add"}
											</Button>
										</form>
									}
								</li>
							))}
						</ul>
					)
				) : null}
			</section>

			<section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
				<h2 className="mb-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
					Household name
				</h2>
				<form action={renameHouseholdFormAction} className="flex gap-2">
					<input type="hidden" name="householdId" value={household.id} />
					<Input
						name="name"
						defaultValue={household.name}
						required
						aria-label="Household name"
						className="h-10 rounded-xl"
					/>
					<Button type="submit" variant="outline" className="h-10 rounded-full">
						Rename
					</Button>
				</form>
			</section>
		</main>
	);
}
