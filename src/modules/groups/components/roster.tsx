// Group roster and join requests (docs/07 § 37). Shared by the leader app
// and a group leader's view in the members app. Server component: every
// button is a plain form posting to a server action that re-checks access.

import { Mail, MoreVertical, Phone } from "lucide-react";
import { Menu } from "@/components/menu";
import { menuItem } from "@/components/menu-item";
import { Button } from "@/components/ui/button";
import {
	decideRequestFormAction,
	removeGroupMemberFormAction,
	setGroupRoleFormAction,
} from "../actions";
import type { RosterRow } from "../queries";
import { ConfirmSubmit } from "./confirm-submit";

export function HiddenChildren({
	count,
	what,
}: {
	count: number;
	what: string;
}) {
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

function Avatar({ row, url }: { row: RosterRow; url: string | null }) {
	const initials = `${row.firstName[0] ?? ""}${row.lastName[0] ?? ""}`;
	return url ? (
		// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
		<img src={url} alt="" className="size-9 rounded-full object-cover" />
	) : (
		<span
			aria-hidden
			className="flex size-9 items-center justify-center rounded-full bg-hc-deep font-semibold text-white text-xs dark:bg-hc-teal/25"
		>
			{initials.toUpperCase()}
		</span>
	);
}

function RowMenu({
	m,
	back,
	canRemove,
	canSetRole,
}: {
	m: RosterRow;
	back: string;
	canRemove: boolean;
	canSetRole: boolean;
}) {
	const setRole = canSetRole && !m.isChild;
	const remove = canRemove && (m.role !== "leader" || canSetRole);
	if (!setRole && !remove) return null;
	return (
		<Menu
			label={<MoreVertical className="size-4" aria-hidden />}
			summaryClassName="rounded-lg p-2 hover:bg-accent"
		>
			<span className="sr-only">Options for {m.name}</span>
			{setRole ? (
				<form action={setGroupRoleFormAction}>
					<input type="hidden" name="memberId" value={m.memberId} />
					<input type="hidden" name="back" value={back} />
					<input
						type="hidden"
						name="role"
						value={m.role === "leader" ? "member" : "leader"}
					/>
					<button type="submit" className={menuItem}>
						{m.role === "leader" ? "Make a member (not leader)" : "Make leader"}
					</button>
				</form>
			) : null}
			{remove ? (
				<form action={removeGroupMemberFormAction}>
					<input type="hidden" name="memberId" value={m.memberId} />
					<input type="hidden" name="back" value={back} />
					<ConfirmSubmit
						message={`Take ${m.name} out of this group?`}
						variant="ghost"
						className={`${menuItem} h-auto justify-start font-normal text-destructive`}
					>
						Remove from group
					</ConfirmSubmit>
				</form>
			) : null}
		</Menu>
	);
}

/**
 * Leader-app roster as a table: photo, first, last, role, email, phone and
 * a ⋮ menu per person. On a phone each person is a compact row instead.
 */
export function RosterTable({
	members,
	photos,
	back,
	canRemove,
	canSetRole,
}: {
	members: RosterRow[];
	photos: Map<string, string>;
	back: string;
	canRemove: boolean;
	canSetRole: boolean;
}) {
	const photo = (m: RosterRow) =>
		m.photoKey ? (photos.get(m.photoKey) ?? null) : null;
	const role = (m: RosterRow) => (
		<span className="flex flex-wrap items-center gap-1">
			{m.role === "leader" ? (
				<span className="rounded-md bg-hc-teal/15 px-1.5 py-0.5 font-semibold text-hc-teal-dark text-xs dark:text-hc-teal">
					Leader
				</span>
			) : (
				<span className="text-muted-foreground">Member</span>
			)}
			{m.isChild ? (
				<span className="rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground text-xs">
					Child
				</span>
			) : null}
		</span>
	);
	const link = "text-hc-teal-dark hover:underline dark:text-hc-teal";
	return (
		<>
			<table className="hidden w-full text-sm md:table">
				<thead>
					<tr className="border-border border-b text-left text-muted-foreground text-xs uppercase tracking-widest">
						<th className="w-16 py-2 pl-4" aria-label="Photo" />
						<th className="whitespace-nowrap py-2 pr-3 font-semibold">
							First name
						</th>
						<th className="whitespace-nowrap py-2 pr-3 font-semibold">
							Last name
						</th>
						<th className="py-2 font-semibold">Role</th>
						<th className="hidden py-2 font-semibold xl:table-cell">Email</th>
						<th className="hidden py-2 font-semibold xl:table-cell">Phone</th>
						<th className="py-2 font-semibold xl:hidden">Contact</th>
						<th className="w-10 py-2 pr-2" aria-label="Options" />
					</tr>
				</thead>
				<tbody>
					{members.map((m) => (
						<tr
							key={m.memberId}
							className="border-border border-b last:border-0"
						>
							<td className="py-2.5 pr-3 pl-4">
								<Avatar row={m} url={photo(m)} />
							</td>
							<td className="py-2.5 pr-3 font-medium">{m.firstName}</td>
							<td className="py-2.5 pr-3 font-medium">{m.lastName}</td>
							<td className="py-2.5 pr-3">{role(m)}</td>
							<td className="hidden max-w-56 truncate py-2.5 pr-3 xl:table-cell">
								{m.email ? (
									<a href={`mailto:${m.email}`} className={link}>
										{m.email}
									</a>
								) : null}
							</td>
							<td className="hidden whitespace-nowrap py-2.5 pr-3 xl:table-cell">
								{m.phone ? (
									<a href={`tel:${m.phone}`} className={link}>
										{m.phone}
									</a>
								) : null}
							</td>
							<td className="max-w-44 py-2.5 pr-2 text-xs xl:hidden">
								{m.email ? (
									<a
										href={`mailto:${m.email}`}
										className={`block truncate ${link}`}
									>
										{m.email}
									</a>
								) : null}
								{m.phone ? (
									<a href={`tel:${m.phone}`} className={`block ${link}`}>
										{m.phone}
									</a>
								) : null}
							</td>
							<td className="py-2.5 pr-2 text-right">
								<RowMenu
									m={m}
									back={back}
									canRemove={canRemove}
									canSetRole={canSetRole}
								/>
							</td>
						</tr>
					))}
				</tbody>
			</table>
			<ul className="flex flex-col divide-y divide-border md:hidden">
				{members.map((m) => (
					<li key={m.memberId} className="flex items-center gap-3 px-4 py-3">
						<Avatar row={m} url={photo(m)} />
						<div className="min-w-0 flex-1">
							<div className="flex flex-wrap items-center gap-2 font-medium">
								{m.name} {role(m)}
							</div>
							<div className="flex flex-wrap gap-x-3 text-xs">
								{m.phone ? (
									<a
										href={`tel:${m.phone}`}
										className={`flex items-center gap-1 ${link}`}
									>
										<Phone className="size-3" aria-hidden />
										{m.phone}
									</a>
								) : null}
								{m.email ? (
									<a
										href={`mailto:${m.email}`}
										className={`flex min-w-0 items-center gap-1 ${link}`}
									>
										<Mail className="size-3 shrink-0" aria-hidden />
										<span className="truncate">{m.email}</span>
									</a>
								) : null}
							</div>
						</div>
						<RowMenu
							m={m}
							back={back}
							canRemove={canRemove}
							canSetRole={canSetRole}
						/>
					</li>
				))}
			</ul>
		</>
	);
}
