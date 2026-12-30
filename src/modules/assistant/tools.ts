// What Claude can do in the leader app (docs/07 § 105). Each tool calls the
// same internal functions as the app's own buttons, so the same permission
// checks, limits and audit log apply. The user here is always marked
// `via: "assistant"` (see auth.ts): no children, no medical notes.

import { _sendScheduleNotices } from "@/modules/scheduling/notices";
import "server-only";
import { z } from "zod";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import {
	_createEvent,
	_deleteEvent,
	_updateEvent,
} from "@/modules/calendar/actions";
import {
	getChurchPlace,
	getEvent,
	listCalendars,
	listEventsInRange,
} from "@/modules/calendar/queries";
import { roomConflicts } from "@/modules/calendar/rooms/check";
import { listResources } from "@/modules/calendar/rooms/queries";
import { timingToForm } from "@/modules/calendar/timing";
import { listEmailLists } from "@/modules/church-email/queries";
import { listSavedLists } from "@/modules/lists/queries";
import { _addPersonNote } from "@/modules/notes/actions";
import { listPersonNotes } from "@/modules/notes/queries";
import { listPrayerRequests } from "@/modules/prayer/queries";
import { listRegistrations } from "@/modules/registrations/queries";
import { getScheduleMatrix } from "@/modules/scheduling/matrix";
import { _assignPerson } from "@/modules/service-planning/assignments/actions";
import { _remindWaiting } from "@/modules/service-planning/overview-actions";
import { getServicesOverview } from "@/modules/service-planning/overview-queries";
import { planCoverage } from "@/modules/service-planning/overview-rules";
import { getRunSheet } from "@/modules/service-planning/run-sheet";
import { _addToWorkflow, _completeStep } from "@/modules/workflows/actions";
import { listMyTasks, workflowChoices } from "@/modules/workflows/queries";
import { draftListEmail, sendDraftedEmail } from "./email-drafts";
import { dayRange, localDay, whenText } from "./format";
import {
	addGroup,
	addGroupType,
	groupTypeInput,
	listGroupsForAssistant,
} from "./groups";
import { findPeople, personProfile } from "./queries";

export type ToolContext = { user: AppUser; now: Date; tz: string };

export type AssistantTool<S extends z.ZodRawShape = z.ZodRawShape> = {
	name: string;
	title: string;
	description: string;
	input: S;
	/** Changes something (Claude asks before using it). */
	write: boolean;
	/** Removes or sends something that can't be taken back. */
	destructive?: boolean;
	run: (ctx: ToolContext, args: z.infer<z.ZodObject<S>>) => Promise<unknown>;
};

function tool<S extends z.ZodRawShape>(t: AssistantTool<S>): AssistantTool {
	return t as unknown as AssistantTool;
}

const id = z.string().trim().min(1).max(64);
const ymd = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
	.describe("A date, YYYY-MM-DD, in the church's time zone (Central)");
const hm = z
	.string()
	.regex(/^\d{2}:\d{2}$/, "Use 24-hour HH:MM.")
	.describe("A time, 24-hour HH:MM, church time");

// ─── Who / people ──────────────────────────────────────────────────────────

const whoAmI = tool({
	name: "who_am_i",
	title: "Who am I",
	description:
		"The leader-app account Claude is acting for, today's date at the church, and what this account may do. Call this first in a new conversation.",
	input: {},
	write: false,
	run: async ({ user, now, tz }) => ({
		name: `${user.firstName} ${user.lastName}`,
		role: user.role,
		today: localDay(now, tz),
		timeZone: tz,
		canDo: {
			readPeople: can(user, "people.read"),
			calendarEvents: can(user, "event.create"),
			emailLists: can(user, "email.send"),
			scheduleVolunteers: can(user, "serviceplan.assign"),
			followUpTasks: can(user, "workflow.work"),
			notes: can(user, "notes.staff") || can(user, "notes.leaders"),
			prayerRequests: can(user, "prayer.read"),
		},
		neverAvailable:
			"Children (18 and under) and medical notes are never shared with Claude. Exports, roles and settings stay in the leader app.",
	}),
});

