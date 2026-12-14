// Group leader updates against a real database (docs/07 § 89): only the
// group's own leaders (or staff) post / take down; members and outsiders
// can't; the update goes into the chat; only people inside see it, and it
// hides itself after its last day.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { chatRecipientUserIds } from "@/modules/notifications/chat-notify";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _addGroupMember, _createGroup } from "../actions";
import {
	getGroupUpdate,
	getMyGroupHighlights,
	recentChatMessages,
} from "../highlight-queries";
import { _clearGroupUpdate, _postGroupUpdate } from "../update-actions";

// Thursday Dec 10, 2026 in the church's time zone.
const today = new Date("2026-12-10T18:00:00Z");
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
const pat: AppUser = { ...member, id: "u-pat", personId: "seed-person-pat" };
const jordan: AppUser = {
	...member,
	id: "u-jordan",
	personId: "seed-person-jordan",
};
const mike: AppUser = { ...member, id: "u-mike", personId: "seed-person-mike" };

let groupId: string;

/** Pat leads; "member" and Ellie (a child, Mike's daughter) belong. */
beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2012-03-01T00:00:00Z") },
	});
	for (const [id, email, personId] of [
		["u-pat", "pat@test.local", "seed-person-pat"],
		["u-jordan", "jordan@test.local", "seed-person-jordan"],
		["u-mike", "mike@test.local", "seed-person-mike"],
	]) {
		await db.user.create({
			data: { id, email, firstName: "T", lastName: "U", role: "member" },
		});
		await db.person.update({ where: { id: personId }, data: { userId: id } });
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
	for (const personId of ["seed-person-member", "seed-person-ellie"]) {
		await _addGroupMember(admin, { groupId, personId }, today);
	}
});
afterAll(disconnectTestDb);

const post = (u: AppUser, until = "2026-12-15", text = "No group Tuesday") =>
	_postGroupUpdate(u, { groupId, text, until }, today);

describe("posting an update", () => {
	it("the group's leader posts; it pins, goes into chat and is audited", async () => {
		const { messageId } = await post(pat);
		const up = await getGroupUpdate(member, groupId, today);
		expect(up).toMatchObject({ text: "No group Tuesday", until: "2026-12-15" });
		const msg = await db.groupMessage.findUniqueOrThrow({
			where: { id: messageId },
		});
		expect(msg).toMatchObject({
			authorUserId: "u-pat",
			body: "📌 Update: No group Tuesday",
		});
		const log = await db.auditLog.findFirst({
			where: { action: "group.update_posted", entityId: groupId },
		});
		expect(log?.actorUserId).toBe("u-pat");
		// The alert goes to members and the child's parent, not the author.
		const to = await chatRecipientUserIds(groupId, "u-pat", today);
		expect(to).toEqual(expect.arrayContaining(["seed-user-member", "u-mike"]));
		expect(to).not.toContain("u-pat");
	});

	it("members and outsiders can't post or take one down", async () => {
		await expect(post(member)).rejects.toBeInstanceOf(ForbiddenError);
		await expect(post(jordan)).rejects.toBeInstanceOf(ForbiddenError);
		await post(pat);
		await expect(_clearGroupUpdate(member, { groupId })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(
			_postGroupUpdate(
				pat,
				{ groupId: "nope", text: "x", until: "2026-12-15" },
				today,
			),
		).rejects.toBeInstanceOf(NotFoundError);
	});

	it("a leader of another group can't post in this one", async () => {
		const { id: other } = await _createGroup(admin, {
			name: "Other",
			joinMode: "open",
		});
		await _addGroupMember(
			admin,
			{ groupId: other, personId: "seed-person-jordan", role: "leader" },
			today,
		);
		await expect(post(jordan)).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("staff can post; the last day must be today to 60 days out", async () => {
		await post(admin);
		await expect(post(pat, "2026-12-09")).rejects.toThrow();
		await expect(post(pat, "2027-03-01")).rejects.toThrow();
		await expect(post(pat, "2026-12-15", "   ")).rejects.toThrow();
	});

	it("taking it down removes it (and is audited)", async () => {
		await post(pat);
		await _clearGroupUpdate(pat, { groupId });
		expect(await getGroupUpdate(member, groupId, today)).toBeNull();
		expect(
			await db.auditLog.count({ where: { action: "group.update_removed" } }),
		).toBe(1);
	});
});

describe("who sees it", () => {
	it("people inside see it; outsiders don't; it hides after its last day", async () => {
		await post(pat);
		expect(await getGroupUpdate(mike, groupId, today)).not.toBeNull();
		expect(await getGroupUpdate(jordan, groupId, today)).toBeNull();
		const later = new Date("2026-12-16T18:00:00Z");
		expect(await getGroupUpdate(member, groupId, later)).toBeNull();
	});

	it("My groups shows the update and last message only for my own groups", async () => {
		await post(pat);
		const mine = await getMyGroupHighlights(member, today);
		expect(mine.get(groupId)?.update?.text).toBe("No group Tuesday");
		expect(mine.get(groupId)?.lastMessage?.body).toBe(
			"📌 Update: No group Tuesday",
		);
		expect((await getMyGroupHighlights(jordan, today)).size).toBe(0);
	});

	it("the chat preview is for people inside (not staff oversight)", async () => {
		await post(pat);
		expect(await recentChatMessages(member, groupId, 3, today)).toHaveLength(1);
		expect(await recentChatMessages(jordan, groupId, 3, today)).toBeNull();
		expect(await recentChatMessages(admin, groupId, 3, today)).toBeNull();
	});
});
