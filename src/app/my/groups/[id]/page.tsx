// Congregation app — one group (docs/07 § 37, § 55, § 89). One scrolling
// page, no tabs: picture hero, the leader's update (coral), chat preview +
// message box, resources, about, then events, membership, roster and the
// leader's tools. Someone not in the
// group (staff included) sees only the picture, title, description, when &
// where, and Join. People in it (or whose family is) also get events, chat,
// resources and the roster; the group's own leaders get requests, remove
// people and edit details. The church-wide prayer group (§ 84) uses the
// same page with its own adults-only Join. Staff manage everything else in the leader app.
// Pictures are changed only in the leader app.

import {
	CalendarClock,
	ChevronLeft,
	Mail,
	MapPin,
	UserRound,
	Video,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { signedImageUrl } from "@/lib/storage/image-url";
import { getChurchPlace } from "@/modules/calendar/queries";
import {
	addChildHref,
	HouseholdPicker,
} from "@/modules/congregation/components/household-picker";
import {
	joinAsNewPersonFormAction,
	joinGroupFormAction,
	leaveGroupFormAction,
} from "@/modules/groups/actions";
import { loadChatAccess } from "@/modules/groups/chat-access";
import { leaveChurchChatFormAction } from "@/modules/groups/chat-actions";
import { isChurchWideGroup } from "@/modules/groups/chat-queries";
import { AutomationsForm } from "@/modules/groups/components/automation-forms";
import { ChatComposer } from "@/modules/groups/components/chat-client";
import { ChurchJoinPanel } from "@/modules/groups/components/church-join-panel";
import { ConfirmSubmit } from "@/modules/groups/components/confirm-submit";
import { EventList } from "@/modules/groups/components/event-views";
import { LeaderGroupForm } from "@/modules/groups/components/group-form";
import { GroupArt } from "@/modules/groups/components/member-cards";
import { StatusBadge } from "@/modules/groups/components/member-ui";
import { ResourceList } from "@/modules/groups/components/resource-views";
import { RequestList, RosterList } from "@/modules/groups/components/roster";
import {
	GroupSessionsPanel,
	KeepSpotCard,
} from "@/modules/groups/components/session-ui";
import { UpdateCard } from "@/modules/groups/components/update-card";
import { listGroupEvents } from "@/modules/groups/event-queries";
import {
	getGroupUpdate,
	recentChatMessages,
} from "@/modules/groups/highlight-queries";
import {
	churchTodayKey,
	getGroupAutomations,
	getGroupForMember,
} from "@/modules/groups/queries";
import { listGroupResources } from "@/modules/groups/resource-queries";
import { dayLabel } from "@/modules/groups/session-rules";
import {
	getGroupSessionPanel,
	getMySessionPrompts,
	getSessionBanner,
	groupSessionMap,
} from "@/modules/groups/sessions";
import { defaultUpdateUntil, timeAgo } from "@/modules/groups/update-rules";
import { InviteButton } from "@/modules/invites/components/invite-button";
import { memberInvite } from "@/modules/invites/links";
import { INVITE_KICKER } from "@/modules/invites/rules";
import { MyNameFields } from "@/modules/people/components/my-name-fields";
import { myGrownUpHouseholdId } from "@/modules/registrations/family";

export const metadata: Metadata = { title: "Group" };
export const dynamic = "force-dynamic";

export default async function MyGroupPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ msg?: string; done?: string; error?: string }>;
}) {
	const { id } = await params;
	const { msg, done, error } = await searchParams;
	const user = await getCurrentUser();
	// The church-wide prayer group is a full group too (docs/07 § 84): its
	// own Join (adults only) instead of the family join below.
	const churchWide = await isChurchWideGroup(id);
	const g = await getGroupForMember(user, id);
	if (!g) notFound();
	const imageUrl = await signedImageUrl(g.imageKey);
	const now = new Date();
	const [
		events,
		{ timezone },
		resources,
		chat,
		automations,
		update,
		recent,
		todayKey,
		myHousehold,
		banner,
		prompts,
		groupSessions,
	] = await Promise.all([
		listGroupEvents(user, g.id),
		getChurchPlace(),
		listGroupResources(user, g.id),
		loadChatAccess(user, g.id),
		g.myStatus === "leader" ? getGroupAutomations(user, g.id) : null,
		getGroupUpdate(user, g.id, now),
		recentChatMessages(user, g.id, 3, now),
		churchTodayKey(now),
		myGrownUpHouseholdId(user.personId),
		getSessionBanner(now),
		getMySessionPrompts(user, now, id),
		groupSessionMap([id]),
	]);
	const sessionPanel =
		g.myStatus === "leader" && !churchWide
			? await getGroupSessionPanel(user, g.id, now)
			: null;
	const mySessions = groupSessions.get(id);
	// "Winter Groups · Week 3 of 8" when this group meets this session (§ 141).
	const sessionLine =
		banner.current && mySessions?.has(banner.current.id)
			? `${banner.current.name} · Week ${banner.current.week} of ${banner.current.weeks}`
			: mySessions &&
					mySessions.size > 0 &&
					banner.next &&
					mySessions.has(banner.next.id)
				? `Next: ${banner.next.name}, from ${dayLabel(banner.next.startsOn)}`
				: null;
	const back = `/my/groups/${g.id}`;
	// Anyone who can see a group that isn't Private can invite a friend.
	const invite =
		g.visibility !== "private" ? await memberInvite("group", g.id) : null;
	const canAddChild = !!myHousehold;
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
	const heroMeta = [
		g.scheduleText,
		g.locationType === "virtual" ? (g.location ?? "Online") : g.location,
	]
		.filter(Boolean)
		.join(" · ");
	const closedText =
		g.closedMessage ||
		(!g.enrollment.open && g.enrollment.reason === "full"
			? "This group is full right now."
			: "This group isn't taking new people right now.");

	return (
		<main className="flex flex-col gap-6">
			<header className="-mx-4 -mt-2 relative overflow-hidden sm:mx-0 sm:rounded-[2rem]">
				<GroupArt
					id={g.id}
					imageUrl={imageUrl}
					className="h-64 w-full sm:h-72 md:h-80"
				/>
				<span
					aria-hidden="true"
					className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/10"
				/>
				<Link
					href="/my/groups"
					className="absolute top-3 left-3 flex size-12 items-center justify-center rounded-full bg-black/35 text-white ring-1 ring-white/30 backdrop-blur transition hover:bg-black/50 active:scale-95"
				>
					<ChevronLeft className="size-7" strokeWidth={2.25} aria-hidden />
					<span className="sr-only">Back to Groups</span>
				</Link>
				<div className="absolute inset-x-5 bottom-4 flex flex-col gap-1 text-white">
					{g.typeName ? (
						<p className="font-bold font-heading text-white/80 text-xs uppercase tracking-widest">
							{g.typeName}
						</p>
					) : null}
					<h1 className="font-extrabold font-heading text-3xl leading-tight tracking-tight">
						{g.name}
					</h1>
					{heroMeta ? (
						<p className="line-clamp-2 text-sm text-white/90">{heroMeta}</p>
					) : null}
					{sessionLine ? (
						<span className="mt-1 w-fit rounded-full bg-hc-teal px-3 py-0.5 font-bold text-xs">
							{sessionLine}
						</span>
					) : null}
					{g.myStatus ? (
						<span className="mt-1 w-fit rounded-full bg-white/20 px-3 py-0.5 font-bold text-xs">
							{g.myStatus === "leader"
								? "You lead"
								: g.myStatus === "member"
									? "You’re in"
									: "Asked to join"}
						</span>
					) : null}
				</div>
			</header>

			{invite ? (
				<InviteButton
					{...invite}
					title={g.name}
					kicker={INVITE_KICKER.group}
					detail={g.scheduleText}
				/>
			) : null}

			{staffLink && churchWide ? (
				<Link
					href={`/groups/${g.id}/settings`}
					className="inline-flex h-12 items-center self-start rounded-full border border-border bg-card px-5 font-semibold text-base hover:bg-muted"
				>
					Group settings
				</Link>
			) : null}

			{msg || error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{error ?? msg}
				</p>
			) : null}
			{done ? (
				<p
					role="status"
					className="rounded-xl bg-hc-teal/10 p-3 text-hc-accent text-sm"
				>
					{done}
				</p>
			) : null}

			{prompts.map((p) => (
				<KeepSpotCard key={p.session.id} prompt={p} back={back} />
			))}

			{insider ? (
				<>
					{update || manage ? (
						<UpdateCard
							groupId={g.id}
							update={update}
							postedAgo={update ? timeAgo(update.postedAt, now) : null}
							untilLabel={update ? dayLabel(update.until) : null}
							canPost={manage}
							todayKey={todayKey}
							suggestedUntil={defaultUpdateUntil(todayKey, g.meetsDay)}
						/>
					) : null}

					{chat?.access.read ? (
						<section
							aria-labelledby="chat-title"
							className="hc-card flex flex-col gap-3 p-5"
						>
							<div className="flex items-center justify-between gap-3">
								<h2
									id="chat-title"
									className="font-extrabold font-heading text-lg"
								>
									Chat
								</h2>
								<Link
									href={`${back}/chat`}
									className="inline-flex h-10 items-center rounded-full bg-hc-teal/15 px-4 font-bold text-hc-accent text-sm hover:bg-hc-teal/25"
								>
									Open chat ›
								</Link>
							</div>
							{recent && recent.length > 0 ? (
								<ul className="flex flex-col gap-2">
									{recent.map((m) => (
										<li
											key={m.id}
											className={`flex max-w-[85%] flex-col rounded-2xl px-3 py-2 text-sm ${m.mine ? "self-end bg-hc-teal-dark text-white" : "self-start bg-muted"}`}
										>
											<span
												className={`text-xs ${m.mine ? "text-white/80" : "text-muted-foreground"}`}
											>
												{m.mine ? "You" : m.authorName} ·{" "}
												{timeAgo(m.createdAt, now)}
											</span>
											<span className="line-clamp-3 whitespace-pre-wrap">
												{m.body || "📷 Photo"}
											</span>
										</li>
									))}
								</ul>
							) : (
								<p className="text-muted-foreground text-sm">
									{chat.access.post
										? "No messages yet — say hi to the group."
										: "Announcements from the leaders show up here."}
								</p>
							)}
							{chat.access.post ? (
								<ChatComposer groupId={g.id} scrollOnSend={false} />
							) : null}
						</section>
					) : null}

					{chat?.access.read && !churchWide ? (
						<Link
							href={`${back}/prayer`}
							className="hc-card flex items-center gap-4 p-5 hover:bg-muted"
						>
							<span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-hc-sun/25 text-2xl">
								🙏
							</span>
							<span className="flex flex-1 flex-col">
								<span className="font-extrabold font-heading text-lg">
									Prayer requests
								</span>
								<span className="text-muted-foreground text-sm">
									Share what you need prayer for and pray for each other.
								</span>
							</span>
							<span aria-hidden className="text-hc-accent text-xl">
								›
							</span>
						</Link>
					) : null}

					{resources && (resources.canLead || resources.items.length > 0) ? (
						<section
							aria-labelledby="resources-title"
							className="hc-card flex flex-col gap-1 p-5"
						>
							<div className="flex items-center justify-between gap-3">
								<h2
									id="resources-title"
									className="font-extrabold font-heading text-lg"
								>
									Resources
								</h2>
								{resources.canLead || resources.items.length > 4 ? (
									<Link
										href={`${back}/resources`}
										className="inline-flex h-10 items-center rounded-full bg-hc-teal/15 px-4 font-bold text-hc-accent text-sm hover:bg-hc-teal/25"
									>
										{resources.canLead ? "Add or change ›" : "See all ›"}
									</Link>
								) : null}
							</div>
							<ResourceList
								items={resources.items.slice(0, 4)}
								groupId={g.id}
								canLead={false}
							/>
						</section>
					) : null}
				</>
			) : null}

			<section className="hc-card flex flex-col gap-3 p-5">
				<h2 className="font-extrabold font-heading text-lg">About</h2>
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
			</section>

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
						firstName={user.firstName}
						lastName={user.lastName}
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
							<HouseholdPicker
								legend="Who's joining?"
								people={canJoin.map((f) => ({
									id: f.personId,
									name: f.name,
									isSelf: f.isSelf,
									isChild: f.isChild,
								}))}
								addHref={canAddChild ? addChildHref(back) : null}
							/>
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
					<form
						action={joinAsNewPersonFormAction}
						className="flex flex-col gap-3"
					>
						<input type="hidden" name="groupId" value={g.id} />
						<input type="hidden" name="back" value={back} />
						<MyNameFields firstName={user.firstName} lastName={user.lastName} />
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
							Invite link &amp; QR code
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

			{sessionPanel ? (
				<GroupSessionsPanel
					groupId={g.id}
					panel={sessionPanel}
					back={back}
					tone="warm"
					canTick
				/>
			) : null}
		</main>
	);
}
