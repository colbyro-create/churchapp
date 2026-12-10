// App notifications against a real database (docs/07 § 43).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _addGroupMember, _createGroup } from "@/modules/groups/actions";
import { _postMessage } from "@/modules/groups/chat-actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_makeVapidKeys,
	_removeSubscription,
	_saveSubscription,
	_setChatMuted,
} from "../actions";
import { chatRecipientUserIds, notifyChatMessage } from "../chat-notify";
import type { PushSender } from "../send";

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

const sub = (n: number) => ({
	endpoint: `https://push.example.com/send/${n}`,
	keys: { p256dh: `BKey${n}abcdefgh`, auth: `Auth${n}abcd` },
});

let groupId: string;

/** Pat leads; "member" and Ellie (a child) are in it. Mike is Ellie's dad. */
beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2012-03-01T00:00:00Z") },
	});
	for (const [id, email, personId] of [
		["u-mike", "mike@test.local", "seed-person-mike"],
		["u-pat", "pat@test.local", "seed-person-pat"],
		["u-jordan", "jordan@test.local", "seed-person-jordan"],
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
	for (const [personId, role] of [
		["seed-person-pat", "leader"],
		["seed-person-member", "member"],
		["seed-person-ellie", "member"],
	] as const) {
		await _addGroupMember(admin, { groupId, personId, role }, today);
	}
});
afterAll(disconnectTestDb);

describe("devices", () => {
	it("everyone saves and removes only their own devices", async () => {
		await _saveSubscription(member, sub(1));
		await _saveSubscription(pat, sub(2));
		// The same phone signing in as someone else moves to them.
		await _saveSubscription(jordan, sub(2));
		expect(
			(
				await db.pushSubscription.findUniqueOrThrow({
					where: { endpoint: sub(2).endpoint },
				})
			).userId,
		).toBe("u-jordan");
		await _removeSubscription(member, { endpoint: sub(2).endpoint });
		expect(await db.pushSubscription.count()).toBe(2);
		await _removeSubscription(member, { endpoint: sub(1).endpoint });
		expect(await db.pushSubscription.count()).toBe(1);
		await expect(
			_saveSubscription(member, { ...sub(3), endpoint: "http://x.example" }),
		).rejects.toThrow();
	});

	it("only admins make notification keys, and they aren't stored", async () => {
		const keys = await _makeVapidKeys(admin);
		expect(keys.publicKey.length).toBeGreaterThan(40);
		await expect(_makeVapidKeys(pat)).rejects.toBeInstanceOf(ForbiddenError);
		const log = await db.auditLog.findFirstOrThrow({
			where: { action: "notifications.keys_made" },
		});
		expect(JSON.stringify(log)).not.toContain(keys.privateKey);
	});
});

describe("who hears about a chat message", () => {
	it("the group and parents of its students — not the author, staff or outsiders", async () => {
		const ids = await chatRecipientUserIds(groupId, "u-pat", today);
		expect(ids.sort()).toEqual(["seed-user-member", "u-mike"].sort());
	});

	it("muting a chat stops its notifications; outsiders can't mute", async () => {
		await _setChatMuted(member, { groupId, muted: true });
		expect(await chatRecipientUserIds(groupId, "u-pat", today)).toEqual([
			"u-mike",
		]);
		await _setChatMuted(member, { groupId, muted: false });
		expect(
			(await chatRecipientUserIds(groupId, "u-pat", today)).sort(),
		).toEqual(["seed-user-member", "u-mike"].sort());
		await expect(
			_setChatMuted(jordan, { groupId, muted: true }),
		).rejects.toBeInstanceOf(NotFoundError);
	});

	it("sends to each device and drops ones the push service says are gone", async () => {
		await _saveSubscription(member, sub(1));
		await _saveSubscription(mike, sub(2));
		await _saveSubscription(pat, sub(3));
		const seen: { endpoint: string; body: string }[] = [];
		const sender: PushSender = async (s, body) => {
			if (s.endpoint === sub(2).endpoint) {
				throw Object.assign(new Error("gone"), { statusCode: 410 });
			}
			seen.push({ endpoint: s.endpoint, body });
			return { statusCode: 201 };
		};
		const { id } = await _postMessage(
			pat,
			{ groupId, body: "Pizza Friday!" },
			today,
		);
		const { sent } = await notifyChatMessage(id, sender);
		expect(sent).toBe(1);
		expect(seen.map((s) => s.endpoint)).toEqual([sub(1).endpoint]);
		expect(JSON.parse(seen[0].body)).toMatchObject({
			title: "Tuesday Small Group",
			url: `/my/groups/${groupId}/chat`,
		});
		// Mike's dead device was cleaned up; Pat (the author) got nothing.
		expect(
			await db.pushSubscription.count({ where: { userId: "u-mike" } }),
		).toBe(0);
	});
});
