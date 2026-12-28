// Permission matrix + helpers.
//
// Source of truth for the policy: docs/04-permissions-and-roles.md.
// This file is where that policy becomes code. When you add a permission,
// add it here AND add rows to the matrix for every role AND add a test row
// in permissions.test.ts.
//
// Usage:
//   requirePermission(user, "serviceplan.read", plan);   // throws ForbiddenError
//   can(user, "audit.read");                              // boolean, for UI
//
// Why a flat matrix over policy classes: readable, testable, small. See
// docs/04 § "Why a matrix, not a decorator / policy-class-per-entity".

import { ForbiddenError } from "./errors";
import type {
	AppModule,
	AppRole,
	AppUser,
	GrantLevel,
} from "./get-current-user";

// ─── Permissions ────────────────────────────────────────────────────────────

export type Permission =
	/** Directory-wide without a resource; members/volunteers: self + own household (scoped). */
	| "people.read"
	/** See people 18 and under outside your own household (admins + staff only). */
	| "people.read_minors"
	| "people.create"
	| "people.update"
	| "people.delete"
	/** Bring people in from a Planning Center (or other) CSV export. */
	| "people.import"
	| "people.export"
	| "people.stats"
	| "tags.read"
	| "tags.apply"
	| "tags.manage"
	| "lists.read"
	| "lists.manage"
	| "lists.manage_any"
	| "fields.manage"
	| "household.read"
	| "household.manage"
	/** Adults in a household updating their own children / adding a child. */
	| "household.family_edit"
	/** Read + write private notes visible to admins and staff only. */
	| "notes.staff"
	/** Read + write private notes shared with leaders who have People: manage. */
	| "notes.leaders"
	/** Remove anyone's note (authors can always remove their own). */
	| "notes.delete_any"
	| "campus.read"
	| "campus.manage"
	| "event.read"
	| "event.create"
	| "event.update"
	| "event.delete"
	| "calendar.view"
	| "calendar.manage"
	| "calendar.require_approval"
	| "calendar.publish"
	| "event.approve"
	| "registration.view"
	| "registration.edit"
	| "registration.manage"
	| "registration.signup"
	| "registration.payments"
	/** Leader app: see every group (hidden ones too) and its roster. */
	| "group.view"
	/** Edit any group: details, picture, members, requests. */
	| "group.edit"
	/** Create and delete groups; manage group types. */
	| "group.manage"
	/** Run one group (scoped: a leader of that group), or group.edit. */
	| "group.lead"
	/** See a group's members with contact info (scoped: active members). */
	| "group.roster"
	/** Join / ask to join for yourself and your own children (scoped). */
	| "group.join"
	/**
	 * Read any group's chat and remove any message (admin + staff; each read
	 * of a chat you're not in is audited). docs/07 § 42.
	 */
	| "group.chat_oversee"
	/** Turn app notifications on/off on your own devices; mute chats (everyone). */
	| "notifications.subscribe"
	/** Finish or skip your own first-time welcome steps (everyone, docs/07 § 104). */
	| "account.welcome"
	/**
	 * Delete your own account from the members app (App Store rule, docs/07
	 * § 140). Admins and staff can't: another admin changes their role first.
	 */
	| "account.delete"
	/** Connect Claude to the leader app (docs/07 § 105). Admin + staff. */
	| "assistant.connect"
	/** Make your own Visitor record when the church has none for you (QR join, docs/07 § 45). */
	| "people.create_self"
	| "household.start"
	| "household.join"
	| "household.find"
	| "household.requests"
	/** Find duplicate records and merge two into one (docs/07 § 46). */
	| "people.merge"
	/** Add, rename and archive serve teams and their positions (docs/07 § 47). */
	| "team.manage"
	| "servicetype.manage"
	/** Add or remove dates someone can't serve. Members: their own (docs/07 § 47). */
	| "blockout.edit"
	/** Take an open serving spot yourself (sign-up sheets / open to team, docs/07 § 48). */
	| "assignment.claim"
	| "serve.self"
	/**
	 * Schedule one serve team from the members app (scoped: a leader of that
	 * team), or anyone who schedules Services. docs/07 § 63.
	 */
	| "team.lead"
	/** Build forms (connect card, serve interest, baptism…) — docs/07 § 64. */
	| "forms.manage"
	/** Read what people send in through forms; mark them reviewed. */
	| "forms.submissions"
	/** Build follow-up workflows (steps, emails, who gets cards) — docs/07 § 65. */
	| "workflow.manage"
	/**
	 * Work workflow cards: add people, finish steps, assign, note. Admin,
	 * staff, and leaders with People: Edit. Children's cards need
	 * people.read_minors too.
	 */
	| "workflow.work"
	/** Email everyone on a saved list (adults with an email who haven't opted out) — docs/07 § 67. */
	| "email.send"
	/** Turn on and write the automatic birthday / anniversary emails — docs/07 § 67. */
	| "email.greetings"
	/** See attendance numbers, charts and downloads (docs/07 § 68). */
	| "attendance.view"
	/**
	 * Enter headcounts (scoped: on a counting team for that event, e.g.
	 * Ushers), or admin / staff / leaders with Check-ins: Edit.
	 */
	| "attendance.count"
	/** Add check-in events, headcount groups and counting teams. */
	| "attendance.manage"
	/** Run a kids check-in station: find families, check children in and out (docs/07 § 69). */
	| "checkin.run"
	/** Pre-check your own children for kids check-in from the members app (docs/07 § 70). */
	| "checkin.precheck"
	/** Allergy + medical notes (docs/07 § 73): admin, staff, own household grown-ups. */
	| "medical.read"
	| "medical.edit"
	| "prayer.submit"
	| "prayer.manage"
	/**
	 * Read members' prayer requests and mark them prayed for: admin + staff,
	 * and prayer partners (leader/volunteer with a Prayer grant). docs/07 § 51.
	 */
	| "prayer.read"
	/** Read, approve (puts it on the calendar) and decline facility requests — same people as event.approve. docs/07 § 52. */
	| "facility.review"
	/** Set the members app Home's Sunday photo / video (admin). docs/07 § 90. */
	| "home.manage"
	/** Write announcements & pages for the members app (admin + staff). docs/07 § 110. */
	| "pages.manage"
	/** See members app page views (counts only; admin + staff). docs/07 § 110. */
	| "views.read"
	/** Open Heart City Present and see a service's slides (admin, staff, Present viewers/editors). docs/07 § 125. */
	| "present.view"
	/** Build slides, edit song lyrics, upload backdrops, run Sundays (admin, staff, Present editors). docs/07 § 125. */
	| "present.edit"
	| "media.watch"
	/** See the kids' take-home lessons in the members app (everyone). docs/07 § 139. */
	| "kids.read"
	/** Add and change the kids' weekly take-home lessons (admin, staff, Kids editors). docs/07 § 139. */
	| "kids.manage"
	/** Send a message (app notification / email) to a group of people from the News tab, and see who opened it (admin + staff). docs/07 § 115. */
	| "messages.send"
	/** See notification setup and make the VAPID key pair (admin). docs/07 § 43. */
	| "notifications.setup"
	| "serviceplan.read"
	| "serviceplan.create"
	| "serviceplan.update"
	/** Change a plan's order of service (songs, items). Staff, plus leaders of teams marked "edits plans" (e.g. Worship). docs/07 § 95. */
	| "serviceplan.edit_order"
	| "serviceplan.delete"
	| "serviceplan.assign"
	| "assignment.respond"
	| "user.role_change"
	/** Invite someone to a leader-app role by email (admin only). */
	| "user.invite"
	| "audit.read"
	/** Change your OWN sign-in password (self-service; no resource). */
	| "account.password_change"
	/** Set up / use your OWN two-step verification (self-service). */
	| "account.two_step"
	/** See leader dashboard cards: birthdays, new profiles, plans forecast. */
	| "dashboard.leader_cards";

