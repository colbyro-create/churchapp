// The Connections screens (docs/07 §§ 79, 113), one per kind of thing. A
// grid of cards — Calendar, Registrations, Services, Check-ins, Groups —
// each showing what's connected (tap to open) or one "Connect …" button
// that opens the ways to connect. A registration that's connected never
// shows up as a choice anywhere else until it's disconnected.

import {
	CalendarDays,
	ClipboardCheck,
	Music,
	Plus,
	Ticket,
	UsersRound,
} from "lucide-react";
import Link from "next/link";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { connectRegistrationToGroupEventFormAction } from "@/modules/groups/event-connect-actions";
import {
	connectCheckinEventFormAction,
	connectEventRegistrationFormAction,
	connectRegistrationCheckinFormAction,
	disconnectRegistrationEventFormAction,
	makePlanForEventFormAction,
	makePlanForRegistrationFormAction,
	newCheckinForEventFormAction,
	newRegistrationForEventFormAction,
} from "../actions";
import {
	checkinChoices,
	connectionsForCheckin,
	connectionsForEvent,
	connectionsForRegistration,
	eventsForCheckin,
	eventsWithoutRegistration,
	groupEventsWithoutRegistration,
	type Linked,
	plansWithoutRegistration,
	registrationsOnTheirOwn,
	serviceTypeChoices,
} from "../queries";
import {
	ActionButton,
	ConnCard,
	ConnectMenu,
	Disconnect,
	LinkedItem,
	Nothing,
	Or,
	PickForm,
} from "./parts";

const grid = "grid gap-4 md:grid-cols-2";

export function ConnectionsIntro({ what }: { what: string }) {
	return (
		<p className="max-w-3xl text-muted-foreground">
			{`Tie this ${what} to the rest of the church’s plans. Connected things open from here and share their details — for example a registration takes its dates from its calendar event.`}
		</p>
	);
}

/** Groups card: the group event this is for, or how to connect one. */
function GroupsCard({
	item,
	empty,
	children,
}: {
	item: Linked | null | undefined;
	empty: string;
	children?: React.ReactNode;
}) {
	return (
		<ConnCard
			icon={UsersRound}
			title="Groups"
			hint="A group's own event. Name, date, time and place follow it."
			linked={Boolean(item)}
		>
			{item ? (
				<LinkedItem item={item} />
			) : (
				<>
					<Nothing text={empty} />
					{children}
				</>
			)}
		</ConnCard>
	);
}

// ─── Calendar event (and a service plan, which is one) ─────────────────────