const findPeopleTool = tool({
	name: "find_people",
	title: "Find people",
	description:
		"Search adults in the church database by name or email. Returns ids to use with other tools. Children are never returned.",
	input: {
		query: z.string().trim().min(1).max(100).describe("Name or email"),
		limit: z.number().int().min(1).max(50).optional(),
	},
	write: false,
	run: ({ user, now }, a) => findPeople(user, a.query, { limit: a.limit, now }),
});

const getPersonTool = tool({
	name: "get_person",
	title: "Get a person",
	description:
		"One adult's profile: contact info, membership status, household (adults by name, children only counted), groups, serve teams, follow-ups and upcoming serving.",
	input: { person_id: id },
	write: false,
	run: ({ user, now }, a) => personProfile(user, a.person_id, now),
});

const getNotesTool = tool({
	name: "get_person_notes",
	title: "Read notes about a person",
	description:
		"Staff/leader notes about an adult that this account may read. Viewing is recorded in the audit log.",
	input: { person_id: id },
	write: false,
	run: async ({ user, now }, a) => {
		await personProfile(user, a.person_id, now); // adults only
		const v = await listPersonNotes(user, a.person_id, { today: now });
		if (!v) return { notes: [], note: "No notes you can read." };
		return {
			notes: v.notes.map((n) => ({
				id: n.id,
				text: n.body,
				whoCanSee: n.visibility === "staff" ? "Staff only" : "Staff + leaders",
				by: n.author ? `${n.author.firstName} ${n.author.lastName}` : null,
				on: n.createdAt.toISOString().slice(0, 10),
			})),
		};
	},
});

const addNoteTool = tool({
	name: "add_person_note",
	title: "Add a note about a person",
	description:
		"Save a note on an adult's profile. who_can_see: 'staff' (staff only) or 'leaders' (staff + leaders). Confirm the wording with the person first.",
	input: {
		person_id: id,
		note: z.string().trim().min(1).max(5000),
		who_can_see: z.enum(["staff", "leaders"]),
	},
	write: true,
	run: async ({ user, now }, a) => {
		await personProfile(user, a.person_id, now); // adults only
		const r = await _addPersonNote(
			user,
			{ personId: a.person_id, visibility: a.who_can_see, body: a.note },
			{ today: now },
		);
		return { saved: true, noteId: r.id };
	},
});

// ─── Calendar ──────────────────────────────────────────────────────────────

const calendarsTool = tool({
	name: "list_calendars_and_rooms",
	title: "Calendars and rooms",
	description:
		"The church calendars (with whether events there need approval) and the rooms/equipment that can be booked. Use these ids with create_event.",
	input: {},
	write: false,
	run: async ({ user }) => {
		const [calendars, rooms] = await Promise.all([
			listCalendars(user),
			listResources(user),
		]);
		return {
			calendars: calendars.map((c) => ({
				id: c.id,
				name: c.name,
				needsApproval: c.requiresApproval,
				public: c.isPublic,
			})),
			rooms: rooms.map((r) => ({
				id: r.id,
				name: r.name,
				kind: r.kind,
				capacity: r.capacity,
			})),
		};
	},
});

const listEventsTool = tool({
	name: "list_events",
	title: "List calendar events",
	description:
		"Events between two dates (inclusive, up to 120 days). Defaults to the next 14 days. Includes services and events waiting for approval.",
	input: {
		from: ymd.optional(),
		to: ymd.optional(),
		calendar_id: id.optional(),
	},
	write: false,
	run: async ({ user, now, tz }, a) => {
		const from = a.from ?? localDay(now, tz);
		const to = a.to ?? localDay(new Date(now.getTime() + 14 * 86_400_000), tz);
		const { start, end } = dayRange(from, to, tz);
		const rows = await listEventsInRange(user, start, end, {
			calendarIds: a.calendar_id ? [a.calendar_id] : undefined,
		});
		return {
			from,
			to,
			events: rows.slice(0, 300).map((e) => ({
				id: e.id,
				name: e.name,
				when: whenText(e.startsAt, e.endsAt, e.allDay, tz),
				calendar: e.calendarName,
				location: e.location,
				servicePlanId: e.servicePlanId,
				repeats: e.repeats,
				waitingForApproval: e.pending,
				takesSignups: e.signups,
			})),
			more: rows.length > 300,
		};
	},
});

