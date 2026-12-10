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
	_setGroupRole,
	_updateGroup,
	_updateGroupAsLeader,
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
		isListed: true,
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
			_createGroup(member, { name: "X", joinMode: "open", isListed: true }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(
			_createGroup(leaderGrant("edit"), {
				name: "X",
				joinMode: "open",
				isListed: true,
			}),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _createGroup(leaderGrant("manage"), {
			name: "Y",
			joinMode: "open",
			isListed: true,
		});
	});

	it("a group's own leader edits how it meets, but not its name", async () => {
		const id = await makeGroup();
		await _addGroupMember(
			admin,
			{ groupId: id, personId: "seed-person-pat", role: "leader" },
			today,
		);
		await _updateGroupAsLeader(pat, {
			id,
			schedule: "Tuesdays at 7 PM",
			joinMode: "open",
		});
		const g = await db.group.findUniqueOrThrow({ where: { id } });
		expect(g.schedule).toBe("Tuesdays at 7 PM");
		expect(g.joinMode).toBe("open");
		await expect(
			_updateGroup(pat, {
				id,
				name: "Renamed",
				joinMode: "open",
				isListed: true,
			}),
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
		const hidden = await makeGroup({ joinMode: "open", isListed: false });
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
		const id = await makeGroup({ isListed: false });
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