export async function EventConnections({
	user,
	eventId,
	back,
}: {
	user: AppUser;
	eventId: string;
	/** Where the forms come back to. */
	back: string;
}) {
	const c = await connectionsForEvent(user, eventId);
	if (!c) return null;
	const manageReg = can(user, "registration.manage");
	const manageCheckins = can(user, "attendance.manage");
	const [regChoices, checkins, types] = await Promise.all([
		manageReg && !c.registration ? registrationsOnTheirOwn(user) : [],
		manageCheckins && !c.isService ? checkinChoices(user) : [],
		!c.plan && can(user, "serviceplan.create") ? serviceTypeChoices() : [],
	]);
	const linkedCheckinIds = new Set(c.checkins.map((x) => x.id));
	const freeCheckins = checkins.filter((x) => !linkedCheckinIds.has(x.id));
	return (
		<div className={grid}>
			<ConnCard
				icon={Ticket}
				title="Registrations"
				hint="Sign-ups for this event: spots, prices, questions."
				linked={Boolean(c.registration)}
			>
				{c.registration ? (
					<>
						<LinkedItem item={c.registration} />
						{manageReg && !c.group ? (
							<Disconnect
								action={disconnectRegistrationEventFormAction}
								fields={{ registrationId: c.registration.id, back }}
							/>
						) : null}
					</>
				) : can(user, "registration.view") ? (
					<>
						<Nothing text="No registration yet." />
						{manageReg ? (
							<ConnectMenu label="Connect registration">
								<ActionButton
									action={newRegistrationForEventFormAction}
									fields={{ eventId }}
									label="Make a new registration"
									variant="default"
									icon={Plus}
								/>
								{regChoices.length ? (
									<>
										<Or />
										<PickForm
											action={connectEventRegistrationFormAction}
											fields={{ eventId, back }}
											name="registrationId"
											label="Use a registration you've already made"
											choices={regChoices}
											empty=""
										/>
										<p className="text-muted-foreground text-sm">
											Only registrations that aren't connected to anything yet
											are listed.
										</p>
									</>
								) : null}
							</ConnectMenu>
						) : null}
					</>
				) : (
					<Nothing text="You don't have access to registrations." />
				)}
			</ConnCard>

			{c.isService && c.event ? (
				<ConnCard
					icon={CalendarDays}
					title="Calendar"
					hint="This service is on the calendar."
					linked
				>
					<LinkedItem item={c.event} />
				</ConnCard>
			) : (
				<ConnCard
					icon={Music}
					title="Services"
					hint="Plan it in Services: order of service and serve teams."
					linked={Boolean(c.plan)}
				>
					{c.plan ? (
						<LinkedItem item={c.plan} />
					) : c.isService ? (
						<Nothing text="Planned in Services." />
					) : (
						<>
							<Nothing text="Not planned in Services." />
							{can(user, "serviceplan.create") ? (
								<ConnectMenu label="Connect services">
									<PickForm
										action={makePlanForEventFormAction}
										fields={{ eventId }}
										name="serviceTypeId"
										label="Make a service plan for this event"
										choices={types}
										empty=""
										button="Make a plan"
										noneLabel="No service type"
									/>
									<p className="text-muted-foreground text-sm">
										Then add the order of service and schedule serve teams from
										the plan.
									</p>
								</ConnectMenu>
							) : null}
						</>
					)}
				</ConnCard>
			)}

			<ConnCard
				icon={ClipboardCheck}
				title="Check-ins"
				hint={
					c.isService
						? "Services are counted by service type."
						: "Count attendance or check kids in for this event."
				}
				linked={c.checkins.length > 0}
			>
				{c.checkins.length ? (
					<ul className="flex flex-col gap-2">
						{c.checkins.map((x) => (
							<li key={x.id} className="flex flex-col gap-2">
								<LinkedItem item={x} />
								{manageCheckins && !c.isService && !x.note ? (
									<Disconnect
										action={connectCheckinEventFormAction}
										fields={{ checkinEventId: x.id, eventId: "", back }}
									/>
								) : null}
							</li>
						))}
					</ul>
				) : (
					<Nothing text="No check-in yet." />
				)}
				{manageCheckins && !c.isService ? (
					<ConnectMenu
						label={
							c.checkins.length ? "Add another check-in" : "Connect check-in"
						}
					>
						<ActionButton
							action={newCheckinForEventFormAction}
							fields={{ eventId }}
							label="Make a new check-in"
							variant="default"
							icon={Plus}
						/>
						{freeCheckins.length ? (
							<>
								<Or />
								<PickForm
									action={connectCheckinEventFormAction}
									fields={{ eventId: c.seriesRoot, back }}
									name="checkinEventId"
									label="Use a check-in you've already made"
									choices={freeCheckins}
									empty=""
								/>
							</>
						) : null}
					</ConnectMenu>
				) : c.isService ? (
					<p className="text-muted-foreground text-sm">
						Turn check-ins on or off for this service with the Check-ins card on
						the plan.
					</p>
				) : null}
			</ConnCard>

			<GroupsCard
				item={c.group}
				empty="Not a group's event. To put a group's event on the calendar, open it in Groups and use its Connections."
			/>
		</div>
	);
}

// ─── Registration ──────────────────────────────────────────────────────────

