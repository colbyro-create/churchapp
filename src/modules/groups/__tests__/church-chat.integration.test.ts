// The church-wide prayer group (docs/07 § 49) against a real database:
// every adult with a record reads and posts without joining; children and
// accounts without a record are left out; alerts go to adults only.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { chatRecipientUserIds } from "@/modules/notifications/chat-notify";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _postMessage, _removeMessage } from "../chat-actions";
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

const chatFor = async (u: AppUser) =>
	(await getGroupChat(u, groupId, today)) as GroupChat;

describe("the church prayer group", () => {
	it("every adult with a record reads and posts without joining", async () => {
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
	});

	it("leaves out children and accounts without a church record", async () => {
		await _postMessage(member, { groupId, body: "Hello" }, today);
		for (const u of [ellie, unlinked]) {
			const c = await getGroupChat(u, groupId, today);
			expect(c && "messages" in c).toBe(false);
			await expect(
				_postMessage(u, { groupId, body: "Hi" }, today),
			).rejects.toBeInstanceOf(ForbiddenError);
			expect(await listChurchChats(u, today)).toEqual([]);
		}
	});

	it("shows on Home with the newest messages", async () => {
		await _postMessage(member, { groupId, body: "First" }, today);
		await _postMessage(mike, { groupId, body: "Second" }, today);
		const [card] = await listChurchChats(member, today);
		expect(card?.name).toBe("Heart City Prayer");
		expect(card?.recent.map((m) => m.body)).toEqual(["Second", "First"]);
	});

	it("people remove their own messages; staff remove anyone's", async () => {
		const { id } = await _postMessage(member, { groupId, body: "Oops" }, today);
		await expect(_removeMessage(mike, { messageId: id })).rejects.toThrow();
		await _removeMessage(admin, { messageId: id });
		expect((await listChurchChats(mike, today))[0]?.recent).toEqual([]);
	});

	it("alerts adults with a record — not the author or children", async () => {
		const ids = await chatRecipientUserIds(groupId, "u-mike", today);
		expect(ids).toContain("seed-user-member");
		expect(ids).not.toContain("u-mike");
		expect(ids).not.toContain("u-ellie");
		expect(ids).not.toContain("u-new");
	});
});