const getEventTool = tool({
	name: "get_event",
	title: "Get an event",
	description: "One event with its description, rooms and approval state.",
	input: { event_id: id },
	write: false,
	run: async ({ user, tz }, a) => {
		const e = await getEvent(user, a.event_id);
		if (!e) return { found: false };
		return {
			id: e.id,
			name: e.name,
			when: whenText(e.startsAt, e.endsAt, e.allDay, tz),
			calendar: e.calendarName,
			location: e.location,
			description: e.description,
			rooms: e.resources.map((r) => r.name),
			approval: e.approvalStatus,
			repeats: Boolean(e.seriesId),
			servicePlanId: e.servicePlanId,
			createdBy: e.createdBy,
			visibility: e.visibility,
		};
	},
});

const checkRoomsTool = tool({
	name: "check_rooms",
	title: "Check if rooms are free",
	description:
		"Whether rooms are already booked at a time. Returns any clashes.",
	input: {
		date: ymd,
		start_time: hm,
		end_time: hm,
		room_ids: z.array(id).min(1).max(10),
	},
	write: false,
	run: async ({ user, tz }, a) => {
		requirePermission(user, "calendar.view");
		const startsAt = atLocal(a.date, a.start_time, tz);
		const endsAt = atLocal(a.date, a.end_time, tz);
		const clashes = await roomConflicts([{ startsAt, endsAt }], a.room_ids);
		return {
			free: clashes.length === 0,
			clashes: clashes.map((c) => ({
				room: c.resourceName,
				event: c.eventName,
				when: whenText(c.startsAt, null, false, tz),
			})),
		};
	},
});

const repeatEnum = z.enum([
	"none",
	"daily",
	"weekdays",
	"weekly",
	"biweekly",
	"monthly_nth",
	"monthly_day",
	"yearly",
]);

const createEventTool = tool({
	name: "create_event",
	title: "Create a calendar event",
	description:
		"Add an event to a church calendar. For a timed event give start_time (and usually end_time); for all day set all_day. Rooms clash → it stops and lists the clash; only set book_anyway after the person agrees. Events on calendars that need approval wait for an approver unless this account can approve. Repeats: weekly/biweekly use the start date's weekday; give repeat_count.",
	input: {
		name: z.string().trim().min(1).max(200),
		calendar_id: id,
		date: ymd,
		start_time: hm.optional(),
		end_time: hm.optional(),
		end_date: ymd.optional().describe("Last day, for multi-day events"),
		all_day: z.boolean().optional(),
		location: z.string().trim().max(200).optional(),
		description: z.string().trim().max(5000).optional(),
		room_ids: z.array(id).max(30).optional(),
		repeat: repeatEnum.optional(),
		repeat_count: z.number().int().min(1).max(200).optional(),
		book_anyway: z.boolean().optional(),
	},
	write: true,
	run: async ({ user, tz }, a) => {
		const allDay = a.all_day ?? !a.start_time;
		const repeat = a.repeat ?? "none";
		const r = await _createEvent(user, {
			name: a.name,
			calendarId: a.calendar_id,
			allDay,
			startDate: a.date,
			startTime: allDay ? undefined : a.start_time,
			endDate: a.end_date ?? (allDay ? undefined : a.date),
			endTime: allDay ? undefined : a.end_time,
			location: a.location,
			description: a.description,
			repeat,
			ends: "count",
			count: repeat === "none" ? undefined : (a.repeat_count ?? 10),
			resourceIds: a.room_ids ?? [],
			allowConflicts: a.book_anyway ?? false,
		});
		return describeSaved(user, r.id, tz, "created");
	},
});

