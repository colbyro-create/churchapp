// Group sessions against a real database (docs/07 § 141): leaders tick
// sessions, members keep their spot (yourself + your children only), the
// daily job asks, reminds and moves people who didn't answer to Past
// members, joining again clears that, and children are never named to
// leaders.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _addGroupMember, _createGroup, _joinGroup } from "../actions";
import {
	_connectSessionCalendar,
	_disconnectSessionCalendar,
} from "../session-calendar";
import {
	_addSessionMeetings,
	_addSuggestedSessions,
	_invitePastMembersBack,
	_keepMySpot,
	_saveSession,
	_setGroupSessions,
	_setSessionGroups,
	getGroupSessionPanel,
	getMySessionPrompts,
	getSessionGroupPicker,
	runGroupSessions,
} from "../sessions";

const base = {
	clerkId: null,
	firstName: "T",
	lastName: "U",
	email: "t@d",
	campusId: "seed-campus-main",
};
const admin: AppUser = {
	...base,
	id: "seed-user-admin",
	role: "admin",
	personId: "seed-person-admin",
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const mike: AppUser = { ...member, id: "u-mike", personId: "seed-person-mike" };
const pat: AppUser = { ...member, id: "u-pat", personId: "seed-person-pat" };
const jordan: AppUser = {
	...member,
	id: "u-jordan",
	personId: "seed-person-jordan",
};

const winterDay = new Date("2027-02-01T18:00:00Z");
const askDay = new Date("2027-03-10T18:00:00Z"); // Spring sign-ups open
const startDay = new Date("2027-03-28T18:00:00Z");
let groupId: string;
let winterId: string;
let springId: string;

/** Pat leads; "member", Mike and Ellie (Mike's child) belong. */
beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2014-03-01T00:00:00Z") },
	});
	for (const [id, email] of [
		["u-mike", "mike@test.local"],
		["u-pat", "pat@test.local"],
		["u-jordan", "jordan@test.local"],
	]) {
		await db.user.create({
			data: { id, email, firstName: "T", lastName: "U", role: "member" },
		});
	}
	await _addSuggestedSessions(admin);
	const rows = await db.groupSession.findMany({ orderBy: { startsOn: "asc" } });
	winterId = rows[0].id;
	springId = rows[1].id;
	({ id: groupId } = await _createGroup(admin, {
		name: "Tuesday Small Group",
		joinMode: "open",
	}));
	const joined = new Date("2027-01-10T18:00:00Z");
	await _addGroupMember(
		admin,
		{ groupId, personId: "seed-person-pat", role: "leader" },
		joined,
	);
	for (const personId of [
		"seed-person-member",
		"seed-person-mike",
		"seed-person-ellie",
	]) {
		await _addGroupMember(admin, { groupId, personId }, joined);
	}
	await db.groupMember.updateMany({
		where: { groupId },
		data: { joinedAt: joined },
	});
});
afterAll(disconnectTestDb);

