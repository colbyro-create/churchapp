// The Connections screens (docs/07 § 79), one per kind of thing. Each card
// shows what's connected (tap to open) and, for people allowed to change
// it, Disconnect / a list to connect / Make a new one.

import {
	CalendarDays,
	ClipboardCheck,
	Music,
	Plus,
	Ticket,
} from "lucide-react";
import Link from "next/link";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	connectCheckinEventFormAction,
	connectEventRegistrationFormAction,
	connectRegistrationCheckinFormAction,
	disconnectRegistrationEventFormAction,
	makePlanForEventFormAction,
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
	registrationsOnTheirOwn,
	serviceTypeChoices,
} from "../queries";
import {
	ActionButton,
	ConnCard,
	Disconnect,
	GroupEventCard,
	LinkedItem,
	Nothing,
	Or,
	PickForm,
} from "./parts";

const grid = "grid gap-4 lg:grid-cols-2";

export function ConnectionsIntro({ what }: { what: string }) {
	return (
		<p className="max-w-3xl text-muted-foreground">
			{`Tie this ${what} to the rest of the church’s plans. Connected things open from here and share their details — for example a registration takes its dates from its calendar event.`}
		</p>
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
	return (
		<div className={grid}>
			<GroupEventCard item={c.group} />
			<ConnCard
				icon={Ticket}
				title="Registration"
				hint="Sign-ups for this event: spots, prices, questions."
			>
				{c.registration ? (
					<>
						<LinkedItem item={c.registration} />
						{manageReg ? (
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
							<>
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
											label="Connect a registration you've already made"
											choices={regChoices}
											empty=""
										/>
									</>
								) : null}
							</>
						) : null}
					</>
				) : (
					<Nothing text="You don't have access to registrations." />
				)}
			</ConnCard>

			{c.isService && c.event ? (
				<ConnCard
					icon={CalendarDays}
					title="Calendar event"
					hint="This service is on the calendar."
				>
					<LinkedItem item={c.event} />
				</ConnCard>
			) : (
				<ConnCard
					icon={Music}
					title="Services"
					hint="Plan it in Services: order of service and teams."
				>
					{c.plan ? (
						<LinkedItem item={c.plan} />
					) : c.isService ? (
						<Nothing text="Planned in Services." />
					) : can(user, "serviceplan.create") ? (
						<>
							<Nothing text="Not planned in Services." />
							<PickForm
								action={makePlanForEventFormAction}
								fields={{ eventId }}
								name="serviceTypeId"
								label="Make a service plan for this event (service type)"
								choices={types}
								empty=""
								button="Make a plan"
								noneLabel="No service type"
							/>
							<p className="text-muted-foreground text-sm">
								The event becomes a service: its page opens the plan.
							</p>
						</>
					) : (
						<Nothing text="Not planned in Services." />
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
					<>
						<ActionButton
							action={newCheckinForEventFormAction}
							fields={{ eventId }}
							label="Make a new check-in"
							variant={c.checkins.length ? "outline" : "default"}
							icon={Plus}
						/>
						{checkins.filter((x) => !linkedCheckinIds.has(x.id)).length ? (
							<>
								<Or />
								<PickForm
									action={connectCheckinEventFormAction}
									fields={{ eventId: c.seriesRoot, back }}
									name="checkinEventId"
									label="Connect a check-in you've already made"
									choices={checkins.filter((x) => !linkedCheckinIds.has(x.id))}
									empty=""
								/>
							</>
						) : null}
					</>
				) : c.isService ? (
					<p className="text-muted-foreground text-sm">
						Turn check-ins on or off for this service with the Check-ins card on
						the plan.
					</p>
				) : null}
			</ConnCard>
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
	const [events, checkins] = await Promise.all([
		manage && !c.event ? eventsWithoutRegistration(user) : [],
		manage ? checkinChoices(user) : [],
	]);
	const direct = c.checkins.find((x) => x.id === c.checkinEventId) ?? null;
	return (
		<div className={grid}>
			<GroupEventCard item={c.group} />
			<ConnCard
				icon={CalendarDays}
				title="Calendar event"
				hint="Puts it on the calendar. Its dates, place and picture come from the event."
			>
				{c.event ? (
					<>
						<LinkedItem item={c.event} />
						{manage ? (
							<Disconnect
								action={disconnectRegistrationEventFormAction}
								fields={{ registrationId, back }}
							/>
						) : null}
					</>
				) : (
					<>
						<Nothing text="Not on the calendar. It keeps its own dates (below)." />
						{manage && can(user, "event.create") ? (
							<Link
								href={`/calendar/new?registration=${registrationId}`}
								className="inline-flex h-11 w-fit items-center gap-2 rounded-full bg-primary px-5 font-semibold text-base text-primary-foreground hover:bg-primary/90"
							>
								<Plus className="size-5" aria-hidden /> Make a calendar event
							</Link>
						) : null}
						{manage && events.length ? (
							<>
								<Or />
								<PickForm
									action={connectEventRegistrationFormAction}
									fields={{ registrationId, back }}
									name="eventId"
									label="Connect an event that's already on the calendar"
									choices={events}
									empty=""
								/>
							</>
						) : null}
					</>
				)}
			</ConnCard>

			<ConnCard
				icon={ClipboardCheck}
				title="Check-in"
				hint="Where people are checked in or counted on the day."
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
					<PickForm
						action={connectRegistrationCheckinFormAction}
						fields={{ registrationId, back }}
						name="checkinEventId"
						label="Connect a check-in"
						choices={checkins.filter(
							(x) => !c.checkins.some((y) => y.id === x.id),
						)}
						empty="No check-ins to connect. Make one under Check-ins first."
					/>
				) : null}
			</ConnCard>

			{c.plan ? (
				<ConnCard
					icon={Music}
					title="Services"
					hint="Its calendar event is planned in Services."
				>
					<LinkedItem item={c.plan} />
				</ConnCard>
			) : null}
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
			<GroupEventCard item={c.group} />
			<ConnCard
				icon={CalendarDays}
				title="Calendar event"
				hint="Its dates come from the calendar event (every date of a repeating one)."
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
							<PickForm
								action={connectCheckinEventFormAction}
								fields={{ checkinEventId, back }}
								name="eventId"
								label="Connect a calendar event"
								choices={events}
								empty="No calendar events to connect."
							/>
						) : null}
					</>
				)}
			</ConnCard>

			<ConnCard
				icon={Ticket}
				title="Registrations"
				hint="Connect from the registration's own Connections tab."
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

			{c.serviceTypeId ? (
				<ConnCard icon={Music} title="Services" hint="Plans it follows.">
					<LinkedItem
						item={{
							id: c.serviceTypeId,
							name: c.serviceTypeName ?? "Service type",
							href: `/services/types/${c.serviceTypeId}`,
							note: "Every plan of this service type",
						}}
					/>
				</ConnCard>
			) : null}
		</div>
	);
}