const updateEventTool = tool({
	name: "update_event",
	title: "Change an event",
	description:
		"Rename, move or change one event (or one date of a repeating event). Only the fields given change. Services are changed in the leader app, not here.",
	input: {
		event_id: id,
		name: z.string().trim().min(1).max(200).optional(),
		date: ymd.optional(),
		start_time: hm.optional(),
		end_time: hm.optional(),
		location: z.string().trim().max(200).optional(),
		description: z.string().trim().max(5000).optional(),
		room_ids: z.array(id).max(30).optional(),
		book_anyway: z.boolean().optional(),
	},
	write: true,
	run: async ({ user, tz }, a) => {
		const e = await getEvent(user, a.event_id);
		if (!e) return { found: false };
		const t = timingToForm(e, tz);
		const moved = a.date && a.date !== t.startDate;
		const r = await _updateEvent(user, {
			id: e.id,
			scope: "one",
			name: a.name ?? e.name,
			calendarId: e.calendarId ?? "",
			allDay: t.allDay,
			startDate: a.date ?? t.startDate,
			startTime: a.start_time ?? t.startTime,
			endDate: moved ? a.date : t.endDate,
			endTime: a.end_time ?? t.endTime,
			location: a.location ?? e.location ?? undefined,
			description: a.description ?? e.description ?? undefined,
			repeat: "none",
			resourceIds: a.room_ids ?? e.resources.map((x) => x.id),
			allowConflicts: a.book_anyway ?? false,
			visibility: e.visibility,
			featured: e.featured,
		});
		return describeSaved(user, r.id, tz, "updated");
	},
});

const cancelEventTool = tool({
	name: "cancel_event",
	title: "Cancel an event",
	description:
		"Remove an event from the calendar. For a repeating event, scope is 'one' (just this date), 'following' (this and later) or 'all'. Always confirm with the person first.",
	input: {
		event_id: id,
		scope: z.enum(["one", "following", "all"]).optional(),
	},
	write: true,
	destructive: true,
	run: async ({ user }, a) => {
		const r = await _deleteEvent(user, {
			id: a.event_id,
			scope: a.scope ?? "one",
		});
		return { cancelled: r.count };
	},
});

async function describeSaved(
	user: AppUser,
	eventId: string,
	tz: string,
	verb: string,
) {
	const e = await getEvent(user, eventId);
	return {
		[verb]: true,
		eventId,
		name: e?.name,
		when: e ? whenText(e.startsAt, e.endsAt, e.allDay, tz) : null,
		rooms: e?.resources.map((r) => r.name) ?? [],
		waitingForApproval: e?.approvalStatus === "pending",
	};
}

function atLocal(date: string, time: string, tz: string): Date {
	return fromCampusLocal(`${date}T${time}`, tz);
}

// ─── Services ──────────────────────────────────────────────────────────────

const servicesTool = tool({
	name: "list_services",
	title: "Upcoming services",
	description:
		"The next services with how full their teams are (filled, waiting for an answer, open spots).",
	input: {},
	write: false,
	run: async ({ user, now, tz }) => {
		const o = await getServicesOverview(user, now);
		const plans = [
			...(o.next ? [o.next] : []),
			...o.coming.filter((p) => p.id !== o.next?.id),
		];
		return {
			services: plans.map((p) => ({
				planId: p.id,
				title: p.title,
				type: p.typeName,
				when: whenText(p.startsAt, null, false, tz),
				series: p.seriesTitle,
				topic: p.topic,
				spots: p.coverage
					? {
							needed: p.coverage.needed,
							confirmed: p.coverage.confirmed,
							waiting: p.coverage.waiting,
							open: p.coverage.open,
						}
					: null,
			})),
		};
	},
});