export async function RegistrationConnections({
	user,
	registrationId,
	back = `/registrations/${registrationId}/connections`,
}: {
	user: AppUser;
	registrationId: string;
	/** Where the forms come back to (Set up → Date & calendar, § 97). */
	back?: string;
}) {
	const c = await connectionsForRegistration(user, registrationId);
	if (!c) return null;
	const manage = can(user, "registration.manage");
	const planner = manage && can(user, "serviceplan.create");
	const free = !c.event && !c.group;
	const [events, checkins, types, plans, groupEvents] = await Promise.all([
		manage && free ? eventsWithoutRegistration(user) : [],
		manage ? checkinChoices(user) : [],
		planner && !c.plan && !c.group ? serviceTypeChoices() : [],
		manage && free ? plansWithoutRegistration(user) : [],
		manage && free ? groupEventsWithoutRegistration(user) : [],
	]);
	const direct = c.checkins.find((x) => x.id === c.checkinEventId) ?? null;
	return (
		<div className={grid}>
			<ConnCard
				icon={CalendarDays}
				title="Calendar"
				hint="Puts it on the church calendar. Its dates, place and picture come from the event."
				linked={Boolean(c.event)}
			>
				{c.event ? (
					<>
						<LinkedItem item={c.event} />
						{manage && !c.group ? (
							<Disconnect
								action={disconnectRegistrationEventFormAction}
								fields={{ registrationId, back }}
							/>
						) : null}
					</>
				) : (
					<>
						<Nothing
							text={
								c.group
									? "Not on the calendar. Put the group event on the calendar from its page."
									: "Not on the calendar. It keeps its own dates."
							}
						/>
						{manage && free ? (
							<ConnectMenu label="Connect calendar event">
								{can(user, "event.create") ? (
									<Link
										href={`/calendar/new?registration=${registrationId}`}
										className="inline-flex h-11 w-fit items-center gap-2 rounded-full bg-primary px-5 font-semibold text-base text-primary-foreground hover:bg-primary/90"
									>
										<Plus className="size-5" aria-hidden /> Make a calendar
										event
									</Link>
								) : null}
								{events.length ? (
									<>
										<Or />
										<PickForm
											action={connectEventRegistrationFormAction}
											fields={{ registrationId, back }}
											name="eventId"
											label="Use an event that's already on the calendar"
											choices={events}
											empty=""
										/>
									</>
								) : null}
							</ConnectMenu>
						) : null}
					</>
				)}
			</ConnCard>

			<ConnCard
				icon={Music}
				title="Services"
				hint="Plan it in Services: order of service and serve teams."
				linked={Boolean(c.plan)}
			>
				{c.plan ? (
					<LinkedItem item={c.plan} />
				) : (
					<>
						<Nothing text="Not planned in Services." />
						{planner && !c.group ? (
							<ConnectMenu label="Connect services">
								<PickForm
									action={makePlanForRegistrationFormAction}
									fields={{ registrationId, back }}
									name="serviceTypeId"
									label="Make a service plan"
									choices={types}
									empty=""
									button="Make a plan"
									noneLabel="No service type"
								/>
								<p className="text-muted-foreground text-sm">
									{c.event
										? "The plan uses the calendar event's date."
										: "The plan uses this registration's date and puts it on the calendar."}
								</p>
								{plans.length ? (
									<>
										<Or />
										<PickForm
											action={connectEventRegistrationFormAction}
											fields={{ registrationId, back }}
											name="eventId"
											label="Use a service plan you've already made"
											choices={plans}
											empty=""
										/>
									</>
								) : null}
							</ConnectMenu>
						) : null}
					</>
				)}
			</ConnCard>

			<ConnCard
				icon={ClipboardCheck}
				title="Check-ins"
				hint="Where people are checked in or counted on the day."
				linked={c.checkins.length > 0}
			>
				{c.checkins.length ? (
					<ul className="flex flex-col gap-2">
						{c.checkins.map((x) => (
							<li key={x.id}>
								<LinkedItem item={x} />
							</li>
						))}
					</ul>
				) : (
					<Nothing text="No check-in connected." />
				)}
				{manage && direct ? (
					<Disconnect
						action={connectRegistrationCheckinFormAction}
						fields={{ registrationId, checkinEventId: "", back }}
					/>
				) : null}
				{manage && !direct ? (
					<ConnectMenu label="Connect check-in">
						<PickForm
							action={connectRegistrationCheckinFormAction}
							fields={{ registrationId, back }}
							name="checkinEventId"
							label="Use a check-in"
							choices={checkins.filter(
								(x) => !c.checkins.some((y) => y.id === x.id),
							)}
							empty="No check-ins to connect. Make one under Check-ins first."
						/>
					</ConnectMenu>
				) : null}
			</ConnCard>

			<GroupsCard item={c.group} empty="Not for a group's event.">
				{manage && free && groupEvents.length ? (
					<ConnectMenu label="Connect group event">
						<PickForm
							action={connectRegistrationToGroupEventFormAction}
							fields={{ registrationId }}
							name="eventId"
							label="Use an upcoming group event"
							choices={groupEvents}
							empty=""
						/>
					</ConnectMenu>
				) : null}
			</GroupsCard>
		</div>
	);
}

