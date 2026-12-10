// Group chat against a real database (docs/07 § 42): who can read, post,
// remove and report; the youth rule; staff oversight is logged.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _addGroupMember, _createGroup } from "../actions";
import {
	_postMessage,
	_removeMessage,
	_reportMessage,
	_resolveReports,
} from "../chat-actions";
import { type GroupChat, getGroupChat } from "../chat-queries";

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
const jordan: AppUser = {
	...member,
	id: "u-jordan",
	personId: "seed-person-jordan",
};

let groupId: string;

/** Pat leads; "member" belongs. Mike and Jordan aren't in it. */
beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2012-03-01T00:00:00Z") },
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
	({ id: groupId } = await _createGroup(admin, {
		name: "Tuesday Small Group",
		joinMode: "request",
	}));
	await _addGroupMember(
		admin,
		{ groupId, personId: "seed-person-pat", role: "leader" },
		today,
	);
	await _addGroupMember(
		admin,
		{ groupId, personId: "seed-person-member" },
		today,
	);
});
afterAll(disconnectTestDb);

const post = (u: AppUser, body = "Hi all") =>
	_postMessage(u, { groupId, body }, today);
const chatFor = async (u: AppUser) =>
	(await getGroupChat(u, groupId, today)) as GroupChat;

describe("reading and posting", () => {
	it("people in the group read and post; outsiders can't do either", async () => {
		await post(member);
		await post(pat, "Welcome!");
		const c = await chatFor(member);
		expect(c.messages.map((m) => m.body)).toEqual(["Hi all", "Welcome!"]);
		expect(c.messages[0].mine).toBe(true);
		await expect(post(jordan)).rejects.toBeInstanceOf(ForbiddenError);
		const outside = await getGroupChat(jordan, groupId, today);
		expect(outside && "messages" in outside).toBe(false);
		await expect(post(member, "   ")).rejects.toThrow();
	});

	it("with a student in the group, only leaders post; parents read along", async () => {
		await _addGroupMember(
			admin,
			{ groupId, personId: "seed-person-ellie" },
			today,
		);
		await expect(post(member)).rejects.toBeInstanceOf(ForbiddenError);
		await post(pat, "Pizza night Friday!");
		// Mike isn't in the group, but his daughter is: he reads, can't post.
		const forMike = await chatFor(mike);
		expect(forMike.access).toMatchObject({
			read: true,
			post: false,
			youth: true,
		});
		expect(forMike.messages).toHaveLength(1);
		await expect(post(mike)).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("staff read any chat; each visit is logged once per half hour", async () => {
		await post(member);
		const c = await chatFor(admin);
		expect(c.access.oversight).toBe(true);
		expect(c.messages).toHaveLength(1);
		await chatFor(admin);
		const logged = () =>
			db.auditLog.count({
				where: { action: "group.chat_viewed", entityId: groupId },
			});
		expect(await logged()).toBe(1);
		await getGroupChat(admin, groupId, new Date(Date.now() + 31 * 60 * 1000));
		expect(await logged()).toBe(2);
		// People in the group aren't logged.
		await chatFor(member);
		expect(await logged()).toBe(2);
		// Staff read; they don't post in a group they're not part of.
		await expect(post(admin)).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("removing and reporting", () => {
	it("authors remove their own; leaders and staff remove any; staff still see the text", async () => {
		const { id: a } = await post(member, "oops");
		const { id: b } = await post(member, "not nice");
		await expect(
			_removeMessage(jordan, { messageId: a }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _removeMessage(member, { messageId: a });
		await _removeMessage(pat, { messageId: b });
		expect(
			await db.auditLog.count({ where: { action: "group.message_removed" } }),
		).toBe(2);
		const forMember = await chatFor(member);
		expect(forMember.messages.every((m) => m.removed && m.body === null)).toBe(
			true,
		);
		expect(forMember.messages[1].removedText).toBeNull();
		const forPat = await chatFor(pat);
		expect(forPat.messages[1].removedText).toBeNull();
		const forStaff = await chatFor(admin);
		expect(forStaff.messages[1].removedText).toBe("not nice");
	});

	it("anyone in the chat can report; leaders see it flagged; staff resolve", async () => {
		const { id } = await post(pat, "something");
		await expect(
			_reportMessage(jordan, { messageId: id }),
		).rejects.toBeInstanceOf(NotFoundError);
		await _reportMessage(member, { messageId: id, reason: "Felt off" });
		expect(
			await db.auditLog.count({ where: { action: "group.message_reported" } }),
		).toBe(1);
		expect((await chatFor(member)).messages[0]).toMatchObject({
			reportedByMe: true,
			openReports: 0,
		});
		expect((await chatFor(pat)).messages[0].openReports).toBe(1);
		await expect(
			_resolveReports(pat, { messageId: id }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await _resolveReports(admin, { messageId: id });
		expect((await chatFor(admin)).messages[0].openReports).toBe(0);
	});
});