// ─── Resource shapes (only the fields predicates actually read) ─────────────

/** Shape required to evaluate resource-scoped `people.update` (member → own). */
export type PersonResource = { id: string; userId: string | null };

/**
 * Shape for resource-scoped `people.read` / `household.read`: the person and
 * the ids of everyone in their household (empty if none). Allowed when the
 * viewer is that person or lives in that household.
 */
export type PersonReadResource = {
	id: string;
	householdPersonIds: ReadonlyArray<string>;
};

/**
 * Shape for resource-scoped `household.family_edit`: the household's adult
 * members (head, spouse, adult). Allowed when the viewer is one of them.
 */
export type HouseholdFamilyResource = {
	householdId: string;
	adultPersonIds: ReadonlyArray<string>;
};

/**
 * Shape for resource-scoped `registration.signup`: the people being signed
 * up, and who this user may sign up (themselves + households where they're
 * a grown-up — worked out by the server, never sent by the browser).
 */
export type SignupResource = {
	personIds: ReadonlyArray<string>;
	familyPersonIds: ReadonlyArray<string>;
};

/**
 * Shape for resource-scoped `group.lead` / `group.roster`: the group's
 * leaders and its active members (leaders included), as person ids.
 */
export type GroupResource = {
	leaderPersonIds: ReadonlyArray<string>;
	memberPersonIds: ReadonlyArray<string>;
};

