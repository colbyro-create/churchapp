// Starting values for a new group event: the next meeting from the
// schedule (or today), the group's times and event defaults.
import { meetingDates } from "../events-rules";
import type { GroupCard } from "../queries";
import type { EventValues } from "./event-forms";

export function newEventValues(g: GroupCard, todayKey: string): EventValues {
	const date =
		g.meetsEvery && g.meetsDay !== null
			? (meetingDates(
					{ every: g.meetsEvery, day: g.meetsDay },
					todayKey,
					1,
				)[0] ?? todayKey)
			: todayKey;
	return {
		name: g.name,
		description: "",
		date,
		start: g.meetsStart ?? "19:00",
		end: g.meetsEnd ?? "20:00",
		location: g.location ?? "",
		askRsvp: g.askRsvp,
		allowGuests: g.allowGuests,
		reminderDaysBefore: g.reminderDaysBefore,
	};
}
