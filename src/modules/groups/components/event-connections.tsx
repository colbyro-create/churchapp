// A group event's Connections (docs/07 § 112): Calendar, Registration and
// Check-in cards, like a calendar event's Connections tab. Server
// component; the forms post to server actions that re-check access.

import { CalendarDays, ClipboardCheck, Plus, Ticket } from "lucide-react";
import type { AppUser } from "@/lib/auth/get-current-user";
import {
	ActionButton,
	ConnCard,
	Disconnect,
	LinkedItem,
	Nothing,
	Or,
	PickForm,
} from "@/modules/connections/components/parts";
import {
	connectCheckinToGroupEventFormAction,
	connectRegistrationToGroupEventFormAction,
	disconnectGroupEventRegistrationFormAction,
	newCheckinForGroupEventFormAction,
	newRegistrationForGroupEventFormAction,
	putGroupEventOnCalendarFormAction,
	takeGroupEventOffCalendarFormAction,
} from "../event-connect-actions";
import { getGroupEventConnections } from "../event-connect-queries";
import { ConfirmSubmit } from "./confirm-submit";

export async function GroupEventConnections({
	user,
	eventId,
}: {
	user: AppUser;
	eventId: string;
}) {
	const c = await getGroupEventConnections(user, eventId);
	if (!c) return null;
	const fields = { eventId };
	return (
		<section id="connections" className="flex scroll-mt-24 flex-col gap-3">
			<div>
				<h2 className="font-extrabold font-heading text-xl">Connections</h2>
				<p className="text-muted-foreground text-sm">
					Put it on the church calendar, take sign-ups or check people in — the
					same as any church event. Name, date, time and place stay the same
					everywhere.
				</p>
			</div>
			<div className="grid gap-4 lg:grid-cols-3">
				<ConnCard
					icon={CalendarDays}
					title="Church calendar"
					hint="Show it on the church calendar."
				>
					{c.calendar ? (
						<>
							<LinkedItem item={c.calendar} />
							{c.calendarNote ? (
								<p className="text-muted-foreground text-sm">
									{c.calendarNote}
								</p>
							) : null}
							{c.canTakeOff ? (
								<form action={takeGroupEventOffCalendarFormAction}>
									<input type="hidden" name="eventId" value={eventId} />
									<ConfirmSubmit
										variant="outline"
										message="Take this off the church calendar? The group event stays."
									>
										Take off the calendar
									</ConfirmSubmit>
								</form>
							) : null}
						</>
					) : c.canPutOnCalendar ? (
						<>
							<Nothing text="Only in Groups for now." />
							<PickForm
								action={putGroupEventOnCalendarFormAction}
								fields={fields}
								name="calendarId"
								label="Which calendar?"
								choices={c.calendars}
								empty="There are no calendars yet."
								button="Put on calendar"
							/>
							<p className="text-muted-foreground text-sm">
								It follows that calendar&rsquo;s Private / Public setting.
								Change it, add rooms or a picture on the calendar event.
							</p>
						</>
					) : (
						<Nothing text="Only in Groups. Ask a staff member to put it on the church calendar." />
					)}
				</ConnCard>

				<ConnCard
					icon={Ticket}
					title="Registration"
					hint="Sign-ups: spots, prices, questions, forms."
				>
					{c.registration ? (
						<>
							<LinkedItem item={c.registration} />
							{c.registrationNote ? (
								<p className="text-muted-foreground text-sm">
									{c.registrationNote}
								</p>
							) : null}
							{c.manageRegistration ? (
								<Disconnect
									action={disconnectGroupEventRegistrationFormAction}
									fields={fields}
								/>
							) : null}
						</>
					) : c.manageRegistration ? (
						<>
							<Nothing text="No registration. People can still RSVP." />
							<ActionButton
								action={newRegistrationForGroupEventFormAction}
								fields={fields}
								label="Make a registration"
								variant="default"
								icon={Plus}
							/>
							{c.registrationChoices.length ? (
								<>
									<Or />
									<PickForm
										action={connectRegistrationToGroupEventFormAction}
										fields={fields}
										name="registrationId"
										label="Connect a registration you've already made"
										choices={c.registrationChoices}
										empty=""
									/>
								</>
							) : null}
						</>
					) : (
						<Nothing
							text={
								c.seeRegistrations
									? "No registration."
									: "No registration. Ask a staff member if you need sign-ups."
							}
						/>
					)}
				</ConnCard>

				<ConnCard
					icon={ClipboardCheck}
					title="Check-in"
					hint="Headcounts, or check kids in at a station."
				>
					{c.checkins.length ? (
						<ul className="flex flex-col gap-2">
							{c.checkins.map((x) => (
								<li key={x.id} className="flex flex-col gap-2">
									<LinkedItem item={x} />
									{c.manageCheckins ? (
										<Disconnect
											action={connectCheckinToGroupEventFormAction}
											fields={{ eventId, checkinEventId: x.id, connect: "0" }}
										/>
									) : null}
								</li>
							))}
						</ul>
					) : (
						<Nothing
							text={
								c.manageCheckins
									? "No check-in. Group attendance still works."
									: "No check-in. Ask a staff member if you need one."
							}
						/>
					)}
					{c.manageCheckins ? (
						<>
							<ActionButton
								action={newCheckinForGroupEventFormAction}
								fields={fields}
								label="Make a check-in"
								variant={c.checkins.length ? "outline" : "default"}
								icon={Plus}
							/>
							{c.checkinChoices.length ? (
								<>
									<Or />
									<PickForm
										action={connectCheckinToGroupEventFormAction}
										fields={{ ...fields, connect: "1" }}
										name="checkinEventId"
										label="Connect a check-in you've already made"
										choices={c.checkinChoices}
										empty=""
									/>
								</>
							) : null}
						</>
					) : null}
				</ConnCard>
			</div>
		</section>
	);
}
