// The church-wide prayer group (docs/07 § 49–50) against a real database:
// adults tap Join, then read and post; accounts with no record join by
// typing their name; children are left out; alerts go to people who joined.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { chatRecipientUserIds } from "@/modules/notifications/chat-notify";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _deleteGroup } from "../actions";
import { _joinChurchChat, _postMessage, _removeMessage } from "../chat-actions";
import {
	type GroupChat,
	getGroupChat,
	isChurchWideGroup,
	listChurchChats,
} from "../chat-queries";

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
const mike: AppUser = { ...member, id: "u-mike", personId: "seed-person-mike" };
/** Ellie is 14. */
const ellie: AppUser = {
	...member,
	id: "u-ellie",
	personId: "seed-person-ellie",
};
const unlinked: AppUser = { ...member, id: "u-new", personId: null };

const groupId = "church-prayer";

beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2012-03-01T00:00:00Z") },
	});
	for (const [id, personId] of [
		["u-mike", "seed-person-mike"],
		["u-ellie", "seed-person-ellie"],
		["u-new", null],
	] as const) {
		await db.user.create({
			data: {
				id,
				email: `${id}@test.local`,
				firstName: "T",
				lastName: "U",
				role: "member",
			},
		});
		if (personId) {
			await db.person.update({ where: { id: personId }, data: { userId: id } });
		}
	}
	await db.group.create({
		data: {
			id: groupId,
			campusId: "seed-campus-main",
			name: "Heart City Prayer",
			joinMode: "closed",
			visibility: "private",
			isListed: false,
			membersConfidential: true,
			everyone: true,
			createdByUserId: "seed-user-admin",
		},
	});
});
afterAll(disconnectTestDb);

const join = (u: AppUser) => _joinChurchChat(u, { groupId }, undefined, today);
const joinAll = async () => {
	for (const u of [admin, member, mike]) await join(u);
};

const chatFor = async (u: AppUser) =>
	(await getGroupChat(u, groupId, today)) as GroupChat;