const getServiceTool = tool({
	name: "get_service",
	title: "Get a service plan",
	description:
		"One service (the next one when plan_id is left out): order of service with times, who is serving by team and whether they accepted, and open spots with position ids for schedule_volunteer.",
	input: { plan_id: id.optional() },
	write: false,
	run: async ({ user, now, tz }, a) => {
		const s = await getRunSheet(user, { planId: a.plan_id ?? null, now });
		if (!s) return { found: false };
		const matrix = await getScheduleMatrix(user, {
			typeId: null,
			month: s.plan.startsAt.toISOString().slice(0, 7),
			planIds: [s.plan.id],
			count: null,
		}).catch(() => null);
		const idx = matrix?.plans.findIndex((p) => p.id === s.plan.id) ?? -1;
		const coverage =
			matrix && idx >= 0 ? planCoverage(matrix.teams, idx) : null;
		return {
			planId: s.plan.id,
			title: s.plan.title,
			when: whenText(s.plan.startsAt, null, false, tz),
			series: s.plan.seriesTitle,
			topic: s.plan.topic,
			order: s.items.map((it) => ({
				time:
					it.itemType === "header"
						? null
						: whenText(it.startsAt, null, false, tz).split(", ").pop(),
				title: it.title,
				kind: it.itemType,
				minutes: it.durationSeconds
					? Math.round(it.durationSeconds / 60)
					: null,
			})),
			teams: s.teams.map((t) => ({
				team: t.name,
				people: t.people.map((p) => ({
					name: p.name,
					position: p.position,
					answer: p.status,
				})),
			})),
			openSpots:
				coverage?.spots
					.filter((sp) => sp.open > 0)
					.map((sp) => ({
						positionId: sp.positionId,
						position: sp.positionName,
						team: sp.teamName,
						open: sp.open,
						saidNo: sp.declined,
					})) ?? [],
		};
	},
});

const remindTool = tool({
	name: "remind_unaccepted",
	title: "Remind volunteers who haven't answered",
	description:
		"Send the usual reminder (email + app alert) to everyone on a service who hasn't accepted yet. Each person gets at most one reminder a day.",
	input: { plan_id: id },
	write: true,
	run: ({ user, now }, a) => _remindWaiting(user, { planId: a.plan_id }, now),
});

const scheduleTool = tool({
	name: "schedule_volunteer",
	title: "Schedule a volunteer",
	description:
		"Put an adult into a position on a service (get position ids from get_service, person ids from find_people). They get the usual 'you're scheduled' email and alert and can accept or decline.",
	input: { plan_id: id, position_id: id, person_id: id },
	write: true,
	run: async ({ user, now }, a) => {
		await personProfile(user, a.person_id, now); // adults only
		const r = await _assignPerson(user, {
			planId: a.plan_id,
			teamPositionId: a.position_id,
			personId: a.person_id,
		});
		// Asked for through Claude, so send now (the matrix waits for the
		// mail button; docs/07 § 146).
		await _sendScheduleNotices(user, { assignmentId: r.id });
		return { scheduled: true, assignmentId: r.id };
	},
});

// ─── Sign-ups, prayer ──────────────────────────────────────────────────────

const registrationsTool = tool({
	name: "list_registrations",
	title: "Sign-ups",
	description:
		"Upcoming registrations/sign-ups with how many are in, waiting list and spots left.",
	input: {},
	write: false,
	run: async ({ user, now, tz }) => {
		requirePermission(user, "registration.view");
		const rows = await listRegistrations(user, now);
		return {
			registrations: rows.map((r) => ({
				id: r.id,
				name: r.eventName,
				when: r.startsAt ? whenText(r.startsAt, null, r.allDay, tz) : null,
				signedUp: r.confirmed,
				waitlist: r.waitlisted,
				spotsLeft: r.spotsLeft,
				draft: r.draft,
				status: r.window,
			})),
		};
	},
});

const prayerTool = tool({
	name: "list_prayer_requests",
	title: "Prayer requests",
	description:
		"Prayer requests sent to the church: 'new' (not prayed over yet), 'prayed' or 'archived'. Treat them with care; reading is recorded in the audit log.",
	input: { view: z.enum(["new", "prayed", "archived"]).optional() },
	write: false,
	run: async ({ user, now }, a) => {
		const rows = await listPrayerRequests(user, a.view ?? "new", now);
		return {
			requests: rows.slice(0, 100).map((r) => ({
				from: r.name,
				request: r.body,
				wantsContact: r.wantsContact,
				on: r.createdAt.toISOString().slice(0, 10),
			})),
		};
	},
});

