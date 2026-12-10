// Group roster and join requests (docs/07 § 37). Shared by the leader app
// and a group leader's view in the members app. Server component: every
// button is a plain form posting to a server action that re-checks access.

import { Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	decideRequestFormAction,
	removeGroupMemberFormAction,
	setGroupRoleFormAction,
} from "../actions";
import type { RosterRow } from "../queries";
import { ConfirmSubmit } from "./confirm-submit";

function HiddenChildren({ count, what }: { count: number; what: string }) {
	if (count === 0) return null;
	return (
		<p className="text-muted-foreground text-xs">
			Plus {count} {count === 1 ? "child" : "children"} {what}. Only staff and
			their own family see children&apos;s names.
		</p>
	);
}

export function RequestList({
	requests,
	hidden,
	back,
}: {
	requests: RosterRow[];
	hidden: number;
	back: string;
}) {
	if (requests.length === 0 && hidden === 0) return null;
	return (
		<div className="flex flex-col gap-2">
			<ul className="flex flex-col divide-y divide-border">
				{requests.map((r) => (
					<li
						key={r.memberId}
						className="flex flex-wrap items-center justify-between gap-2 py-2"
					>
						<span className="min-w-0">
							<span className="block font-medium">{r.name}</span>
							<span className="block text-muted-foreground text-xs">
								Asked{" "}
								{r.createdAt.toLocaleDateString("en-US", {
									month: "short",
									day: "numeric",
								})}
							</span>
						</span>
						<form action={decideRequestFormAction} className="flex gap-2">
							<input type="hidden" name="memberId" value={r.memberId} />
							<input type="hidden" name="back" value={back} />
							<Button type="submit" size="sm" name="approve" value="true">
								Approve
							</Button>
							<Button
								type="submit"
								size="sm"
								variant="outline"
								name="approve"
								value="false"
							>
								Decline
							</Button>
						</form>
					</li>
				))}
			</ul>
			<HiddenChildren count={hidden} what="also asked to join" />
		</div>
	);
}

export function RosterList({
	members,
	hidden,
	back,
	canRemove,
	canSetRole,
	showContact = true,
}: {
	members: RosterRow[];
	hidden: number;
	back: string;
	/** Remove members (a group's leaders and staff). */
	canRemove: boolean;
	/** Make / unmake leaders (staff only). */
	canSetRole: boolean;
	showContact?: boolean;
}) {
	return (
		<div className="flex flex-col gap-2">
			{members.length === 0 ? (
				<p className="text-muted-foreground text-sm">No one yet.</p>
			) : (
				<ul className="flex flex-col divide-y divide-border">
					{members.map((m) => (
						<li key={m.memberId} className="flex flex-col gap-1 py-2.5">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<span className="flex items-center gap-2 font-medium">
									{m.name}
									{m.role === "leader" ? (
										<span className="rounded-md bg-hc-teal/15 px-1.5 py-0.5 font-semibold text-hc-teal-dark text-xs dark:text-hc-teal">
											Leader
										</span>
									) : null}
									{m.isChild ? (
										<span className="rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground text-xs">
											Child
										</span>
									) : null}
								</span>
								<div className="flex gap-1">
									{canSetRole && !m.isChild ? (
										<form action={setGroupRoleFormAction}>
											<input type="hidden" name="memberId" value={m.memberId} />
											<input type="hidden" name="back" value={back} />
											<input
												type="hidden"
												name="role"
												value={m.role === "leader" ? "member" : "leader"}
											/>
											<Button type="submit" size="sm" variant="ghost">
												{m.role === "leader" ? "Not leader" : "Make leader"}
											</Button>
										</form>
									) : null}
									{canRemove && (m.role !== "leader" || canSetRole) ? (
										<form action={removeGroupMemberFormAction}>
											<input type="hidden" name="memberId" value={m.memberId} />
											<input type="hidden" name="back" value={back} />
											<ConfirmSubmit
												message={`Take ${m.name} out of this group?`}
											>
												Remove
											</ConfirmSubmit>
										</form>
									) : null}
								</div>
							</div>
							{showContact && (m.email || m.phone) ? (
								<div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
									{m.phone ? (
										<a
											href={`tel:${m.phone}`}
											className="flex items-center gap-1 text-hc-teal-dark hover:underline dark:text-hc-teal"
										>
											<Phone className="size-3.5" aria-hidden />
											{m.phone}
										</a>
									) : null}
									{m.email ? (
										<a
											href={`mailto:${m.email}`}
											className="flex items-center gap-1 break-all text-hc-teal-dark hover:underline dark:text-hc-teal"
										>
											<Mail className="size-3.5" aria-hidden />
											{m.email}
										</a>
									) : null}
								</div>
							) : null}
						</li>
					))}
				</ul>
			)}
			<HiddenChildren count={hidden} what="in this group" />
		</div>
	);
}
