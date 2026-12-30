// Groups against a real database (docs/07 § 37): who may do what, how
// joining works for each join mode, and that children stay private.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_addGroupMember,
	_createGroup,
	_decideRequest,
	_deleteGroup,
	_joinGroup,
	_leaveGroup,
	_removeGroupMember,
	_saveGroupTag,
	_setGroupRole,
	_setGroupTags,
	_updateGroupAsLeader,
	_updateGroupSection,
} from "../actions";
import {
	getGroupForLeaders,
	getGroupForMember,
	listFinderGroups,
	listMyGroups,
} from "../queries";

const today = new Date("2026-12-10T12:00:00Z");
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
/** Mike: head of the Thompson household (Sarah + Ellie, a child). */
const mike: AppUser = { ...member, id: "u-mike", personId: "seed-person-mike" };
const pat: AppUser = { ...member, id: "u-pat", personId: "seed-person-pat" };
const leaderGrant = (level: "view" | "edit" | "manage"): AppUser => ({
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { groups: level },
});

async function makeGroup(over: Record<string, unknown> = {}) {
	const { id } = await _createGroup(admin, {
		name: "Tuesday Small Group",
		joinMode: "request",
		...over,
	});
	return id;
}
const memberRow = (groupId: string, personId: string) =>
	db.groupMember.findUnique({
		where: { groupId_personId: { groupId, personId } },
	});

beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2015-03-01T00:00:00Z") },
	});
	for (const [id, email] of [
		["u-mike", "mike@test.local"],
		["u-pat", "pat@test.local"],
	]) {
		await db.user.create({
			data: { id, email, firstName: "T", lastName: "U", role: "member" },
		});
	}
});
afterAll(disconnectTestDb);