// ─── Email ─────────────────────────────────────────────────────────────────

const listsTool = tool({
	name: "list_saved_lists",
	title: "Saved people lists",
	description:
		"The saved People lists (e.g. Serve Team, New visitors) with how many people are on each. Use the id with preview_email.",
	input: {},
	write: false,
	run: async ({ user, now }) => {
		const rows = await listSavedLists(user, { today: now });
		return {
			lists: rows.map((l) => ({ id: l.id, name: l.name, people: l.count })),
		};
	},
});

const previewEmailTool = tool({
	name: "preview_email",
	title: "Preview an email to a list",
	description:
		"Step 1 of 2. Draft an email to a saved list and see exactly who gets it (children and people who turned church emails off are skipped). Write {first_name} for each person's first name. Show the person the subject, message and count, and only call send_email after they clearly say yes.",
	input: {
		list_id: id,
		subject: z.string().trim().min(1).max(150),
		message: z.string().trim().min(1).max(10000),
	},
	write: false,
	run: async ({ user, now }, a) => {
		await listEmailLists(user); // email.send + lists.read
		return draftListEmail(
			user,
			{ listId: a.list_id, subject: a.subject, body: a.message },
			now,
		);
	},
});

const sendEmailTool = tool({
	name: "send_email",
	title: "Send a previewed email",
	description:
		"Step 2 of 2. Sends the email from preview_email (by its draftId), exactly as previewed. Only after the person has seen the preview and said yes. Drafts expire after an hour.",
	input: { draft_id: id },
	write: true,
	destructive: true,
	run: ({ user, now }, a) =>
		sendDraftedEmail(user, { draftId: a.draft_id }, now),
});

// ─── Tasks & follow-up ─────────────────────────────────────────────────────

const tasksTool = tool({
	name: "list_my_tasks",
	title: "My follow-up tasks",
	description:
		"Follow-up tasks waiting on this account, plus unassigned ones, soonest due first. Use the cardId with complete_task.",
	input: {},
	write: false,
	run: async ({ user, now, tz }) => {
		const { mine, unassigned } = await listMyTasks(user, now);
		const row = (t: (typeof mine)[number]) => ({
			cardId: t.id,
			person: t.name,
			personId: t.personId,
			workflow: t.workflowName,
			task: t.stepName,
			details: t.stepDescription,
			due: t.dueAt ? localDay(t.dueAt, tz) : null,
			late: t.due === "overdue",
		});
		return { mine: mine.map(row), unassigned: unassigned.map(row) };
	},
});

const workflowsTool = tool({
	name: "list_workflows",
	title: "Follow-up workflows",
	description: "Workflows a person can be added to (e.g. New guest welcome).",
	input: {},
	write: false,
	run: async ({ user }) => ({ workflows: await workflowChoices(user) }),
});

const addToWorkflowTool = tool({
	name: "add_to_workflow",
	title: "Add a person to a workflow",
	description:
		"Start follow-up for an adult: adds them to a workflow's first step (creates the task for whoever that step is assigned to).",
	input: { person_id: id, workflow_id: id },
	write: true,
	run: async ({ user, now }, a) => {
		await personProfile(user, a.person_id, now); // adults only
		const r = await _addToWorkflow(
			user,
			{ personId: a.person_id, workflowId: a.workflow_id },
			now,
		);
		return { added: r.created, alreadyThere: !r.created, cardId: r.cardId };
	},
});

const completeTaskTool = tool({
	name: "complete_task",
	title: "Mark a task done",
	description:
		"Mark the current step of a follow-up card done; the card moves to its next step.",
	input: { card_id: id },
	write: true,
	run: async ({ user, now }, a) => {
		await _completeStep(user, { id: a.card_id }, now);
		return { done: true };
	},
});

