import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { AppRole, ModuleGrants } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { siteOrigin } from "@/lib/site-origin";
import {
	revokeInviteFormAction,
	setModuleGrantsFormAction,
	updateUserRoleFormAction,
} from "@/modules/identity/actions";
import { InviteForm } from "@/modules/identity/components/invite-form";
import { listPendingInvites, listUsers } from "@/modules/identity/queries";
import { APP_MODULES } from "@/modules/identity/schema";
import { LEVEL_LABEL } from "@/modules/identity/services-access-rules";

export const dynamic = "force-dynamic";

const ROLE_LABEL: Record<AppRole, string> = {
	admin: "Admin",
	staff: "Staff",
	planner: "Planner (legacy)",
	leader: "Leader",
	volunteer: "Volunteer",
	member: "Member",
};

const ROLE_HELP: Record<AppRole, string> = {
	admin: "Everything, including roles and the audit log.",
	staff: "Full access to every area, including children.",
	planner: "Older role: a leader with Services access.",
	leader: "Only the areas given below.",
	volunteer: "Own schedule and profile; view-only for the areas below.",
	member: "Own info and household only.",
};

const ROLE_CLASS: Record<AppRole, string> = {
	admin: "bg-hc-deep text-white dark:bg-hc-sand dark:text-hc-deep",
	staff: "bg-hc-teal-dark text-white",
	planner: "bg-primary/15 text-primary",
	leader: "bg-primary/15 text-primary",
	volunteer: "bg-primary/10 text-primary",
	member: "bg-muted text-muted-foreground",
};

const ROLE_CHOICES: AppRole[] = [
	"admin",
	"staff",
	"leader",
	"volunteer",
	"member",
];

/** Roles whose access depends on module grants. */
const USES_GRANTS: ReadonlySet<AppRole> = new Set([
	"staff",
	"leader",
	"volunteer",
]);

const MODULE_LABEL: Record<(typeof APP_MODULES)[number], string> = {
	people: "People",
	services: "Services",
	calendar: "Calendar",
	registrations: "Registrations",
	groups: "Groups",
	prayer: "Prayer requests",
	checkins: "Check-ins & attendance",
	present: "Production (lighting + slides)",
	kids: "Kids lessons",
};

const selectClass =
	"h-11 rounded-md border border-input bg-transparent px-2 text-base shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

function GrantsForm({
	userId,
	email,
	grants,
}: {
	userId: string;
	email: string;
	grants: ModuleGrants;
}) {
	return (
		<form
			action={setModuleGrantsFormAction}
			className="flex flex-col gap-3 border-border border-t pt-3"
		>
			<input type="hidden" name="userId" value={userId} />
			<p className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
				Access to areas
			</p>
			<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
				{APP_MODULES.map((m) => (
					<label key={m} className="flex flex-col gap-1 text-sm">
						<span>{MODULE_LABEL[m]}</span>
						<select
							name={`grant_${m}`}
							defaultValue={grants[m] ?? "none"}
							aria-label={`${MODULE_LABEL[m]} access for ${email}`}
							className={selectClass}
						>
							<option value="none">No access</option>
							{m === "present" || m === "kids" ? (
								<>
									<option value="view">Viewer</option>
									<option value="edit">Editor</option>
								</>
							) : (
								<>
									<option value="view">View</option>
									<option value="edit">Edit</option>
									<option value="manage">Manage</option>
								</>
							)}
						</select>
					</label>
				))}
			</div>
			<div>
				<Button type="submit" variant="outline" size="sm">
					Save access
				</Button>
			</div>
		</form>
	);
}