/** Shape for resource-scoped `team.lead`: that serve team's leaders (person ids). */
export type TeamLeadResource = { leaderPersonIds: ReadonlyArray<string> };

/** Shape for resource-scoped `attendance.count`: people on that event's counting teams. */
export type HeadcountResource = { counterPersonIds: ReadonlyArray<string> };

/** Shape required to evaluate resource-scoped `serviceplan.read` (member → assigned). */
export type PlanResource = {
	id: string;
	assignedPersonIds: ReadonlyArray<string>;
};

/** Shape required to evaluate resource-scoped `assignment.respond` (member → own). */
export type AssignmentResource = { personId: string };

// ─── Matrix ─────────────────────────────────────────────────────────────────
//
// Roles (docs/07 § 3.4): admin, staff, leader, volunteer, member, plus legacy
// `planner` (= leader with Services access, kept as fixed booleans).
// Leaders and volunteers get module access from `user.grants` (module_grants
// table); volunteers are capped at read-only whatever their grant says.

type ResourcePredicate = (user: AppUser, resource: unknown) => boolean;
type MatrixEntry = boolean | ResourcePredicate;

const LEVEL_RANK: Record<GrantLevel, number> = { view: 1, edit: 2, manage: 3 };

/** True when the user holds at least `level` on `module`. Ignores the resource. */
const grant =
	(module: AppModule, level: GrantLevel): ResourcePredicate =>
	(user) => {
		const held = user.grants?.[module];
		return held !== undefined && LEVEL_RANK[held] >= LEVEL_RANK[level];
	};

const anyOf =
	(...preds: ResourcePredicate[]): ResourcePredicate =>
	(user, resource) =>
		preds.some((p) => p(user, resource));

/** Only someone whose account isn't linked to a church record yet. */
const hasNoRecord: ResourcePredicate = (user) => user.personId === null;

/** Anyone whose account is linked to a church record. */
const hasRecord: ResourcePredicate = (user) => user.personId !== null;

/** Leads at least one active serve team (docs/07 § 95). */
const leadsATeam: ResourcePredicate = (user) =>
	(user.ledTeamIds?.length ?? 0) > 0;

/** Leads a team marked "team leaders can edit the order of service". */
const leadsPlanEditingTeam: ResourcePredicate = (user) =>
	user.ledPlanEditor === true;

const isOwnPerson: ResourcePredicate = (user, resource) => {
	const r = resource as PersonResource | undefined;
	if (!r) return false;
	return r.userId !== null && r.userId === user.id;
};

const isSelfOrHousehold: ResourcePredicate = (user, resource) => {
	const r = resource as PersonReadResource | undefined;
	if (!r || user.personId === null) return false;
	return r.id === user.personId || r.householdPersonIds.includes(user.personId);
};

const isHouseholdAdult: ResourcePredicate = (user, resource) => {
	const r = resource as HouseholdFamilyResource | undefined;
	if (!r || user.personId === null) return false;
	return r.adultPersonIds.includes(user.personId);
};

const isOwnFamilySignup: ResourcePredicate = (user, resource) => {
	const r = resource as SignupResource | undefined;
	if (!r || user.personId === null || r.personIds.length === 0) return false;
	return r.personIds.every((id) => r.familyPersonIds.includes(id));
};

const isGroupLeader: ResourcePredicate = (user, resource) => {
	const r = resource as GroupResource | undefined;
	if (!r || user.personId === null) return false;
	return r.leaderPersonIds.includes(user.personId);
};

const isGroupMember: ResourcePredicate = (user, resource) => {
	const r = resource as GroupResource | undefined;
	if (!r || user.personId === null) return false;
	return (
		r.memberPersonIds.includes(user.personId) ||
		r.leaderPersonIds.includes(user.personId)
	);
};

const isTeamLeader: ResourcePredicate = (user, resource) => {
	const r = resource as TeamLeadResource | undefined;
	if (!r || user.personId === null) return false;
	return r.leaderPersonIds.includes(user.personId);
};

const isHeadcounter: ResourcePredicate = (user, resource) => {
	const r = resource as HeadcountResource | undefined;
	if (!r || user.personId === null) return false;
	return r.counterPersonIds.includes(user.personId);
};

const isAssignedToPlan: ResourcePredicate = (user, resource) => {
	const r = resource as PlanResource | undefined;
	if (!r || user.personId === null) return false;
	return r.assignedPersonIds.includes(user.personId);
};

