// Zod schemas for groups (docs/07 § 37).

import { z } from "zod";

const id = z.string().min(1);
const optional = <T extends z.ZodTypeAny>(s: T) =>
	z.preprocess((v) => (v === "" || v == null ? undefined : v), s.optional());

export const JOIN_MODES = ["open", "request", "closed"] as const;
export type JoinMode = (typeof JOIN_MODES)[number];

export const VISIBILITIES = ["public", "link", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];
export const MEETS_EVERY = ["weekly", "biweekly", "monthly"] as const;
export type MeetsEvery = (typeof MEETS_EVERY)[number];
export const LOCATION_TYPES = ["physical", "virtual"] as const;

const checkbox = z.preprocess(
	(v) => v === true || v === "on" || v === "true",
	z.boolean(),
);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time.");
const count = z.coerce
	.number({ message: "Use a whole number." })
	.int("Use a whole number.")
	.min(1, "Use a number above 0.")
	.max(10000);

/** New group (leader app, group.manage). The rest lives on Settings. */
export const groupFormSchema = z.object({
	name: z.string().trim().min(1, "Give the group a name.").max(120),
	groupTypeId: optional(id),
	description: optional(z.string().trim().max(4000)),
	joinMode: z.enum(JOIN_MODES).default("request"),
	visibility: z.enum(VISIBILITIES).default("public"),
});
export type GroupForm = z.infer<typeof groupFormSchema>;

// ─── Settings sections (group.edit) ────────────────────────────────────────

export const basicsSchema = z.object({
	id,
	name: z.string().trim().min(1, "Give the group a name.").max(120),
	groupTypeId: optional(id),
});

export const promoteSchema = z.object({
	id,
	description: optional(z.string().trim().max(4000)),
	contactEmail: optional(
		z
			.string()
			.trim()
			.toLowerCase()
			.email("That email doesn't look right.")
			.max(200),
	),
	showLeaders: checkbox,
	showSchedule: checkbox,
});

const meetingFields = {
	meetsEvery: optional(z.enum(MEETS_EVERY)),
	meetsDay: optional(z.coerce.number().int().min(0).max(6)),
	meetsStart: optional(time),
	meetsEnd: optional(time),
	/** Extra words, e.g. "Starts Jan 12" or a custom schedule. */
	schedule: optional(z.string().trim().max(200)),
	locationType: z.enum(LOCATION_TYPES).default("physical"),
	location: optional(z.string().trim().max(200)),
	address: optional(z.string().trim().max(300)),
	virtualUrl: optional(
		z
			.string()
			.trim()
			.url("Paste the full link, starting with https://")
			.max(500)
			.refine(
				(u) => /^https:\/\//i.test(u),
				"Use a link that starts with https://",
			),
	),
};

function meetingRules<T extends z.ZodRawShape>(shape: z.ZodObject<T>) {
	return shape.superRefine((v: Record<string, unknown>, ctx) => {
		if (v.meetsEvery && v.meetsDay === undefined) {
			ctx.addIssue({
				code: "custom",
				path: ["meetsDay"],
				message: "Pick the day it meets.",
			});
		}
		if (v.meetsEnd && !v.meetsStart) {
			ctx.addIssue({
				code: "custom",
				path: ["meetsStart"],
				message: "Add a start time.",
			});
		}
		if (
			typeof v.meetsStart === "string" &&
			typeof v.meetsEnd === "string" &&
			v.meetsEnd <= v.meetsStart
		) {
			ctx.addIssue({
				code: "custom",
				path: ["meetsEnd"],
				message: "End after it starts.",
			});
		}
	});
}

export const meetingSchema = meetingRules(z.object({ id, ...meetingFields }));

const availabilityFields = {
	joinMode: z.enum(JOIN_MODES),
	closedMessage: optional(z.string().trim().max(100)),
};

export const availabilitySchema = z.object({
	id,
	...availabilityFields,
	autoCloseOn: optional(
		z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
	),
	closeAtCount: optional(count),
	alertAtCount: optional(count),
	visibility: z.enum(VISIBILITIES),
	membersConfidential: checkbox,
});

/**
 * What a group's own leader may change from the members app: about, when
 * and where, and who can join. Name, type, picture and visibility stay
 * with staff.
 */
export const leaderGroupFormSchema = meetingRules(
	z.object({
		id,
		description: optional(z.string().trim().max(4000)),
		...meetingFields,
		...availabilityFields,
	}),
);

export const groupIdSchema = z.object({ groupId: id });
export const memberIdSchema = z.object({ memberId: id });

export const joinGroupSchema = z.object({
	groupId: id,
	personIds: z.array(id).min(1, "Choose who's joining.").max(20),
});

export const leaveGroupSchema = z.object({ groupId: id, personId: id });

export const decideRequestSchema = z.object({
	memberId: id,
	approve: z.boolean(),
});

export const addMemberSchema = z.object({
	groupId: id,
	personId: id,
	role: z.enum(["leader", "member"]).default("member"),
});

export const setRoleSchema = z.object({
	memberId: id,
	role: z.enum(["leader", "member"]),
});