export default async function AdminUsersPage() {
	const viewer = await getCurrentUser();
	const [users, invites, origin] = await Promise.all([
		listUsers(viewer),
		listPendingInvites(viewer),
		siteOrigin(),
	]);
	const dateFmt = new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		timeZone: "America/Chicago",
	});

	return (
		<main className="flex flex-col gap-4">
			<div>
				<h2 className="font-heading font-semibold text-lg">Users & roles</h2>
				<p className="text-muted-foreground text-sm">
					Choose what each person can do. Leaders and volunteers only see the
					areas you give them. You can't change your own role — ask another
					admin.
				</p>
			</div>

			<section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
				<div>
					<h3 className="font-heading font-semibold">Invite someone</h3>
					<p className="text-muted-foreground text-sm">
						Staff, leaders and volunteers join by invite. When they sign in with
						this email, their account gets the role you pick here. Invites last
						14 days.
					</p>
				</div>
				<InviteForm origin={origin} />
				{invites.length > 0 ? (
					<div className="flex flex-col gap-2 border-border border-t pt-3">
						<p className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
							Waiting to join
						</p>
						<ul className="flex flex-col gap-2">
							{invites.map((i) => (
								<li
									key={i.id}
									className="flex flex-wrap items-center gap-2 text-sm"
								>
									<span className="min-w-0 flex-1 truncate">{i.email}</span>
									<span
										className={`rounded-full px-2.5 py-0.5 font-medium text-xs ${ROLE_CLASS[i.role]}`}
									>
										{ROLE_LABEL[i.role]}
									</span>
									<span className="text-muted-foreground text-xs">
										until {dateFmt.format(i.expiresAt)}
									</span>
									<form action={revokeInviteFormAction}>
										<input type="hidden" name="inviteId" value={i.id} />
										<Button
											type="submit"
											size="sm"
											variant="ghost"
											aria-label={`Cancel invite for ${i.email}`}
										>
											Cancel
										</Button>
									</form>
								</li>
							))}
						</ul>
					</div>
				) : null}
			</section>

			<ul className="flex flex-col gap-3">
				{users.map((u) => {
					const isSelf = u.id === viewer.id;
					const name = `${u.firstName} ${u.lastName}`.trim() || u.email;
					return (
						<li
							key={u.id}
							className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4"
						>
							<div className="flex flex-wrap items-start gap-3">
								<div className="min-w-0 flex-1">
									<p className="font-medium">
										{u.person ? (
											<Link
												href={`/people/${u.person.id}`}
												className="hover:underline"
											>
												{name}
											</Link>
										) : (
											name
										)}
										{isSelf ? (
											<span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wide">
												you
											</span>
										) : null}
									</p>
									<p className="truncate text-muted-foreground text-sm">
										{u.email}
									</p>
								</div>
								<span
									className={`rounded-full px-2.5 py-0.5 font-medium text-xs ${ROLE_CLASS[u.role]}`}
								>
									{ROLE_LABEL[u.role]}
								</span>
							</div>

							<p className="text-muted-foreground text-xs">
								{ROLE_HELP[u.role]}
							</p>

							{isSelf ? null : (
								<form
									action={updateUserRoleFormAction}
									className="flex flex-wrap items-center gap-2"
								>
									<input type="hidden" name="userId" value={u.id} />
									<select
										name="newRole"
										defaultValue={u.role}
										aria-label={`Change role for ${u.email}`}
										className={selectClass}
									>
										{(u.role === "planner"
											? [...ROLE_CHOICES, "planner" as const]
											: ROLE_CHOICES
										).map((r) => (
											<option key={r} value={r}>
												{ROLE_LABEL[r]}
											</option>
										))}
									</select>
									<Button type="submit" variant="outline" size="sm">
										Save role
									</Button>
								</form>
							)}

							{USES_GRANTS.has(u.role) ? (
								<GrantsForm userId={u.id} email={u.email} grants={u.grants} />
							) : null}

							{u.role === "admin" ? null : (
								<Link
									href={`/admin/users/${u.id}/services`}
									className="inline-flex h-11 w-fit items-center gap-2 rounded-full border border-border px-4 font-semibold text-sm hover:bg-muted"
								>
									Services access
									<span className="text-muted-foreground">
										· {LEVEL_LABEL[u.servicesAccess]}
									</span>
								</Link>
							)}
						</li>
					);
				})}
			</ul>
		</main>
	);
}
