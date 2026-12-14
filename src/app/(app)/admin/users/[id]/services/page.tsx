// One account's Services access (docs/07 § 96): what they get from their
// teams automatically, a hand-set level, and their teams to change.

import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import {
	addLeaderForUserFormAction,
	addPositionForUserFormAction,
	removeLeaderForUserFormAction,
	removePositionForUserFormAction,
	setServicesAccessFormAction,
} from "@/modules/identity/services-access-actions";
import { getServicesAccess } from "@/modules/identity/services-access-queries";
import {
	LEVEL_HELP,
	LEVEL_LABEL,
	SERVICES_LEVELS,
} from "@/modules/identity/services-access-rules";

export const dynamic = "force-dynamic";

const card = "flex flex-col gap-3 rounded-3xl border border-border bg-card p-5";
const radioCard =
	"flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-3 has-[:checked]:border-hc-teal has-[:checked]:bg-hc-teal/10";
const selectClass =
	"h-11 min-w-0 flex-1 rounded-xl border border-input bg-transparent px-3 text-base";
const row =
	"flex flex-wrap items-center gap-3 rounded-2xl bg-muted/60 px-4 py-3";

export default async function ServicesAccessPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const [{ id }, sp] = await Promise.all([params, searchParams]);
	const viewer = await getCurrentUser();
	const a = await getServicesAccess(viewer, id);
	if (!a) notFound();
	const hidden = (
		<>
			<input type="hidden" name="userId" value={a.id} />
			{a.personId ? (
				<input type="hidden" name="personId" value={a.personId} />
			) : null}
		</>
	);

	return (
		<main className="flex w-full max-w-3xl flex-col gap-5">
			<BackLink href="/admin/users">Users & roles</BackLink>
			<div>
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					Services access
				</h1>
				<p className="text-muted-foreground">
					{a.name} · {a.email}
				</p>
			</div>

			{sp.msg ? (
				<p
					role="alert"
					className="rounded-2xl bg-destructive/10 px-4 py-3 text-destructive"
				>
					{sp.msg}
				</p>
			) : sp.done ? (
				<p className="rounded-2xl bg-hc-teal/15 px-4 py-3 text-hc-accent">
					{sp.done}
				</p>
			) : null}

			<section className={`${card} border-hc-teal/40`}>
				<h2 className="font-semibold text-muted-foreground text-sm">
					What they can do now
				</h2>
				<p className="font-semibold text-lg">{a.summary}</p>
			</section>

			{a.role === "admin" ? (
				<p className="text-muted-foreground">
					Admins always have everything in Services.
				</p>
			) : (
				<form action={setServicesAccessFormAction} className={card}>
					{hidden}
					<h2 className="font-semibold text-lg">Access level</h2>
					<p className="text-muted-foreground text-sm">
						Leave it on Automatic and their access follows their teams. Pick
						another level to give more or less by hand.
					</p>
					{SERVICES_LEVELS.map((l) => (
						<label key={l} className={radioCard}>
							<input
								type="radio"
								name="level"
								value={l}
								defaultChecked={a.level === l}
								className="mt-1 size-5"
							/>
							<span>
								<span className="block font-semibold">{LEVEL_LABEL[l]}</span>
								<span className="block text-muted-foreground text-sm">
									{LEVEL_HELP[l]}
								</span>
							</span>
						</label>
					))}
					<Button type="submit" className="w-fit">
						Save access
					</Button>
				</form>
			)}

			{!a.personId ? (
				<p className={card}>
					This account isn't linked to a church record yet, so it can't be put
					on a team. It links when they sign in with the email on their record.
				</p>
			) : a.isMinor ? (
				<p className={card}>
					Under 18: add them to positions from the team's page. Team leaders
					must be adults.
				</p>
			) : (
				<>
					<section className={card}>
						<h2 className="font-semibold text-lg">Team leader of</h2>
						{a.leads.length === 0 ? (
							<p className="text-muted-foreground text-sm">No teams.</p>
						) : (
							a.leads.map((l) => (
								<form
									key={l.teamId}
									action={removeLeaderForUserFormAction}
									className={row}
								>
									{hidden}
									<input type="hidden" name="teamId" value={l.teamId} />
									<span className="min-w-0 flex-1 font-semibold">
										{l.teamName}
									</span>
									<Button type="submit" variant="outline" size="sm">
										Remove
									</Button>
								</form>
							))
						)}
						{a.teamChoices.length ? (
							<form
								action={addLeaderForUserFormAction}
								className="flex flex-wrap gap-2"
							>
								{hidden}
								<select
									name="teamId"
									required
									aria-label="Team to lead"
									className={selectClass}
								>
									{a.teamChoices.map((t) => (
										<option key={t.id} value={t.id}>
											{t.name}
										</option>
									))}
								</select>
								<Button type="submit" variant="outline">
									Make team leader
								</Button>
							</form>
						) : null}
					</section>

					<section className={card}>
						<h2 className="font-semibold text-lg">Serves on</h2>
						{a.positions.length === 0 ? (
							<p className="text-muted-foreground text-sm">
								Not on any team yet.
							</p>
						) : (
							a.positions.map((p) => (
								<form
									key={p.positionId}
									action={removePositionForUserFormAction}
									className={row}
								>
									{hidden}
									<input type="hidden" name="positionId" value={p.positionId} />
									<span className="min-w-0 flex-1">
										<span className="block font-semibold">
											{p.positionName}
										</span>
										<span className="block text-muted-foreground text-sm">
											{p.teamName}
										</span>
									</span>
									<Button type="submit" variant="outline" size="sm">
										Take off
									</Button>
								</form>
							))
						)}
						{a.positionChoices.length ? (
							<form
								action={addPositionForUserFormAction}
								className="flex flex-wrap gap-2"
							>
								{hidden}
								<select
									name="positionId"
									required
									aria-label="Position"
									className={selectClass}
								>
									{a.positionChoices.map((p) => (
										<option key={p.id} value={p.id}>
											{p.teamName} · {p.name}
										</option>
									))}
								</select>
								<Button type="submit" variant="outline">
									Add to team
								</Button>
							</form>
						) : null}
						<p className="text-muted-foreground text-xs">
							Taking someone off a position doesn't remove spots they're already
							scheduled for.
						</p>
					</section>
				</>
			)}
		</main>
	);
}