const isOwnAssignment: ResourcePredicate = (user, resource) => {
	const r = resource as AssignmentResource | undefined;
	if (!r || user.personId === null) return false;
	return r.personId === user.personId;
};

const matrix: Record<AppRole, Record<Permission, MatrixEntry>> = {
	admin: {
		"people.read": true,
		"people.read_minors": true,
		"people.create": true,
		"people.update": true,
		"people.delete": true,
		"people.import": true,
		"people.export": true,
		"people.stats": true,
		"tags.read": true,
		"tags.apply": true,
		"tags.manage": true,
		"lists.read": true,
		"lists.manage": true,
		"lists.manage_any": true,
		"fields.manage": true,
		"household.read": true,
		"household.manage": true,
		"household.family_edit": true,
		"notes.staff": true,
		"notes.leaders": true,
		"notes.delete_any": true,
		"campus.read": true,
		"campus.manage": true,
		"event.read": true,
		"event.create": true,
		"event.update": true,
		"event.delete": true,
		"calendar.view": true,
		"calendar.manage": true,
		"calendar.require_approval": true,
		"calendar.publish": true,
		"event.approve": true,
		"registration.view": true,
		"registration.edit": true,
		"registration.manage": true,
		"registration.payments": true,
		"registration.signup": isOwnFamilySignup,
		"group.view": true,
		"group.edit": true,
		"group.manage": true,
		"group.lead": true,
		"group.roster": true,
		"group.join": isOwnFamilySignup,
		"group.chat_oversee": true,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": false,
		"assistant.connect": true,
		"people.create_self": hasNoRecord,
		"household.start": hasRecord,
		"household.join": hasRecord,
		"household.find": hasRecord,
		"household.requests": true,
		"people.merge": true,
		"team.manage": true,
		"servicetype.manage": true,
		"blockout.edit": true,
		"assignment.claim": hasRecord,
		"forms.manage": true,
		"forms.submissions": true,
		"workflow.manage": true,
		"workflow.work": true,
		"email.send": true,
		"email.greetings": true,
		"attendance.view": true,
		"attendance.count": true,
		"attendance.manage": true,
		"checkin.run": true,
		"checkin.precheck": isHouseholdAdult,
		"medical.read": true,
		"medical.edit": true,
		"team.lead": true,
		"serve.self": hasRecord,
		"prayer.submit": true,
		"prayer.manage": true,
		"home.manage": true,
		"pages.manage": true,
		"views.read": true,
		"present.view": true,
		"present.edit": true,
		"media.watch": true,
		"kids.read": true,
		"kids.manage": true,
		"messages.send": true,
		"prayer.read": true,
		"facility.review": true,
		"notifications.setup": true,
		"serviceplan.read": true,
		"serviceplan.create": true,
		"serviceplan.update": true,
		"serviceplan.edit_order": true,
		"serviceplan.delete": true,
		"serviceplan.assign": true,
		"assignment.respond": true,
		"user.role_change": true,
		"user.invite": true,
		"audit.read": true,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": true,
	},
	// Read all people; edit people; manage calendar (and later registrations).
	// Full Services (docs/07 § 95). No role changes, no audit log.
	staff: {
		"people.read": true,
		"people.read_minors": true,
		"people.create": true,
		"people.update": true,
		"people.delete": false,
		"people.import": true,
		"people.export": false,
		"people.stats": true,
		"tags.read": true,
		"tags.apply": true,
		"tags.manage": true,
		"lists.read": true,
		"lists.manage": true,
		"lists.manage_any": true,
		"fields.manage": true,
		"household.read": true,
		"household.manage": true,
		"household.family_edit": true,
		"notes.staff": true,
		"notes.leaders": true,
		"notes.delete_any": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": true,
		"event.update": true,
		"event.delete": true,
		"calendar.view": true,
		"calendar.manage": true,
		"calendar.require_approval": false,
		"calendar.publish": true,
		"event.approve": true,
		"registration.view": true,
		"registration.edit": true,
		"registration.manage": true,
		"registration.payments": true,
		"registration.signup": isOwnFamilySignup,
		"group.view": true,
		"group.edit": true,
		"group.manage": true,
		"group.lead": true,
		"group.roster": true,
		"group.join": isOwnFamilySignup,
		"group.chat_oversee": true,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": false,
		"assistant.connect": true,
		"people.create_self": hasNoRecord,
		"household.start": hasRecord,
		"household.join": hasRecord,
		"household.find": hasRecord,
		"household.requests": true,
		"people.merge": true,
		"team.manage": true,
		"servicetype.manage": true,
		"blockout.edit": true,
		"assignment.claim": hasRecord,
		"forms.manage": true,
		"forms.submissions": true,
		"workflow.manage": true,
		"workflow.work": true,
		"email.send": true,
		"email.greetings": true,
		"attendance.view": true,
		"attendance.count": true,
		"attendance.manage": true,
		"checkin.run": true,
		"checkin.precheck": isHouseholdAdult,
		"medical.read": true,
		"medical.edit": true,
		"team.lead": true,
		"serve.self": hasRecord,
		"prayer.submit": true,
		"prayer.manage": true,
		"home.manage": false,
		"pages.manage": true,
		"views.read": true,
		"present.view": true,
		"present.edit": true,
		"media.watch": true,
		"kids.read": true,
		"kids.manage": true,
		"messages.send": true,
		"prayer.read": true,
		"facility.review": true,
		"notifications.setup": false,
		"serviceplan.read": true,
		"serviceplan.create": true,
		"serviceplan.update": true,
		"serviceplan.edit_order": true,
		"serviceplan.delete": true,
		"serviceplan.assign": true,
		"assignment.respond": true,
		"user.role_change": false,
		"user.invite": false,
		"audit.read": false,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": true,
	},
	// Legacy role: leader with Services access. Fixed booleans, never minors.
	planner: {
		"people.read": true,
		"people.read_minors": false,
		"people.create": true,
		"people.update": true,
		"people.delete": false,
		"people.import": false,
		"people.export": false,
		"people.stats": true,
		"tags.read": true,
		"tags.apply": true,
		"tags.manage": false,
		"lists.read": true,
		"lists.manage": true,
		"lists.manage_any": false,
		"fields.manage": false,
		"household.read": true,
		"household.manage": true,
		"household.family_edit": true,
		"notes.staff": false,
		"notes.leaders": false,
		"notes.delete_any": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": true,
		"event.update": true,
		"event.delete": false,
		"calendar.view": true,
		"calendar.manage": false,
		"calendar.require_approval": false,
		"calendar.publish": false,
		"event.approve": false,
		"registration.view": false,
		"registration.edit": false,
		"registration.manage": false,
		"registration.payments": false,
		"registration.signup": isOwnFamilySignup,
		"group.view": false,
		"group.edit": false,
		"group.manage": false,
		"group.lead": isGroupLeader,
		"group.roster": isGroupMember,
		"group.join": isOwnFamilySignup,
		"group.chat_oversee": false,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": true,
		"assistant.connect": false,
		"people.create_self": hasNoRecord,
		"household.start": hasRecord,
		"household.join": hasRecord,
		"household.find": hasRecord,
		"household.requests": false,
		"people.merge": false,
		"team.manage": false,
		"servicetype.manage": false,
		"blockout.edit": isOwnAssignment,
		"assignment.claim": hasRecord,
		"forms.manage": false,
		"forms.submissions": false,
		"workflow.manage": false,
		"workflow.work": false,
		"email.send": false,
		"email.greetings": false,
		"attendance.view": false,
		"attendance.count": isHeadcounter,
		"attendance.manage": false,
		"checkin.run": false,
		"checkin.precheck": isHouseholdAdult,
		"medical.read": isHouseholdAdult,
		"medical.edit": isHouseholdAdult,
		"team.lead": true,
		"serve.self": hasRecord,
		"prayer.submit": true,
		"prayer.manage": false,
		"home.manage": false,
		"pages.manage": false,
		"views.read": false,
		"present.view": grant("present", "view"),
		"present.edit": grant("present", "edit"),
		"media.watch": true,
		"kids.read": true,
		"kids.manage": false,
		"messages.send": false,
		"prayer.read": false,
		"facility.review": false,
		"notifications.setup": false,
		"serviceplan.read": true,
		"serviceplan.create": true,
		"serviceplan.update": true,
		"serviceplan.edit_order": true,
		"serviceplan.delete": false,
		"serviceplan.assign": true,
		"assignment.respond": true,
		"user.role_change": false,
		"user.invite": false,
		"audit.read": false,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": true,
	},
	// Only the modules they're granted. Services editors can see people so
	// they can schedule them. Never minors outside their own household.
	leader: {
		"people.read": anyOf(
			isSelfOrHousehold,
			grant("people", "view"),
			grant("services", "edit"),
		),
		"people.read_minors": false,
		"people.create": grant("people", "edit"),
		"people.update": anyOf(isOwnPerson, grant("people", "edit")),
		"people.delete": false,
		"people.import": false,
		"people.export": false,
		"people.stats": grant("people", "view"),
		"tags.read": grant("people", "view"),
		"tags.apply": grant("people", "edit"),
		"tags.manage": false,
		"lists.read": grant("people", "view"),
		"lists.manage": grant("people", "edit"),
		"lists.manage_any": false,
		"fields.manage": false,
		"household.read": anyOf(isSelfOrHousehold, grant("people", "view")),
		"household.manage": grant("people", "edit"),
		"household.family_edit": isHouseholdAdult,
		"notes.staff": false,
		"notes.leaders": grant("people", "manage"),
		"notes.delete_any": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": grant("calendar", "edit"),
		"event.update": grant("calendar", "edit"),
		"event.delete": grant("calendar", "manage"),
		"calendar.view": grant("calendar", "view"),
		"calendar.manage": grant("calendar", "manage"),
		"calendar.require_approval": false,
		"calendar.publish": false,
		"event.approve": grant("calendar", "manage"),
		"registration.view": grant("registrations", "view"),
		"registration.edit": grant("registrations", "edit"),
		"registration.manage": grant("registrations", "manage"),
		"registration.payments": grant("registrations", "edit"),
		"registration.signup": isOwnFamilySignup,
		"group.view": grant("groups", "view"),
		"group.edit": grant("groups", "edit"),
		"group.manage": grant("groups", "manage"),
		"group.lead": anyOf(grant("groups", "edit"), isGroupLeader),
		"group.roster": anyOf(grant("groups", "view"), isGroupMember),
		"group.join": isOwnFamilySignup,
		"group.chat_oversee": false,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": true,
		"assistant.connect": false,
		"people.create_self": hasNoRecord,
		"household.start": hasRecord,
		"household.join": hasRecord,
		"household.find": hasRecord,
		"household.requests": false,
		"people.merge": false,
		"team.manage": grant("services", "manage"),
		"servicetype.manage": grant("services", "manage"),
		"blockout.edit": isOwnAssignment,
		"assignment.claim": hasRecord,
		"forms.manage": false,
		"forms.submissions": false,
		"workflow.manage": false,
		"workflow.work": grant("people", "edit"),
		"email.send": false,
		"email.greetings": false,
		"attendance.view": grant("checkins", "view"),
		"attendance.count": anyOf(grant("checkins", "edit"), isHeadcounter),
		"attendance.manage": grant("checkins", "manage"),
		"checkin.run": grant("checkins", "edit"),
		"checkin.precheck": isHouseholdAdult,
		"medical.read": isHouseholdAdult,
		"medical.edit": isHouseholdAdult,
		"team.lead": anyOf(grant("services", "edit"), isTeamLeader),
		"serve.self": hasRecord,
		"prayer.submit": true,
		"prayer.manage": grant("prayer", "manage"),
		"home.manage": false,
		"pages.manage": false,
		"views.read": false,
		"present.view": grant("present", "view"),
		"present.edit": grant("present", "edit"),
		"media.watch": true,
		"kids.read": true,
		"kids.manage": grant("kids", "edit"),
		"messages.send": false,
		"prayer.read": grant("prayer", "view"),
		"facility.review": grant("calendar", "manage"),
		"notifications.setup": false,
		"serviceplan.read": anyOf(
			isAssignedToPlan,
			grant("services", "view"),
			leadsATeam,
		),
		"serviceplan.create": grant("services", "edit"),
		"serviceplan.update": grant("services", "edit"),
		"serviceplan.edit_order": anyOf(
			grant("services", "edit"),
			leadsPlanEditingTeam,
		),
		"serviceplan.delete": grant("services", "manage"),
		"serviceplan.assign": grant("services", "edit"),
		"assignment.respond": anyOf(isOwnAssignment, grant("services", "edit")),
		"user.role_change": false,
		"user.invite": false,
		"audit.read": false,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": true,
	},
	// Own schedule + profile; read-only access to modules they serve in.
	volunteer: {
		"people.read": anyOf(isSelfOrHousehold, grant("people", "view")),
		"people.read_minors": false,
		"people.create": false,
		"people.update": isOwnPerson,
		"people.delete": false,
		"people.import": false,
		"people.export": false,
		"people.stats": false,
		"tags.read": grant("people", "view"),
		"tags.apply": false,
		"tags.manage": false,
		"lists.read": grant("people", "view"),
		"lists.manage": false,
		"lists.manage_any": false,
		"fields.manage": false,
		"household.read": isSelfOrHousehold,
		"household.manage": false,
		"household.family_edit": isHouseholdAdult,
		"notes.staff": false,
		"notes.leaders": false,
		"notes.delete_any": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": false,
		"event.update": false,
		"event.delete": false,
		"calendar.view": grant("calendar", "view"),
		"calendar.manage": false,
		"calendar.require_approval": false,
		"calendar.publish": false,
		"event.approve": false,
		"registration.view": grant("registrations", "view"),
		"registration.edit": false,
		"registration.manage": false,
		"registration.payments": false,
		"registration.signup": isOwnFamilySignup,
		"group.view": grant("groups", "view"),
		"group.edit": false,
		"group.manage": false,
		"group.lead": isGroupLeader,
		"group.roster": anyOf(grant("groups", "view"), isGroupMember),
		"group.join": isOwnFamilySignup,
		"group.chat_oversee": false,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": true,
		"assistant.connect": false,
		"people.create_self": hasNoRecord,
		"household.start": hasRecord,
		"household.join": hasRecord,
		"household.find": hasRecord,
		"household.requests": false,
		"people.merge": false,
		"team.manage": false,
		"servicetype.manage": false,
		"blockout.edit": isOwnAssignment,
		"assignment.claim": hasRecord,
		"forms.manage": false,
		"forms.submissions": false,
		"workflow.manage": false,
		"workflow.work": false,
		"email.send": false,
		"email.greetings": false,
		"attendance.view": grant("checkins", "view"),
		"attendance.count": isHeadcounter,
		"attendance.manage": false,
		"checkin.run": grant("checkins", "edit"),
		"checkin.precheck": isHouseholdAdult,
		"medical.read": isHouseholdAdult,
		"medical.edit": isHouseholdAdult,
		"team.lead": isTeamLeader,
		"serve.self": hasRecord,
		"prayer.submit": true,
		"prayer.manage": grant("prayer", "manage"),
		"home.manage": false,
		"pages.manage": false,
		"views.read": false,
		"present.view": grant("present", "view"),
		"present.edit": grant("present", "edit"),
		"media.watch": true,
		"kids.read": true,
		"kids.manage": grant("kids", "edit"),
		"messages.send": false,
		"prayer.read": grant("prayer", "view"),
		"facility.review": false,
		"notifications.setup": false,
		"serviceplan.read": anyOf(
			isAssignedToPlan,
			grant("services", "view"),
			leadsATeam,
		),
		"serviceplan.create": false,
		"serviceplan.update": false,
		"serviceplan.edit_order": leadsPlanEditingTeam,
		"serviceplan.delete": false,
		"serviceplan.assign": false,
		"assignment.respond": isOwnAssignment,
		"user.role_change": false,
		"user.invite": false,
		"audit.read": false,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": false,
	},
	// Own information and own household only — no directory.
	member: {
		"people.read": isSelfOrHousehold,
		"people.read_minors": false,
		"people.create": false,
		"people.update": isOwnPerson,
		"people.delete": false,
		"people.import": false,
		"people.export": false,
		"people.stats": false,
		"tags.read": false,
		"tags.apply": false,
		"tags.manage": false,
		"lists.read": false,
		"lists.manage": false,
		"lists.manage_any": false,
		"fields.manage": false,
		"household.read": isSelfOrHousehold,
		"household.manage": false,
		"household.family_edit": isHouseholdAdult,
		"notes.staff": false,
		"notes.leaders": false,
		"notes.delete_any": false,
		"campus.read": true,
		"campus.manage": false,
		"event.read": true,
		"event.create": false,
		"event.update": false,
		"event.delete": false,
		"calendar.view": false,
		"calendar.manage": false,
		"calendar.require_approval": false,
		"calendar.publish": false,
		"event.approve": false,
		"registration.view": false,
		"registration.edit": false,
		"registration.manage": false,
		"registration.payments": false,
		"registration.signup": isOwnFamilySignup,
		"group.view": false,
		"group.edit": false,
		"group.manage": false,
		"group.lead": isGroupLeader,
		"group.roster": isGroupMember,
		"group.join": isOwnFamilySignup,
		"group.chat_oversee": false,
		"notifications.subscribe": true,
		"account.welcome": true,
		"account.delete": true,
		"assistant.connect": false,
		"people.create_self": hasNoRecord,
		"household.start": hasRecord,
		"household.join": hasRecord,
		"household.find": hasRecord,
		"household.requests": false,
		"people.merge": false,
		"team.manage": false,
		"servicetype.manage": false,
		"blockout.edit": isOwnAssignment,
		"assignment.claim": hasRecord,
		"forms.manage": false,
		"forms.submissions": false,
		"workflow.manage": false,
		"workflow.work": false,
		"email.send": false,
		"email.greetings": false,
		"attendance.view": false,
		"attendance.count": isHeadcounter,
		"attendance.manage": false,
		"checkin.run": false,
		"checkin.precheck": isHouseholdAdult,
		"medical.read": isHouseholdAdult,
		"medical.edit": isHouseholdAdult,
		"team.lead": isTeamLeader,
		"serve.self": hasRecord,
		"prayer.submit": true,
		"prayer.manage": false,
		"home.manage": false,
		"pages.manage": false,
		"views.read": false,
		"present.view": false,
		"present.edit": false,
		"media.watch": true,
		"kids.read": true,
		"kids.manage": false,
		"messages.send": false,
		"prayer.read": false,
		"facility.review": false,
		"notifications.setup": false,
		"serviceplan.read": anyOf(isAssignedToPlan, leadsATeam),
		"serviceplan.create": false,
		"serviceplan.update": false,
		"serviceplan.edit_order": leadsPlanEditingTeam,
		"serviceplan.delete": false,
		"serviceplan.assign": false,
		"assignment.respond": isOwnAssignment,
		"user.role_change": false,
		"user.invite": false,
		"audit.read": false,
		"account.password_change": true,
		"account.two_step": true,
		"dashboard.leader_cards": false,
	},
};