export const groupTypeSchema = z.object({
	id: optional(id),
	name: z.string().trim().min(1, "Give the type a name.").max(80),
	description: optional(z.string().trim().max(500)),
});

export const setGroupTypeActiveSchema = z.object({
	id,
	isActive: z.boolean(),
});

export const VISIBILITY_LABEL: Record<Visibility, string> = {
	public: "Public — listed in “Find a group”",
	link: "Link only — not listed; anyone with the link can see it",
	private: "Private — only people in the group",
};

export const WEEKDAYS = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
] as const;

export const JOIN_MODE_LABEL: Record<JoinMode, string> = {
	open: "Anyone can join",
	request: "Ask to join (a leader approves)",
	closed: "Not taking new people",
};

export const groupTagSchema = z.object({
	id: optional(id),
	category: optional(z.string().trim().max(60)),
	name: z.string().trim().min(1, "Give the tag a name.").max(60),
});

export const groupTagIdSchema = z.object({ tagId: id });

export const setGroupTagsSchema = z.object({
	groupId: id,
	tagIds: z.array(id).max(50),
});

// ─── Group events (docs/07 § 39) ───────────────────────────────────────────

export const REMINDER_CHOICES = [1, 2, 3, 7] as const;

const reminderDays = optional(z.coerce.number().int().min(0).max(14));

export const eventDefaultsSchema = z.object({
	id,
	reminderDaysBefore: reminderDays,
	askRsvp: checkbox,
	allowGuests: checkbox,
	attendanceReminder: checkbox,
});

export const groupEventSchema = z
	.object({
		groupId: id,
		id: optional(id),
		name: z.string().trim().min(1, "Give it a name.").max(120),
		description: optional(z.string().trim().max(2000)),
		date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
		start: time,
		end: time,
		location: optional(z.string().trim().max(200)),
		askRsvp: checkbox,
		allowGuests: checkbox,
		reminderDaysBefore: reminderDays,
	})
	.refine((v) => v.end > v.start, {
		path: ["end"],
		message: "End after it starts.",
	});

export const addMeetingsSchema = z.object({
	groupId: id,
	count: z.coerce.number().int().min(1).max(12),
});

export const eventIdSchema = z.object({ eventId: id });

export const cancelEventSchema = z.object({
	eventId: id,
	canceled: z.boolean(),
});

export const rsvpSchema = z.object({
	eventId: id,
	personId: id,
	response: z.enum(["yes", "maybe", "no"]),
	guests: z.coerce.number().int().min(0).max(10).default(0),
});

/** A guest answering a shared group event (docs/07 § 112). */
export const guestRsvpSchema = z.object({
	eventId: id,
	response: z.enum(["yes", "maybe", "no"], { error: "Pick an answer." }),
	guests: z.coerce.number().int().min(0).max(10).default(0),
});

export const attendanceSchema = z.object({
	eventId: id,
	presentPersonIds: z.array(id).max(500),
	visitorCount: z.coerce.number().int().min(0).max(500).default(0),
});

// ─── Resources (docs/07 § 41) ──────────────────────────────────────────────

export const RESOURCE_VISIBILITIES = ["members", "leaders"] as const;
export const RESOURCE_VISIBILITY_LABEL = {
	members: "Everyone in the group",
	leaders: "Leaders only",
} as const;

const resourceName = z.string().trim().min(1, "Give it a name.").max(120);
const resourceDescription = optional(z.string().trim().max(1000));
const httpsLink = z
	.string()
	.trim()
	.url("Paste the full link, starting with https://")
	.max(1000)
	.refine(
		(u) => /^https:\/\//i.test(u),
		"Use a link that starts with https://",
	);

/** Add a link, or change any resource's details (and a link's address). */
export const resourceSchema = z.object({
	groupId: id,
	id: optional(id),
	name: resourceName,
	description: resourceDescription,
	visibility: z.enum(RESOURCE_VISIBILITIES).default("members"),
	url: optional(httpsLink),
});

/** Ask for a signed upload link before the browser sends a file. */
export const startUploadSchema = z.object({
	groupId: id,
	fileName: z.string().trim().min(1).max(200),
	size: z.coerce.number().int(),
});

/** Save a file that the browser just uploaded. */
export const saveFileSchema = z.object({
	groupId: id,
	key: z.string().min(1).max(300),
	fileName: z.string().trim().min(1).max(200),
	name: resourceName,
	description: resourceDescription,
	visibility: z.enum(RESOURCE_VISIBILITIES).default("members"),
});

export const resourceIdSchema = z.object({ resourceId: id });

// ─── Automations (docs/07 § 44) ────────────────────────────────────────────

/** Welcome + request alert: a group's own leaders or staff. */
export const automationsSchema = z.object({
	id,
	welcomeOn: checkbox,
	welcomeMessage: optional(z.string().trim().max(2000)),
	notifyLeadersOfRequests: checkbox,
});

/** Tag on join: staff who can tag people. Empty = off. */
export const joinTagSchema = z.object({
	id,
	joinTagId: optional(id),
});
