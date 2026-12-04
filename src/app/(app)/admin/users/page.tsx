import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { AppRole } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { updateUserRoleFormAction } from "@/modules/identity/actions";
import { listUsers } from "@/modules/identity/queries";

export const dynamic = "force-dynamic";

const ROLE_LABEL: Record<AppRole, string> = {
	admin: "Admin",
	planner: "Planner",
	member: "Member",
};

const ROLE_CLASS: Record<AppRole, string> = {
	admin: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
	planner: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
	member: "bg-muted text-muted-foreground",
};

export default async function AdminUsersPage() {
	const viewer = await getCurrentUser();
	const users = await listUsers(viewer);

	return (
		<main className="flex flex-col gap-6">
			<div>
				<h2 className="font-medium text-lg">Users</h2>
				<p className="text-muted-foreground text-xs">
					Change a user's role. Your own role is read-only — ask another admin
					to change it.
				</p>
			</div>

			<div className="overflow-x-auto rounded-2xl border border-border bg-card px-4">
				<table className="w-full min-w-[36rem] border-collapse text-sm">
					<thead>
						<tr className="border-b text-left text-muted-foreground text-xs uppercase tracking-wide">
							<th className="py-2 pr-4 font-medium">Email</th>
							<th className="py-2 pr-4 font-medium">Name</th>
							<th className="py-2 pr-4 font-medium">Current role</th>
							<th className="py-2 pr-4 font-medium">Change to</th>
							<th className="py-2 font-medium" />
						</tr>
					</thead>
					<tbody>
						{users.map((u) => {
							const isSelf = u.id === viewer.id;
							return (
								<tr key={u.id} className="border-b last:border-b-0">
									<td className="py-3 pr-4 font-mono text-xs">
										{u.email}
										{isSelf ? (
											<span className="ml-2 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide">
												you
											</span>
										) : null}
									</td>
									<td className="py-3 pr-4">
										{u.person ? (
											<Link
												href={`/people/${u.person.id}`}
												className="hover:underline"
											>
												{u.firstName} {u.lastName}
											</Link>
										) : (
											<span>
												{u.firstName} {u.lastName}
											</span>
										)}
									</td>
									<td className="py-3 pr-4">
										<span
											className={`rounded px-1.5 py-0.5 font-mono text-xs ${ROLE_CLASS[u.role]}`}
										>
											{ROLE_LABEL[u.role]}
										</span>
									</td>
									{isSelf ? (
										<>
											<td className="py-3 pr-4 text-muted-foreground text-xs italic">
												self — locked
											</td>
											<td className="py-3" />
										</>
									) : (
										<td className="py-3 pr-4" colSpan={2}>
											<form
												action={updateUserRoleFormAction}
												className="flex items-center gap-2"
											>
												<input type="hidden" name="userId" value={u.id} />
												<select
													name="newRole"
													defaultValue={u.role}
													aria-label={`Change role for ${u.email}`}
													className="h-8 rounded-md border border-input bg-transparent px-2 py-1 text-xs shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
												>
													<option value="admin">Admin</option>
													<option value="planner">Planner</option>
													<option value="member">Member</option>
												</select>
												<Button type="submit" variant="outline" size="sm">
													Save
												</Button>
											</form>
										</td>
									)}
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</main>
	);
}
