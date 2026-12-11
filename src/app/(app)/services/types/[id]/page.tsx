// A service type (docs/07 § 59): Templates (default), Upcoming plans and
// Settings tabs. Templates give new plans their order and team needs.

import { FileText, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { getChurchPlace } from "@/modules/calendar/queries";
import { fieldCls, Msg } from "@/modules/service-planning/components/plan-ui";
import {
	createTemplateFormAction,
	setServiceTypeActiveFormAction,
	setServiceTypeTeamsFormAction,
	updateServiceTypeFormAction,
} from "@/modules/service-planning/plans-actions";
import {
	getServiceType,
	listTypeTeams,
} from "@/modules/service-planning/plans-queries";
import { TypeFields } from "../type-form";

export const metadata: Metadata = { title: "Service type" };
export const dynamic = "force-dynamic";

const TABS = [
	{ key: "templates", label: "Templates" },
	{ key: "plans", label: "Upcoming plans" },
	{ key: "teams", label: "Teams" },
	{ key: "settings", label: "Settings" },
] as const;

export default async function ServiceTypePage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ tab?: string; msg?: string }>;
}) {
	const [{ id }, sp] = await Promise.all([params, searchParams]);
	const user = await getCurrentUser();
	const t = await getServiceType(user, id);
	if (!t) notFound();
	const { timezone } = await getChurchPlace();
	const tab = TABS.find((x) => x.key === sp.tab)?.key ?? "templates";
	const canTemplates = can(user, "serviceplan.update");
	const canManage = can(user, "servicetype.manage");
	const here = `/services/types/${t.id}`;
	const typeTeams = tab === "teams" ? await listTypeTeams(user, t.id) : null;

	return (
		<main className="mx-auto flex w-full max-w-4xl flex-col gap-5">
			<div className="flex flex-wrap items-end gap-3">
				<div className="min-w-0">
					<Link
						href="/services"
						className="text-muted-foreground text-sm hover:underline"
					>
						← Services
					</Link>
					<h1 className="font-heading font-extrabold text-2xl tracking-tight">
						{t.name}
					</h1>
					<div className="mt-1 flex flex-wrap gap-2 text-xs">
						{t.defaultTime ? (
							<span className="rounded border px-1.5 py-0.5">
								Usually {t.defaultTime}
							</span>
						) : null}
						{!t.isActive ? (
							<span className="rounded bg-muted px-1.5 py-0.5">Archived</span>
						) : null}
					</div>
				</div>
				{can(user, "serviceplan.create") && t.isActive ? (
					<Button asChild size="sm" className="ml-auto">
						<Link href={`/services/new?type=${t.id}`}>
							<Plus className="size-4" aria-hidden="true" />
							Add plan
						</Link>
					</Button>
				) : null}
			</div>

			<nav className="flex gap-1 border-b" aria-label="Service type">
				{TABS.map((x) => (
					<Link
						key={x.key}
						href={`${here}?tab=${x.key}`}
						aria-current={tab === x.key ? "page" : undefined}
						className={`-mb-px rounded-t-lg border px-3 py-2 text-sm ${tab === x.key ? "border-b-background bg-background font-medium" : "border-transparent text-muted-foreground hover:text-foreground"}`}
					>
						{x.label}
					</Link>
				))}
			</nav>

			<Msg msg={sp.msg} />

			{tab === "templates" ? (
				<section className="flex flex-col gap-4">
					<p className="text-muted-foreground text-sm">
						A template is a starting order of service and the number of people
						each position needs. Pick one when you add a plan — or open any plan
						and choose <span className="font-medium">Save as template</span>.
					</p>
					{t.templates.length ? (
						<ul className="divide-y overflow-hidden rounded-2xl border bg-card">
							{t.templates.map((x) => (
								<li key={x.id}>
									<Link
										href={`/services/templates/${x.id}`}
										className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
									>
										<FileText
											className="size-4 text-muted-foreground"
											aria-hidden="true"
										/>
										<span className="flex-1 font-medium">{x.name}</span>
										<span className="text-muted-foreground text-xs">
											{x.itemCount === 1 ? "1 item" : `${x.itemCount} items`}
										</span>
									</Link>
								</li>
							))}
						</ul>
					) : (
						<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
							No templates yet.
						</p>
					)}
					{canTemplates ? (
						<form
							action={createTemplateFormAction}
							className="flex flex-wrap items-end gap-2 rounded-2xl border bg-card p-3"
						>
							<input type="hidden" name="serviceTypeId" value={t.id} />
							<input
								type="hidden"
								name="back"
								value={`${here}?tab=templates`}
							/>
							<label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
								<span className="font-medium">New template</span>
								<input
									name="name"
									required
									maxLength={80}
									placeholder="Standard Sunday"
									className={fieldCls}
								/>
							</label>
							<Button type="submit" size="sm">
								Create template
							</Button>
						</form>
					) : null}
				</section>
			) : null}

			{tab === "plans" ? (
				t.plans.length ? (
					<ul className="divide-y overflow-hidden rounded-2xl border bg-card">
						{t.plans.map((p) => (
							<li key={p.id}>
								<Link
									href={`/services/${p.id}`}
									className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
								>
									<span className="flex-1 font-medium">
										{formatInCampusTz(p.startsAt, timezone, "longDate")}
									</span>
									<span className="text-muted-foreground text-sm">
										{p.seriesTitle ?? ""}
									</span>
								</Link>
							</li>
						))}
					</ul>
				) : (
					<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
						No upcoming plans.
					</p>
				)
			) : null}

			{typeTeams ? (
				<form
					action={setServiceTypeTeamsFormAction}
					className="flex max-w-lg flex-col gap-3 rounded-2xl border bg-card p-4"
				>
					<input type="hidden" name="id" value={t.id} />
					<input type="hidden" name="back" value={`${here}?tab=teams`} />
					<div>
						<h2 className="font-semibold">Teams at {t.name}</h2>
						<p className="text-muted-foreground text-sm">
							Tick the teams that serve at this service. Plans, templates and
							the matrix only show these teams.
							{typeTeams.allTeams
								? " Nothing ticked yet, so every team shows."
								: ""}
						</p>
					</div>
					{typeTeams.teams.length === 0 ? (
						<p className="text-muted-foreground text-sm">
							No teams yet.{" "}
							<Link href="/services/teams" className="underline">
								Add a team
							</Link>
						</p>
					) : (
						<ul className="flex flex-col divide-y rounded-xl border">
							{typeTeams.teams.map((team) => (
								<li key={team.id}>
									<label className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
										<input
											type="checkbox"
											name="team"
											value={team.id}
											defaultChecked={team.chosen}
											disabled={!canManage}
											className="size-5 accent-primary"
										/>
										<span className="flex-1 font-medium">{team.name}</span>
										<span className="text-muted-foreground text-xs">
											{team.positionCount === 1
												? "1 position"
												: `${team.positionCount} positions`}
										</span>
									</label>
								</li>
							))}
						</ul>
					)}
					{canManage ? (
						<Button type="submit" className="self-start">
							Save teams
						</Button>
					) : (
						<p className="text-muted-foreground text-xs">
							Only people who manage Services can change this.
						</p>
					)}
				</form>
			) : null}

			{tab === "settings" ? (
				canManage ? (
					<div className="flex flex-col gap-4">
						<form
							action={updateServiceTypeFormAction}
							className="flex max-w-lg flex-col gap-4 rounded-2xl border bg-card p-4"
						>
							<input type="hidden" name="id" value={t.id} />
							<input type="hidden" name="back" value={`${here}?tab=settings`} />
							<TypeFields t={t} />
							<Button type="submit" className="self-start">
								Save
							</Button>
						</form>
						<form
							action={setServiceTypeActiveFormAction}
							className="flex max-w-lg items-center gap-3 rounded-2xl border bg-card p-4 text-sm"
						>
							<input type="hidden" name="id" value={t.id} />
							<input
								type="hidden"
								name="active"
								value={t.isActive ? "false" : "true"}
							/>
							<input type="hidden" name="back" value={`${here}?tab=settings`} />
							<p className="flex-1 text-muted-foreground">
								{t.isActive
									? "Archiving hides this type from Services. Its plans stay."
									: "This type is archived."}
							</p>
							<Button type="submit" size="sm" variant="outline">
								{t.isActive ? "Archive" : "Restore"}
							</Button>
						</form>
					</div>
				) : (
					<p className="text-muted-foreground text-sm">
						Only people who manage Services can change these settings.
					</p>
				)
			) : null}
		</main>
	);
}
