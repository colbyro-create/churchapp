// Congregation app — one group (docs/07 § 37, § 55). Someone not in the
// group (staff included) sees only the picture, title, description, when &
// where, and Join. People in it (or whose family is) also get events, chat,
// resources and the roster; the group's own leaders get requests, remove
// people and edit details. The church-wide prayer group (§ 84) uses the
// same page with its own adults-only Join. Staff manage everything else in the leader app.
// Pictures are changed only in the leader app.

import { CalendarClock, Mail, MapPin, UserRound, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	joinAsNewPersonFormAction,
	joinGroupFormAction,
	leaveGroupFormAction,
} from "@/modules/groups/actions";
import { loadChatAccess } from "@/modules/groups/chat-access";
import { leaveChurchChatFormAction } from "@/modules/groups/chat-actions";
import { isChurchWideGroup } from "@/modules/groups/chat-queries";
import { AutomationsForm } from "@/modules/groups/components/automation-forms";
import { ChurchJoinPanel } from "@/modules/groups/components/church-join-panel";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { EventList } from "@/modules/groups/components/event-views";
import { LeaderGroupForm } from "@/modules/groups/components/group-form";
import { StatusBadge } from "@/modules/groups/components/member-ui";
import { RequestList, RosterList } from "@/modules/groups/components/roster";
import { listGroupEvents } from "@/modules/groups/event-queries";
import {
	getGroupAutomations,
	getGroupForMember,
} from "@/modules/groups/queries";
import { listGroupResources } from "@/modules/groups/resource-queries";

export const metadata: Metadata = { title: "Group" };
export const dynamic = "force-dynamic";