// ─── Public API ─────────────────────────────────────────────────────────────

/**
 * Pure predicate. Use from UI code to hide/show controls.
 *
 * For resource-scoped permissions (e.g., `people.update` by a member), pass
 * the resource as the third argument. Calling without a resource for a
 * scoped permission returns `false` — scoped permissions require a resource.
 */
/** Every Services permission a hand-set level changes (docs/07 § 96). */
export const SERVICES_PERMISSIONS: ReadonlySet<Permission> = new Set([
	"serviceplan.read",
	"serviceplan.create",
	"serviceplan.update",
	"serviceplan.edit_order",
	"serviceplan.delete",
	"serviceplan.assign",
	"assignment.respond",
	"assignment.claim",
	"blockout.edit",
	"serve.self",
	"team.manage",
	"team.lead",
	"servicetype.manage",
]);

/** What a hand-set "team member" keeps: their own schedule, days off,
 * open shifts, and asking to join (the member role's rules). */
const TEAM_MEMBER_KEEPS: ReadonlySet<Permission> = new Set([
	"serviceplan.read",
	"assignment.respond",
	"assignment.claim",
	"blockout.edit",
	"serve.self",
]);

function evaluate(
	role: AppRole,
	user: AppUser,
	permission: Permission,
	resource?: unknown,
): boolean {
	const entry = matrix[role][permission];
	if (typeof entry === "boolean") return entry;
	return entry(user, resource);
}