// ─── Check-in ──────────────────────────────────────────────────────────────

export async function CheckinConnections({
	user,
	checkinEventId,
}: {
	user: AppUser;
	checkinEventId: string;
}) {
	const c = await connectionsForCheckin(user, checkinEventId);
	if (!c) return null;
	const manage = can(user, "attendance.manage");
	const back = `/checkins/${checkinEventId}/connections`;
	const events = manage && !c.event ? await eventsForCheckin(user) : [];
	return (
		<div className={grid}>
			<ConnCard
				icon={CalendarDays}
				title="Calendar"
				hint="Its dates come from the calendar event (every date of a repeating one)."
				linked={Boolean(c.event)}
			>
				{c.serviceTypeName ? (
					<Nothing
						text={`Follows every ${c.serviceTypeName} plan in Services. Connecting a calendar event instead changes that.`}
					/>
				) : null}
				{c.event ? (
					<>
						<LinkedItem item={c.event} />
						{manage ? (
							<Disconnect
								action={connectCheckinEventFormAction}
								fields={{ checkinEventId, eventId: "", back }}
							/>
						) : null}
					</>
				) : (
					<>
						{c.serviceTypeName ? null : (
							<Nothing text="Not connected to a calendar event." />
						)}
						{manage ? (
							<ConnectMenu label="Connect calendar event">
								<PickForm
									action={connectCheckinEventFormAction}
									fields={{ checkinEventId, back }}
									name="eventId"
									label="Use a calendar event"
									choices={events}
									empty="No calendar events to connect."
								/>
							</ConnectMenu>
						) : null}
					</>
				)}
			</ConnCard>

			<ConnCard
				icon={Ticket}
				title="Registrations"
				hint="Connect from the registration's own Connections tab."
				linked={c.registrations.length > 0}
			>
				{c.registrations.length ? (
					<ul className="flex flex-col gap-2">
						{c.registrations.map((x) => (
							<li key={x.id}>
								<LinkedItem item={x} />
							</li>
						))}
					</ul>
				) : (
					<Nothing text="No registrations connected." />
				)}
			</ConnCard>

			<ConnCard
				icon={Music}
				title="Services"
				hint="Plans it follows."
				linked={Boolean(c.serviceTypeId)}
			>
				{c.serviceTypeId ? (
					<LinkedItem
						item={{
							id: c.serviceTypeId,
							name: c.serviceTypeName ?? "Service type",
							href: `/services/types/${c.serviceTypeId}`,
							note: "Every plan of this service type",
						}}
					/>
				) : (
					<Nothing text="Doesn't follow a service type. Choose one in this check-in's Settings." />
				)}
			</ConnCard>

			<GroupsCard item={c.group} empty="Not for a group's event." />
		</div>
	);
}