export default async function MyGroupPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string }>;
}) {
	const { id } = await params;
	const { msg } = await searchParams;
	const user = await getCurrentUser();
	// The church-wide prayer group is a full group too (docs/07 § 84): its
	// own Join (adults only) instead of the family join below.
	const churchWide = await isChurchWideGroup(id);
	const g = await getGroupForMember(user, id);
	if (!g) notFound();
	const imageUrl = await signedImageUrl(g.imageKey);
	const [events, { timezone }, resources, chat, automations] =
		await Promise.all([
			listGroupEvents(user, g.id),
			getChurchPlace(),
			listGroupResources(user, g.id),
			loadChatAccess(user, g.id),
			g.myStatus === "leader" ? getGroupAutomations(user, g.id) : null,
		]);
	const back = `/my/groups/${g.id}`;
	// The members app shows management only to this group's real leaders
	// (not to staff browsing it), and the inside view only to people in it.
	const manage = g.myStatus === "leader";
	const insider =
		manage ||
		g.family.some((f) => f.status === "leader" || f.status === "member");
	const staffLink = !manage && can(user, "group.view");
	const canJoin = g.family.filter((f) => f.status === null);
	const joined = g.family.filter((f) => f.status !== null);
	const askFirst = g.enrollment.open && g.enrollment.mode === "request";
	const closedText =
		g.closedMessage ||
		(!g.enrollment.open && g.enrollment.reason === "full"
			? "This group is full right now."
			: "This group isn't taking new people right now.");

	return (
		<main className="flex flex-col gap-6">
			<BackLink href="/my/groups">Groups</BackLink>

			{staffLink ? (
				<Link
					href={churchWide ? `/groups/${g.id}/settings` : `/groups/${g.id}`}
					className="inline-flex h-12 items-center self-start rounded-full border border-border bg-card px-5 font-semibold text-base hover:bg-muted"
				>
					{churchWide ? "Group settings" : "Manage in the leader app"}
				</Link>
			) : null}

			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}

			<article className="hc-card overflow-hidden">
				{imageUrl ? (
					// biome-ignore lint/performance/noImgElement: short-lived signed storage link.
					<img
						src={imageUrl}
						alt=""
						className="aspect-video w-full object-cover"
					/>
				) : (
					<span aria-hidden="true" className="block h-2 bg-hc-coral" />
				)}
				<div className="flex flex-col gap-3 p-5">
					<div className="flex flex-wrap items-start justify-between gap-2">
						<div>
							{g.typeName ? (
								<p className="font-bold font-heading text-[#b5452d] text-xs uppercase tracking-widest">
									{g.typeName}
								</p>
							) : null}
							<h1 className="font-extrabold font-heading text-2xl leading-tight tracking-tight">
								{g.name}
							</h1>
						</div>
						<StatusBadge status={g.myStatus} />
					</div>
					<dl className="flex flex-col gap-1.5 text-sm">
						{g.scheduleText ? (
							<div className="flex items-center gap-2">
								<CalendarClock
									className="size-4 shrink-0 text-hc-accent"
									aria-label="When"
								/>
								<dd>{g.scheduleText}</dd>
							</div>
						) : null}
						{g.locationType === "virtual" ? (
							<div className="flex items-center gap-2">
								<Video
									className="size-4 shrink-0 text-hc-accent"
									aria-label="Where"
								/>
								<dd>
									{insider && g.virtualUrl ? (
										<a
											href={g.virtualUrl}
											target="_blank"
											rel="noopener noreferrer"
											className="font-semibold text-hc-accent hover:underline"
										>
											Join online
										</a>
									) : (
										(g.location ?? "Online")
									)}
								</dd>
							</div>
						) : g.location || (insider && g.address) ? (
							<div className="flex items-start gap-2">
								<MapPin
									className="mt-0.5 size-4 shrink-0 text-hc-accent"
									aria-label="Where"
								/>
								<dd>
									{g.location}
									{insider && g.address ? (
										<a
											href={`https://maps.apple.com/?q=${encodeURIComponent(g.address)}`}
											target="_blank"
											rel="noopener noreferrer"
											className="block text-hc-accent hover:underline"
										>
											{g.address}
										</a>
									) : null}
								</dd>
							</div>
						) : null}
						{insider && g.leaders.length > 0 ? (
							<div className="flex items-center gap-2">
								<UserRound
									className="size-4 shrink-0 text-hc-accent"
									aria-label="Leaders"
								/>
								<dd>Led by {g.leaders.join(", ")}</dd>
							</div>
						) : null}
						{insider && g.contactEmail ? (
							<div className="flex items-center gap-2">
								<Mail
									className="size-4 shrink-0 text-hc-accent"
									aria-label="Contact"
								/>
								<dd>
									<a
										href={`mailto:${g.contactEmail}`}
										className="text-hc-accent hover:underline"
									>
										{g.contactEmail}
									</a>
								</dd>
							</div>
						) : null}
					</dl>
					{insider && g.tags.length ? (
						<ul className="flex flex-wrap gap-1.5">
							{g.tags.map((t) => (
								<li
									key={t.id}
									className="rounded-md bg-muted px-2 py-0.5 text-muted-foreground text-xs"
								>
									{t.label}
								</li>
							))}
						</ul>
					) : null}
					{g.description ? (
						<p className="whitespace-pre-wrap border-border border-t pt-3 text-sm">
							{g.description}
						</p>
					) : null}
				</div>
			</article>

			{churchWide ? (
				g.myStatus === "member" || g.myStatus === "leader" ? (
					<section className="hc-card flex flex-wrap items-center justify-between gap-3 p-5">
						<span className="flex items-center gap-2 font-semibold">
							You&rsquo;re in this group
							<StatusBadge status={g.myStatus} />
						</span>
						<form action={leaveChurchChatFormAction}>
							<input type="hidden" name="groupId" value={g.id} />
							<ConfirmSubmit message={`Leave ${g.name}?`}>Leave</ConfirmSubmit>
						</form>
					</section>
				) : (
					<ChurchJoinPanel
						groupId={g.id}
						needsRecord={!user.personId}
						msg={null}
					/>
				)
			) : user.personId ? (
				<section className="hc-card flex flex-col gap-3 p-5">
					{joined.length > 0 ? (
						<ul className="flex flex-col divide-y divide-border">
							{joined.map((f) => (
								<li
									key={f.personId}
									className="flex items-center justify-between gap-2 py-2"
								>
									<span className="flex items-center gap-2">
										<span className="font-medium">
											{f.isSelf ? "You" : f.name}
										</span>
										<StatusBadge status={f.status} />
									</span>
									<form action={leaveGroupFormAction}>
										<input type="hidden" name="groupId" value={g.id} />
										<input type="hidden" name="personId" value={f.personId} />
										<input type="hidden" name="back" value={back} />
										<ConfirmSubmit
											message={
												f.status === "pending"
													? "Take back the request to join?"
													: `Leave ${g.name}?`
											}
										>
											{f.status === "pending" ? "Cancel request" : "Leave"}
										</ConfirmSubmit>
									</form>
								</li>
							))}
						</ul>
					) : null}

					{canJoin.length === 0 ? null : g.visibility === "private" ? (
						<p className="text-muted-foreground text-sm">
							A leader adds people to this group.
						</p>
					) : !g.enrollment.open ? (
						<p className="text-muted-foreground text-sm">{closedText}</p>
					) : (
						<form action={joinGroupFormAction} className="flex flex-col gap-3">
							<input type="hidden" name="groupId" value={g.id} />
							<input type="hidden" name="back" value={back} />
							<h2 className="font-extrabold font-heading text-lg">
								{askFirst ? "Ask to join" : "Join this group"}
							</h2>
							{canJoin.length === 1 ? (
								<input
									type="hidden"
									name="personId"
									value={canJoin[0]?.personId}
								/>
							) : (
								<fieldset className="flex flex-col gap-2">
									<legend className="mb-1 text-muted-foreground text-sm">
										Who&apos;s joining?
									</legend>
									{canJoin.map((f) => (
										<label
											key={f.personId}
											className="flex items-center gap-2 text-sm"
										>
											<input
												type="checkbox"
												name="personId"
												value={f.personId}
												defaultChecked={f.isSelf}
												className="size-4 accent-[#0197B2]"
											/>
											{f.isSelf ? `${f.name} (you)` : f.name}
										</label>
									))}
								</fieldset>
							)}
							{askFirst ? (
								<p className="text-muted-foreground text-xs">
									A leader will look at your request and let you in.
								</p>
							) : null}
							<div>
								<Button type="submit">
									{askFirst ? "Ask to join" : "Join"}
								</Button>
							</div>
						</form>
					)}
				</section>
			) : g.visibility === "private" ? (
				<p className="hc-card p-4 text-sm">
					A leader adds people to this group.
				</p>
			) : !g.enrollment.open ? (
				<p className="hc-card p-4 text-sm">{closedText}</p>
			) : (
				<section className="hc-card flex flex-col gap-3 p-5">
					<h2 className="font-extrabold font-heading text-lg">
						{askFirst ? "Ask to join" : "Join this group"}
					</h2>
					<p className="text-muted-foreground text-sm">
						Welcome! Tell us your name so the group knows who you are.
					</p>
					<form
						action={joinAsNewPersonFormAction}
						className="flex flex-col gap-3"
					>
						<input type="hidden" name="groupId" value={g.id} />
						<input type="hidden" name="back" value={back} />
						<div className="grid gap-3 sm:grid-cols-2">
							<div className="flex flex-col gap-1 text-sm">
								<label htmlFor="new-firstName" className="font-medium">
									First name
								</label>
								<Input
									id="new-firstName"
									name="firstName"
									required
									maxLength={80}
									autoComplete="given-name"
									defaultValue={user.firstName}
								/>
							</div>
							<div className="flex flex-col gap-1 text-sm">
								<label htmlFor="new-lastName" className="font-medium">
									Last name
								</label>
								<Input
									id="new-lastName"
									name="lastName"
									required
									maxLength={80}
									autoComplete="family-name"
									defaultValue={user.lastName}
								/>
							</div>
						</div>
						<div className="flex flex-col gap-1 text-sm">
							<label htmlFor="new-phone" className="font-medium">
								Phone (optional)
							</label>
							<Input
								id="new-phone"
								name="phone"
								type="tel"
								maxLength={30}
								autoComplete="tel"
							/>
						</div>
						{askFirst ? (
							<p className="text-muted-foreground text-xs">
								A leader will look at your request and let you in.
							</p>
						) : null}
						<div>
							<Button type="submit">{askFirst ? "Ask to join" : "Join"}</Button>
						</div>
					</form>
				</section>
			)}

			{insider && events ? (
				<section className="hc-card flex flex-col gap-2 p-5">
					<div className="flex items-end justify-between gap-3">
						<h2 className="font-extrabold font-heading text-lg">Coming up</h2>
						<Link
							href={`${back}/events`}
							className="font-semibold text-hc-accent text-sm hover:underline"
						>
							{events.canLead ? "Plan & attendance" : "All events"}
						</Link>
					</div>
					<EventList
						events={events.upcoming.slice(0, 3)}
						base={back}
						timezone={timezone}
					/>
				</section>
			) : null}

			{insider && chat?.access.read ? (
				<Link
					href={`${back}/chat`}
					className="hc-card flex items-center justify-between gap-3 p-5"
				>
					<span>
						<span className="block font-extrabold font-heading text-lg">
							Chat
						</span>
						<span className="block text-muted-foreground text-sm">
							{chat.access.post
								? "Talk with the group"
								: "Announcements from the leaders"}
						</span>
					</span>
					<span aria-hidden className="text-hc-accent text-xl">
						→
					</span>
				</Link>
			) : null}

			{insider &&
			resources &&
			(resources.canLead || resources.items.length > 0) ? (
				<Link
					href={`${back}/resources`}
					className="hc-card flex items-center justify-between gap-3 p-5"
				>
					<span>
						<span className="block font-extrabold font-heading text-lg">
							Resources
						</span>
						<span className="block text-muted-foreground text-sm">
							{resources.items.length === 0
								? "Share files and links with the group"
								: resources.items.length === 1
									? "1 file or link"
									: `${resources.items.length} files and links`}
						</span>
					</span>
					<span aria-hidden className="text-hc-accent text-xl">
						→
					</span>
				</Link>
			) : null}

			{manage && (g.requests.length > 0 || g.hiddenRequests > 0) ? (
				<section className="hc-card flex flex-col gap-2 p-5">
					<h2 className="font-extrabold font-heading text-lg">
						Asking to join
					</h2>
					<RequestList
						requests={g.requests}
						hidden={g.hiddenRequests}
						back={back}
					/>
				</section>
			) : null}

			{insider && g.rosterConfidential ? (
				<p className="hc-card p-4 text-muted-foreground text-sm">
					The member list for this group is private.
				</p>
			) : null}

			{insider && g.roster ? (
				<section className="hc-card flex flex-col gap-2 p-5">
					<h2 className="font-extrabold font-heading text-lg">
						Who&apos;s in this group
					</h2>
					<RosterList
						members={g.roster}
						hidden={g.hiddenChildren}
						back={back}
						canRemove={manage}
						canSetRole={false}
					/>
				</section>
			) : null}

			{manage ? (
				<section className="hc-card flex flex-col gap-3 p-5">
					<div>
						<h2 className="font-extrabold font-heading text-lg">
							Group details
						</h2>
						<p className="text-muted-foreground text-xs">
							You lead this group, so you can change how it meets and who can
							join. The church office handles the name and picture.
						</p>
					</div>
					{g.visibility !== "private" ? (
						<Link
							href={`/my/groups/${g.id}/qr`}
							className="self-start rounded-xl border border-border px-3 py-1.5 font-semibold text-hc-accent text-sm hover:bg-accent"
						>
							Show QR code to join
						</Link>
					) : null}
					<LeaderGroupForm
						v={{
							id: g.id,
							name: g.name,
							groupTypeId: g.typeId ?? "",
							description: g.description ?? "",
							contactEmail: g.contactEmail ?? "",
							showLeaders: g.showLeaders,
							showSchedule: g.showSchedule,
							meetsEvery: g.meetsEvery,
							meetsDay: g.meetsDay,
							meetsStart: g.meetsStart,
							meetsEnd: g.meetsEnd,
							schedule: g.schedule,
							locationType: g.locationType,
							location: g.location,
							address: g.address,
							virtualUrl: g.virtualUrl,
							joinMode: g.joinMode,
							closedMessage: g.closedMessage,
							autoCloseOn: g.autoCloseOn,
							closeAtCount: g.closeAtCount,
							alertAtCount: g.alertAtCount,
							visibility: g.visibility,
							membersConfidential: g.membersConfidential,
						}}
					/>
				</section>
			) : null}

			{automations ? (
				<section className="hc-card flex flex-col gap-3 p-5">
					<div>
						<h2 className="font-extrabold font-heading text-lg">
							Welcome &amp; requests
						</h2>
						<p className="text-muted-foreground text-xs">
							Greet new people automatically, and hear about requests to join
							right away.
						</p>
					</div>
					<AutomationsForm groupId={g.id} v={automations} />
				</section>
			) : null}
		</main>
	);
}