describe("the church prayer group", () => {
	it("adults join, then read and post", async () => {
		const [before] = await listChurchChats(mike, today);
		expect(before).toMatchObject({ joined: false, needsRecord: false });
		const c0 = await getGroupChat(mike, groupId, today);
		expect(c0 && "messages" in c0).toBe(false);
		await expect(
			_postMessage(mike, { groupId, body: "Hi" }, today),
		).rejects.toBeInstanceOf(ForbiddenError);

		await joinAll();
		await join(mike); // joining twice is fine
		await _postMessage(
			member,
			{ groupId, body: "Please pray for my dad" },
			today,
		);
		await _postMessage(mike, { groupId, body: "Praying!" }, today);
		const c = await chatFor(mike);
		expect(c.churchWide).toBe(true);
		expect(c.access.post).toBe(true);
		expect(c.access.oversight).toBe(false);
		expect(c.messages.map((m) => m.body)).toEqual([
			"Please pray for my dad",
			"Praying!",
		]);
		expect(await isChurchWideGroup(groupId)).toBe(true);
		const [after] = await listChurchChats(mike, today);
		expect(after).toMatchObject({ joined: true, memberCount: 3 });
	});

	it("doesn't show up in My groups (it has its own card)", async () => {
		await join(mike);
		const { listMyGroups } = await import("../queries");
		expect((await listMyGroups(mike)).map((g) => g.id)).not.toContain(groupId);
	});

	it("children can't see or join it", async () => {
		await joinAll();
		await _postMessage(member, { groupId, body: "Hello" }, today);
		expect(await listChurchChats(ellie, today)).toEqual([]);
		await expect(join(ellie)).rejects.toThrow(/18 and over/);
		const c = await getGroupChat(ellie, groupId, today);
		expect(c && "messages" in c).toBe(false);
	});

	it("is a full group page: adults see it to join, children never do (§ 84)", async () => {
		const { getGroupForMember } = await import("../queries");
		// Not joined yet: the page shows so they can tap Join.
		const outside = await getGroupForMember(mike, groupId, today);
		expect(outside).toMatchObject({ id: groupId, myStatus: null });
		expect(await getGroupForMember(unlinked, groupId, today)).not.toBeNull();
		// Children: no page, joined family or not.
		await joinAll();
		expect(await getGroupForMember(ellie, groupId, today)).toBeNull();
		// Joined adults and staff see it as members / overseers.
		expect(await getGroupForMember(mike, groupId, today)).toMatchObject({
			myStatus: "member",
		});
		expect(await getGroupForMember(admin, groupId, today)).not.toBeNull();
	});

	it("someone with no record types their name and joins", async () => {
		const [card] = await listChurchChats(unlinked, today);
		expect(card).toMatchObject({ joined: false, needsRecord: true });
		await expect(join(unlinked)).rejects.toThrow();
		const { personId } = await _joinChurchChat(
			unlinked,
			{ groupId },
			{ firstName: "Nina", lastName: "New", phone: "" },
			today,
		);
		const p = await db.person.findUniqueOrThrow({ where: { id: personId } });
		expect(p).toMatchObject({ firstName: "Nina", userId: "u-new" });
		const c = await chatFor({ ...unlinked, personId });
		expect(c.access.post).toBe(true);
	});

	it("only works on the church-wide group", async () => {
		await db.group.create({
			data: {
				id: "g-other",
				campusId: "seed-campus-main",
				name: "Men's group",
				joinMode: "closed",
				createdByUserId: "seed-user-admin",
			},
		});
		await expect(
			_joinChurchChat(mike, { groupId: "g-other" }, undefined, today),
		).rejects.toThrow();
	});

	it("shows on Home with the newest messages once joined", async () => {
		await joinAll();
		await _postMessage(member, { groupId, body: "First" }, today);
		await _postMessage(mike, { groupId, body: "Second" }, today);
		const [card] = await listChurchChats(member, today);
		expect(card?.name).toBe("Heart City Prayer");
		expect(card?.recent.map((m) => m.body)).toEqual(["Second", "First"]);
	});

	it("people remove their own messages; staff remove anyone's", async () => {
		await joinAll();
		const { id } = await _postMessage(member, { groupId, body: "Oops" }, today);
		await expect(_removeMessage(mike, { messageId: id })).rejects.toThrow();
		await _removeMessage(admin, { messageId: id });
		expect((await listChurchChats(mike, today))[0]?.recent).toEqual([]);
	});

	it("alerts people who joined — not the author or anyone else", async () => {
		await join(member);
		await join(mike);
		const ids = await chatRecipientUserIds(groupId, "u-mike", today);
		expect(ids).toEqual(["seed-user-member"]);
	});
});

describe("the prayer group always exists (§ 159)", () => {
	it("is brought back if it was removed", async () => {
		await db.group.update({
			where: { id: groupId },
			data: { deletedAt: new Date() },
		});
		const [card] = await listChurchChats(mike, today);
		expect(card?.groupId).toBe(groupId);
	});

	it("is made again if it's missing", async () => {
		await db.group.delete({ where: { id: groupId } });
		const cards = await listChurchChats(mike, today);
		expect(cards).toHaveLength(1);
		const g = await db.group.findUnique({ where: { id: groupId } });
		expect(g).toMatchObject({ everyone: true, deletedAt: null });
		await join(mike);
		expect((await listChurchChats(mike, today))[0]?.joined).toBe(true);
	});

	it("can't be deleted from the leader app", async () => {
		await expect(_deleteGroup(admin, { groupId })).rejects.toBeInstanceOf(
			ConflictError,
		);
	});

	it("children still don't see it", async () => {
		await db.group.delete({ where: { id: groupId } });
		expect(await listChurchChats(ellie, today)).toEqual([]);
	});
});