/**
 * Never allowed when Claude acts for someone through the leader-app
 * connector (docs/07 § 105), whatever their role: children's records and
 * medical notes stay out of it, and so do account, export and admin powers.
 */
export const ASSISTANT_BLOCKED: ReadonlySet<Permission> = new Set([
	"people.read_minors",
	"medical.read",
	"medical.edit",
	"people.import",
	"people.export",
	"people.delete",
	"people.merge",
	"notes.delete_any",
	"group.chat_oversee",
	"checkin.run",
	"checkin.precheck",
	"calendar.require_approval",
	"calendar.publish",
	"home.manage",
	"notifications.setup",
	"user.role_change",
	"user.invite",
	"audit.read",
	"account.password_change",
	"account.two_step",
	"account.delete",
	"assistant.connect",
]);

export function can(
	user: AppUser,
	permission: Permission,
	resource?: unknown,
): boolean {
	if (user.via === "assistant" && ASSISTANT_BLOCKED.has(permission)) {
		return false;
	}
	const level = user.servicesAccess ?? "auto";
	if (
		level !== "auto" &&
		user.role !== "admin" &&
		SERVICES_PERMISSIONS.has(permission)
	) {
		// Hand-set Services access (docs/07 § 96) replaces the role's rules.
		if (level === "full") return evaluate("staff", user, permission, resource);
		const noLeads = { ...user, ledTeamIds: [], ledPlanEditor: false };
		if (level === "member" && TEAM_MEMBER_KEEPS.has(permission)) {
			return evaluate("member", noLeads, permission, resource);
		}
		if (level === "none" && permission === "serve.self") {
			return evaluate("member", noLeads, permission, resource);
		}
		return false;
	}
	return evaluate(user.role, user, permission, resource);
}

/**
 * Throwing wrapper. Call at the top of every server action and every
 * user-scoped query. Throws `ForbiddenError` on denial.
 */
export function requirePermission(
	user: AppUser,
	permission: Permission,
	resource?: unknown,
): void {
	if (!can(user, permission, resource)) {
		throw new ForbiddenError(permission);
	}
}

// Re-export for convenience; callers often catch this next to `requirePermission`.
export { ForbiddenError } from "./errors";