// ─── Groups ────────────────────────────────────────────────────────────────

const listGroupsTool = tool({
	name: "list_groups",
	title: "List groups",
	description:
		"Every group type and group in the leader app, with type, who can see and join it, schedule, place and member count.",
	input: {},
	write: false,
	run: ({ user }) => listGroupsForAssistant(user),
});

const addGroupTypeTool = tool({
	name: "add_group_type",
	title: "Add a group type",
	description:
		"Add a group type (e.g. Small Groups). If a type with this name already exists, it is reused and nothing new is made.",
	input: groupTypeInput,
	write: true,
	run: async ({ user }, a) => addGroupType(user, a),
});

const addGroupTool = tool({
	name: "add_group",
	title: "Add a group",
	description:
		"Add a group with its details. If a group with this name already exists, nothing new is made (created: false). Leaders and members are added in the app.",
	input: {
		name: z.string().trim().min(1).max(120),
		group_type_id: id.optional().describe("From list_groups or add_group_type"),
		description: z.string().trim().max(4000).optional(),
		contact_email: z.string().trim().max(200).optional(),
		who_can_join: z
			.enum(["open", "request", "closed"])
			.optional()
			.describe(
				"open = anyone joins; request = a leader approves (default); closed",
			),
		visibility: z
			.enum(["public", "link", "private"])
			.optional()
			.describe(
				"public = listed in Find a group (default); link = link only; private = members only",
			),
		meets_every: z.enum(["weekly", "biweekly", "monthly"]).optional(),
		meets_day: z
			.number()
			.int()
			.min(0)
			.max(6)
			.optional()
			.describe("0 = Sunday … 6 = Saturday; needed with meets_every"),
		starts_at: hm.optional(),
		ends_at: hm.optional(),
		schedule_note: z
			.string()
			.trim()
			.max(200)
			.optional()
			.describe("Extra words, or the schedule when it isn't a set day/time"),
		online: z.boolean().optional(),
		place_name: z.string().trim().max(200).optional(),
		address: z.string().trim().max(300).optional(),
		online_link: z.string().trim().max(500).optional(),
	},
	write: true,
	run: async ({ user }, a) =>
		addGroup(user, {
			name: a.name,
			groupTypeId: a.group_type_id,
			description: a.description,
			contactEmail: a.contact_email,
			joinMode: a.who_can_join,
			visibility: a.visibility,
			meetsEvery: a.meets_every,
			meetsDay: a.meets_day,
			meetsStart: a.starts_at,
			meetsEnd: a.ends_at,
			schedule: a.schedule_note,
			locationType: a.online ? "virtual" : "physical",
			location: a.place_name,
			address: a.address,
			virtualUrl: a.online_link,
		}),
});

export const ASSISTANT_TOOLS: AssistantTool[] = [
	whoAmI,
	findPeopleTool,
	getPersonTool,
	getNotesTool,
	addNoteTool,
	calendarsTool,
	listEventsTool,
	getEventTool,
	checkRoomsTool,
	createEventTool,
	updateEventTool,
	cancelEventTool,
	servicesTool,
	getServiceTool,
	remindTool,
	scheduleTool,
	registrationsTool,
	prayerTool,
	listsTool,
	previewEmailTool,
	sendEmailTool,
	tasksTool,
	workflowsTool,
	addToWorkflowTool,
	completeTaskTool,
	listGroupsTool,
	addGroupTypeTool,
	addGroupTool,
];

/** Run one tool for this person. Throws the app's usual errors. */
export async function runAssistantTool(
	user: AppUser,
	name: string,
	args: unknown,
	now = new Date(),
): Promise<unknown> {
	const t = ASSISTANT_TOOLS.find((x) => x.name === name);
	if (!t) throw new Error(`No tool called ${name}.`);
	const parsed = z.object(t.input).parse(args ?? {});
	const { timezone } = await getChurchPlace();
	return t.run({ user, now, tz: timezone }, parsed);
}