describe("sessions", () => {
	it("adds the 2027 calendar once and refuses overlaps", async () => {
		expect(await db.groupSession.count()).toBe(4);
		expect((await _addSuggestedSessions(admin)).added).toBe(0);
		await expect(
			_saveSession(admin, {
				name: "Clash",
				startsOn: "2027-03-01",
				endsOn: "2027-04-01",
			}),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_saveSession(member, {
				name: "X",
				startsOn: "2028-01-01",
				endsOn: "2028-02-01",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("staff pick a group's sessions; its leader and members can't", async () => {
		await _setGroupSessions(admin, {
			groupId,
			sessionIds: [winterId, springId],
		});
		expect(await db.groupSessionGroup.count({ where: { groupId } })).toBe(2);
		for (const who of [pat, mike]) {
			await expect(
				_setGroupSessions(who, { groupId, sessionIds: [] }),
			).rejects.toBeInstanceOf(ForbiddenError);
		}
	});
});

describe("keep my spot", () => {
	beforeEach(async () => {
		await _setGroupSessions(admin, {
			groupId,
			sessionIds: [winterId, springId],
		});
	});

	it("asks only while sign-ups are open", async () => {
		expect(await getMySessionPrompts(mike, winterDay)).toEqual([]);
		const [p] = await getMySessionPrompts(mike, askDay);
		expect(p.session.id).toBe(springId);
		expect(p.people.map((x) => x.id).sort()).toEqual([
			"seed-person-ellie",
			"seed-person-mike",
		]);
	});

	it("keeps spots for yourself and your children only", async () => {
		await _keepMySpot(
			mike,
			{ groupId, sessionId: springId, personIds: ["seed-person-ellie"] },
			askDay,
		);
		await expect(
			_keepMySpot(
				jordan,
				{ groupId, sessionId: springId, personIds: ["seed-person-ellie"] },
				askDay,
			),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_keepMySpot(
				jordan,
				{ groupId, sessionId: springId, personIds: ["seed-person-jordan"] },
				askDay,
			),
		).rejects.toBeInstanceOf(ValidationError); // not in the group
		await expect(
			_keepMySpot(
				mike,
				{ groupId, sessionId: springId, personIds: ["seed-person-mike"] },
				startDay,
			),
		).rejects.toBeInstanceOf(ValidationError); // session started
		const [p] = await getMySessionPrompts(mike, askDay);
		expect(p.people.find((x) => x.id === "seed-person-ellie")?.kept).toBe(true);
	});

	it("shows leaders who's waiting but never names children", async () => {
		await _keepMySpot(
			member,
			{ groupId, sessionId: springId, personIds: ["seed-person-member"] },
			askDay,
		);
		const panel = await getGroupSessionPanel(pat, groupId, askDay);
		expect(panel.signup?.kept).toBe(1);
		expect(panel.signup?.waiting).toBe(2);
		expect(panel.signup?.waitingChildren).toBe(1);
		expect(panel.signup?.waitingNames.join(" ")).not.toMatch(/Ellie/);
		await expect(
			getGroupSessionPanel(mike, groupId, askDay),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("daily job", () => {
	beforeEach(async () => {
		await _setGroupSessions(admin, {
			groupId,
			sessionIds: [winterId, springId],
		});
	});

	it("asks once, then moves people who didn't keep their spot when it starts", async () => {
		const first = await runGroupSessions("https://x", askDay, null);
		expect(first.invited).toBe(1);
		expect((await runGroupSessions("https://x", askDay, null)).invited).toBe(0);
		await _keepMySpot(
			mike,
			{ groupId, sessionId: springId, personIds: ["seed-person-mike"] },
			askDay,
		);
		// Jordan joins after the ask: joined for Spring, stays.
		await _joinGroup(
			jordan,
			{ groupId, personIds: ["seed-person-jordan"] },
			new Date("2027-03-12T18:00:00Z"),
		);
		// (Joining stamps the real clock; put it on the test's calendar.)
		await db.groupMember.updateMany({
			where: { groupId, personId: "seed-person-jordan" },
			data: { joinedAt: new Date("2027-03-12T18:00:00Z") },
		});

		const done = await runGroupSessions("https://x", startDay, null);
		expect(done.moved).toBe(2); // "member" and Ellie
		const left = await db.groupMember.findMany({
			where: { groupId },
			select: { personId: true },
		});
		expect(left.map((m) => m.personId).sort()).toEqual([
			"seed-person-jordan",
			"seed-person-mike",
			"seed-person-pat",
		]);
		const past = await db.groupPastMember.findMany({ where: { groupId } });
		expect(past.map((p) => p.personId).sort()).toEqual([
			"seed-person-ellie",
			"seed-person-member",
		]);
		expect(past[0].lastSessionId).toBe(winterId);
		// Runs once.
		expect((await runGroupSessions("https://x", startDay, null)).moved).toBe(0);

		// Joining again clears Past members; joining stays open mid-session.
		await _joinGroup(
			member,
			{ groupId, personIds: ["seed-person-member"] },
			new Date("2027-04-20T18:00:00Z"),
		);
		expect(
			await db.groupPastMember.count({
				where: { groupId, personId: "seed-person-member" },
			}),
		).toBe(0);
	});

	it("invites past members back once per session (leaders only)", async () => {
		await db.groupPastMember.create({
			data: { groupId, personId: "seed-person-jordan" },
		});
		await expect(
			_invitePastMembersBack(mike, { groupId }, "https://x", null, askDay),
		).rejects.toBeInstanceOf(ForbiddenError);
		expect(
			(
				await _invitePastMembersBack(
					pat,
					{ groupId },
					"https://x",
					null,
					askDay,
				)
			).people,
		).toBe(1);
		await expect(
			_invitePastMembersBack(pat, { groupId }, "https://x", null, askDay),
		).rejects.toBeInstanceOf(ValidationError);
	});
});

describe("session meetings", () => {
	it("adds the group's weekly meetings for the session", async () => {
		await _setGroupSessions(admin, { groupId, sessionIds: [springId] });
		await expect(
			_addSessionMeetings(pat, { groupId, sessionId: springId }, askDay),
		).rejects.toBeInstanceOf(ValidationError); // no schedule yet
		await db.group.update({
			where: { id: groupId },
			data: {
				meetsEvery: "weekly",
				meetsDay: 2,
				meetsStart: "19:00",
				meetsEnd: "20:30",
			},
		});
		const { added } = await _addSessionMeetings(
			pat,
			{ groupId, sessionId: springId },
			askDay,
		);
		expect(added).toBe(8); // Tuesdays Mar 30 – May 18
		expect(
			(await _addSessionMeetings(pat, { groupId, sessionId: springId }, askDay))
				.added,
		).toBe(0);
		expect(
			await db.groupEvent.count({ where: { groupId, sessionId: springId } }),
		).toBe(8);
	});

	it("staff tick many groups for one session at once; members can't", async () => {
		const { id: other } = await _createGroup(admin, {
			name: "Youth Group",
			joinMode: "open",
		});
		const prayer = await db.group.findFirst({ where: { everyone: true } });
		const r = await _setSessionGroups(admin, {
			sessionId: springId,
			groupIds: [groupId, other, ...(prayer ? [prayer.id] : [])],
		});
		expect(r.added).toBeGreaterThanOrEqual(1);
		const spring = await db.groupSessionGroup.findMany({
			where: { sessionId: springId },
		});
		expect(spring.map((x) => x.groupId).sort()).toEqual(
			[groupId, other].sort(),
		);
		const picker = await getSessionGroupPicker(admin, springId);
		expect(picker.groups.find((g) => g.id === other)?.meets).toBe(true);
		expect(picker.groups.some((g) => g.id === prayer?.id)).toBe(false);
		// Unticking takes it off this session only.
		await _setSessionGroups(admin, { sessionId: springId, groupIds: [other] });
		expect(
			await db.groupSessionGroup.count({
				where: { sessionId: springId, groupId },
			}),
		).toBe(0);
		await expect(
			_setSessionGroups(member, { sessionId: springId, groupIds: [groupId] }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("puts a session on its own calendar: begin/end days + meetings, kept in step", async () => {
		await _setGroupSessions(admin, { groupId, sessionIds: [springId] });
		await db.group.update({
			where: { id: groupId },
			data: { meetsEvery: "weekly", meetsDay: 2, meetsStart: "19:00" },
		});
		await _addSessionMeetings(pat, { groupId, sessionId: springId }, askDay);
		await expect(
			_connectSessionCalendar(member, {
				sessionId: springId,
				calendarId: "new",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		const r = await _connectSessionCalendar(admin, {
			sessionId: springId,
			calendarId: "new",
			showMeetings: true,
		});
		expect(r).toEqual({ calendarName: "Group Sessions", meetings: 8 });
		const cal = await db.calendar.findFirstOrThrow({
			where: { name: "Group Sessions" },
		});
		const onCal = () =>
			db.event.findMany({
				where: { calendarId: cal.id, deletedAt: null },
				select: { name: true, allDay: true },
			});
		const events = await onCal();
		expect(
			events
				.filter((e) => e.allDay)
				.map((e) => e.name)
				.sort(),
		).toEqual(["Spring Groups begin", "Spring Groups end"]);
		expect(events.filter((e) => !e.allDay)).toHaveLength(8);
		// Every meeting is tied to its calendar event.
		expect(
			await db.groupEvent.count({
				where: { sessionId: springId, calendarEventId: null },
			}),
		).toBe(0);
		// Renaming moves the begin/end events with it.
		await _saveSession(admin, {
			id: springId,
			name: "Spring Small Groups",
			startsOn: "2027-03-28",
			endsOn: "2027-05-23",
		});
		expect(
			(await onCal())
				.filter((e) => e.allDay)
				.map((e) => e.name)
				.sort(),
		).toEqual(["Spring Small Groups begin", "Spring Small Groups end"]);
		// Off the calendar: events go, meetings stay in Groups.
		expect(
			(await _disconnectSessionCalendar(admin, { sessionId: springId }))
				.removed,
		).toBe(8);
		expect(await onCal()).toHaveLength(0);
		expect(
			await db.groupEvent.count({
				where: { sessionId: springId, deletedAt: null },
			}),
		).toBe(8);
	});
});