describe("making and changing groups", () => {
	it("admin creates a group (audited); members and Groups: edit can't", async () => {
		const id = await makeGroup();
		expect(
			await db.auditLog.count({
				where: { action: "group.created", entityId: id },
			}),
		).toBe(1);
		await expect(
			_createGroup(member, { name: "X", joinMode: "open" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_createGroup(leaderGrant("edit"), {
				name: "X",
				joinMode: "open",
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _createGroup(leaderGrant("manage"), {
			name: "Y",
			joinMode: "open",
		});
	});

	it("settings are staff-only; a group's leader can't change them", async () => {
		const id = await makeGroup();
		await _addGroupMember(
			admin,
			{ groupId: id, personId: "seed-person-pat", role: "leader" },
			today,
		);
		// Group leaders no longer change settings (docs/07 § 145): staff do.
		await expect(
			_updateGroupAsLeader(pat, { id, joinMode: "open" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _updateGroupAsLeader(admin, {
			id,
			schedule: "Tuesdays at 7 PM",
			joinMode: "open",
		});
		const g = await db.group.findUniqueOrThrow({ where: { id } });
		expect(g.schedule).toBe("Tuesdays at 7 PM");
		expect(g.joinMode).toBe("open");
		await expect(
			_updateGroupSection(pat, "basics", { id, name: "Renamed" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_updateGroupAsLeader(member, { id, joinMode: "closed" }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("deleted groups disappear everywhere", async () => {
		const id = await makeGroup();
		await _deleteGroup(admin, { groupId: id });
		expect(await listFinderGroups(member)).toEqual([]);
		expect(await getGroupForMember(member, id, today)).toBeNull();
		await expect(
			_joinGroup(
				member,
				{ groupId: id, personIds: ["seed-person-member"] },
				today,
			),
		).rejects.toBeInstanceOf(NotFoundError);
	});
});

describe("joining", () => {
	it("open groups take you right away", async () => {
		const id = await makeGroup({ joinMode: "open" });
		const r = await _joinGroup(
			member,
			{ groupId: id, personIds: ["seed-person-member"] },
			today,
		);
		expect(r).toEqual({ status: "active", added: 1 });
		expect((await memberRow(id, "seed-person-member"))?.status).toBe("active");
		expect((await listMyGroups(member))[0]?.myStatus).toBe("member");
	});

	it("ask-to-join groups wait for a leader, who approves or turns down", async () => {
		const id = await makeGroup();
		await _addGroupMember(
			admin,
			{ groupId: id, personId: "seed-person-pat", role: "leader" },
			today,
		);
		await _joinGroup(
			member,
			{ groupId: id, personIds: ["seed-person-member"] },
			today,
		);
		const row = await memberRow(id, "seed-person-member");
		expect(row?.status).toBe("pending");
		// Someone else can't approve; the group's leader can.
		await expect(
			_decideRequest(member, { memberId: row?.id, approve: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _decideRequest(pat, { memberId: row?.id, approve: true });
		expect((await memberRow(id, "seed-person-member"))?.status).toBe("active");
		// A second request, turned down, is gone.
		await _joinGroup(
			mike,
			{ groupId: id, personIds: ["seed-person-mike"] },
			today,
		);
		const mr = await memberRow(id, "seed-person-mike");
		await _decideRequest(pat, { memberId: mr?.id, approve: false });
		expect(await memberRow(id, "seed-person-mike")).toBeNull();
	});

	it("closed and hidden groups can't be joined", async () => {
		const closed = await makeGroup({ joinMode: "closed" });
		await expect(
			_joinGroup(
				member,
				{ groupId: closed, personIds: ["seed-person-member"] },
				today,
			),
		).rejects.toBeInstanceOf(ConflictError);
		const hidden = await makeGroup({ joinMode: "open", visibility: "private" });
		await expect(
			_joinGroup(
				member,
				{ groupId: hidden, personIds: ["seed-person-member"] },
				today,
			),
		).rejects.toBeInstanceOf(NotFoundError);
		expect((await listFinderGroups(member)).map((g) => g.id)).toEqual([closed]);
	});

	it("parents join their own children; nobody joins strangers", async () => {
		const id = await makeGroup({ joinMode: "open" });
		await _joinGroup(
			mike,
			{ groupId: id, personIds: ["seed-person-ellie"] },
			today,
		);
		expect((await memberRow(id, "seed-person-ellie"))?.status).toBe("active");
		await expect(
			_joinGroup(
				member,
				{ groupId: id, personIds: ["seed-person-ellie"] },
				today,
			),
		).rejects.toBeInstanceOf(ForbiddenError);
		// Leaving works for your own family only.
		await expect(
			_leaveGroup(
				member,
				{ groupId: id, personId: "seed-person-ellie" },
				today,
			),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _leaveGroup(
			mike,
			{ groupId: id, personId: "seed-person-ellie" },
			today,
		);
		expect(await memberRow(id, "seed-person-ellie")).toBeNull();
	});
});

describe("who sees the roster", () => {
	it("members see each other with contact info; children only to staff and family", async () => {
		const id = await makeGroup({ joinMode: "open" });
		await _joinGroup(
			member,
			{ groupId: id, personIds: ["seed-person-member"] },
			today,
		);
		await _joinGroup(
			mike,
			{ groupId: id, personIds: ["seed-person-mike", "seed-person-ellie"] },
			today,
		);

		const asMember = await getGroupForMember(member, id, today);
		const names = asMember?.roster?.map((r) => r.personId) ?? [];
		expect(names).toContain("seed-person-mike");
		expect(names).not.toContain("seed-person-ellie");
		expect(asMember?.hiddenChildren).toBe(1);
		expect(
			asMember?.roster?.find((r) => r.personId === "seed-person-mike"),
		).toHaveProperty("email");

		const asParent = await getGroupForMember(mike, id, today);
		expect(asParent?.roster?.map((r) => r.personId)).toContain(
			"seed-person-ellie",
		);

		const asAdmin = await getGroupForLeaders(admin, id, today);
		expect(asAdmin?.members.map((m) => m.personId)).toContain(
			"seed-person-ellie",
		);
		expect(asAdmin?.hiddenChildren).toBe(0);
	});

	it("people outside the group see details, not the roster", async () => {
		const id = await makeGroup({ joinMode: "open" });
		await _joinGroup(
			mike,
			{ groupId: id, personIds: ["seed-person-mike"] },
			today,
		);
		const outsider = await getGroupForMember(member, id, today);
		expect(outsider?.name).toBe("Tuesday Small Group");
		expect(outsider?.roster).toBeNull();
		expect(await getGroupForLeaders(member, id, today)).toBeNull();
		expect(
			await getGroupForLeaders(leaderGrant("view"), id, today),
		).not.toBeNull();
	});

	it("hidden groups show only to people in them and to Groups viewers", async () => {
		const id = await makeGroup({ visibility: "private" });
		await _addGroupMember(
			admin,
			{ groupId: id, personId: "seed-person-mike" },
			today,
		);
		expect(await getGroupForMember(member, id, today)).toBeNull();
		expect(await getGroupForMember(mike, id, today)).not.toBeNull();
		expect((await listMyGroups(mike)).map((g) => g.id)).toEqual([id]);
	});
});

describe("running a group", () => {
	it("only Groups: edit adds people and changes roles; children need staff", async () => {
		const id = await makeGroup();
		await expect(
			_addGroupMember(
				pat,
				{ groupId: id, personId: "seed-person-member" },
				today,
			),
		).rejects.toBeInstanceOf(ForbiddenError);
		const editor = leaderGrant("edit");
		await _addGroupMember(
			editor,
			{ groupId: id, personId: "seed-person-member" },
			today,
		);
		await expect(
			_addGroupMember(
				editor,
				{ groupId: id, personId: "seed-person-ellie" },
				today,
			),
		).rejects.toBeInstanceOf(ForbiddenError);
		const row = await memberRow(id, "seed-person-member");
		await _setGroupRole(editor, { memberId: row?.id, role: "leader" });
		expect((await memberRow(id, "seed-person-member"))?.role).toBe("leader");
	});

	it("a group's leader removes members but not other leaders", async () => {
		const id = await makeGroup({ joinMode: "open" });
		await _addGroupMember(
			admin,
			{ groupId: id, personId: "seed-person-pat", role: "leader" },
			today,
		);
		await _addGroupMember(
			admin,
			{ groupId: id, personId: "seed-person-mike", role: "leader" },
			today,
		);
		await _joinGroup(
			member,
			{ groupId: id, personIds: ["seed-person-member"] },
			today,
		);
		const m = await memberRow(id, "seed-person-member");
		const mk = await memberRow(id, "seed-person-mike");
		await expect(
			_removeGroupMember(pat, { memberId: mk?.id }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _removeGroupMember(pat, { memberId: m?.id });
		expect(await memberRow(id, "seed-person-member")).toBeNull();
		expect(
			await db.auditLog.count({ where: { action: "group.member_removed" } }),
		).toBe(1);
	});
});

describe("settings (docs/07 § 38)", () => {
	it("each Settings card saves (group.edit) and is audited; leaders can't", async () => {
		const id = await makeGroup();
		await _updateGroupSection(leaderGrant("edit"), "meeting", {
			id,
			meetsEvery: "weekly",
			meetsDay: "0",
			meetsStart: "19:00",
			meetsEnd: "20:00",
			locationType: "physical",
			location: "Church",
			address: "1280 Hospital Dr, Angleton, TX",
			virtualUrl: "https://example.com/x",
		});
		const g = await db.group.findUniqueOrThrow({ where: { id } });
		expect(g.meetsDay).toBe(0);
		expect(g.virtualUrl).toBeNull(); // in person → no link kept
		const card = await getGroupForLeaders(admin, id, today);
		expect(card?.scheduleText).toBe("Meets weekly on Sundays from 7–8 PM");
		await expect(
			_updateGroupSection(leaderGrant("view"), "promote", {
				id,
				showLeaders: true,
				showSchedule: true,
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_updateGroupSection(admin, "meeting", {
				id,
				locationType: "virtual",
				virtualUrl: "http://insecure.example",
			}),
		).rejects.toThrow();
		expect(
			await db.auditLog.count({
				where: { action: "group.updated", entityId: id },
			}),
		).toBe(1);
	});

	it("auto-close date and size limit stop joining, with the custom message", async () => {
		const id = await makeGroup({ joinMode: "open" });
		await _updateGroupSection(admin, "availability", {
			id,
			joinMode: "open",
			closeAtCount: "1",
			closedMessage: "We're full — try Tuesdays!",
			visibility: "public",
			membersConfidential: false,
		});
		await _joinGroup(
			member,
			{ groupId: id, personIds: ["seed-person-member"] },
			today,
		);
		await expect(
			_joinGroup(mike, { groupId: id, personIds: ["seed-person-mike"] }, today),
		).rejects.toThrow("We're full — try Tuesdays!");

		const dated = await makeGroup({ joinMode: "open" });
		await _updateGroupSection(admin, "availability", {
			id: dated,
			joinMode: "open",
			autoCloseOn: "2026-12-10",
			visibility: "public",
			membersConfidential: false,
		});
		await expect(
			_joinGroup(
				mike,
				{ groupId: dated, personIds: ["seed-person-mike"] },
				today,
			),
		).rejects.toBeInstanceOf(ConflictError);
		const before = new Date("2026-12-09T18:00:00Z");
		await _joinGroup(
			mike,
			{ groupId: dated, personIds: ["seed-person-mike"] },
			before,
		);
	});

	it("link-only groups: not in the finder, but open with the link", async () => {
		const id = await makeGroup({ joinMode: "open", visibility: "link" });
		expect(await listFinderGroups(member)).toEqual([]);
		expect(await getGroupForMember(member, id, today)).not.toBeNull();
		await _joinGroup(
			member,
			{ groupId: id, personIds: ["seed-person-member"] },
			today,
		);
	});

	it("outsiders never see the address or link; private member lists stay private", async () => {
		const id = await makeGroup({ joinMode: "open" });
		await _updateGroupSection(admin, "meeting", {
			id,
			locationType: "physical",
			location: "A home in Angleton",
			address: "1 Secret Ln",
		});
		await _updateGroupSection(admin, "promote", {
			id,
			showLeaders: false,
			showSchedule: true,
		});
		await _addGroupMember(
			admin,
			{ groupId: id, personId: "seed-person-pat", role: "leader" },
			today,
		);
		const outside = await getGroupForMember(member, id, today);
		expect(outside?.address).toBeNull();
		expect(outside?.location).toBe("A home in Angleton");
		expect(outside?.leaders).toEqual([]);
		await _joinGroup(
			member,
			{ groupId: id, personIds: ["seed-person-member"] },
			today,
		);
		const inside = await getGroupForMember(member, id, today);
		expect(inside?.address).toBe("1 Secret Ln");
		expect(inside?.roster?.length).toBe(2);

		await _updateGroupSection(admin, "availability", {
			id,
			joinMode: "open",
			visibility: "public",
			membersConfidential: "on",
		});
		const hidden = await getGroupForMember(member, id, today);
		expect(hidden?.roster).toBeNull();
		expect(hidden?.rosterConfidential).toBe(true);
		const asLeader = await getGroupForMember(pat, id, today);
		expect(asLeader?.roster?.length).toBe(2);
	});

	it("tags: staff make them, editors apply them, the finder filters by them", async () => {
		const id = await makeGroup();
		const other = await makeGroup({ name: "Other" });
		await expect(
			_saveGroupTag(leaderGrant("edit"), { name: "Young Adult" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const { id: tagId } = await _saveGroupTag(admin, {
			category: "Stage of Life",
			name: "Young Adult",
		});
		await expect(
			_saveGroupTag(admin, { category: "stage of life", name: "young adult" }),
		).rejects.toBeInstanceOf(ConflictError);
		await _setGroupTags(leaderGrant("edit"), { groupId: id, tagIds: [tagId] });
		const found = await listFinderGroups(member, { tagId });
		expect(found.map((g) => g.id)).toEqual([id]);
		expect(found[0]?.tags[0]?.label).toBe("Stage of Life: Young Adult");
		expect((await listFinderGroups(member)).length).toBe(2);
		expect(other).toBeTruthy();
	});
});
