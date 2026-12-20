// Church messages against a real database (docs/07 § 115): who they go to
// (adults only; a child's grown-ups for groups), staff only, schedule +
// cancel, sending app notifications once, and "opened".
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _addGroupMember, _createGroup } from "@/modules/groups/actions";
import { _mergePeople } from "@/modules/people-merge/merge";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_cancelChurchMessage,
	_sendChurchMessage,
	markOpenedByUser,
	openFromEmail,
} from "../core";
import { deliverChurchMessage, runDueMessages } from "../deliver";
import {
	countMyUnopenedMessages,
	getChurchMessageReport,
	getMyMessage,
	listMyMessages,
} from "../queries";

const now = new Date("2026-12-20T15:00:00Z");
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

let groupId: string;

beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2012-03-01T00:00:00Z") },
	});
	await db.user.create({
		data: {
			id: "u-mike",
			email: "mike@test.local",
			firstName: "M",
			lastName: "T",
			role: "member",
		},
	});
	await db.person.update({
		where: { id: "seed-person-mike" },
		data: { userId: "u-mike" },
	});
	({ id: groupId } = await _createGroup(admin, {
		name: "Youth",
		joinMode: "request",
	}));
	await _addGroupMember(admin, { groupId, personId: "seed-person-ellie" }, now);
});
afterAll(disconnectTestDb);

const msg = (over: Record<string, unknown> = {}) => ({
	title: "Pizza night",
	body: "Friday at 7",
	audience: "group",
	audienceId: groupId,
	byPush: true,
	byEmail: false,
	...over,
});

describe("who it goes to", () => {
	it("a group with a child goes to the child's grown-ups, never the child", async () => {
		const { id, recipients } = await _sendChurchMessage(admin, msg(), now);
		const rows = await db.churchMessageRecipient.findMany({
			where: { messageId: id },
			select: { personId: true },
		});
		const ids = rows.map((r) => r.personId);
		expect(ids).not.toContain("seed-person-ellie");
		expect(ids).toContain("seed-person-mike");
		expect(recipients).toBe(ids.length);
		const m = await db.churchMessage.findUniqueOrThrow({ where: { id } });
		expect(m.skippedChildren).toBe(1);
		expect(m.audienceLabel).toBe("Youth");
	});

	it("everyone = every adult with an account or email; no children", async () => {
		const { id } = await _sendChurchMessage(
			admin,
			msg({ audience: "everyone", audienceId: "" }),
			now,
		);
		const ids = (
			await db.churchMessageRecipient.findMany({ where: { messageId: id } })
		).map((r) => r.personId);
		expect(ids).toContain("seed-person-mike");
		expect(ids).not.toContain("seed-person-ellie");
	});
});

describe("permissions and limits", () => {
	it("only admins and staff send", async () => {
		await expect(_sendChurchMessage(member, msg(), now)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(getChurchMessageReport(member, "x")).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});

	it("email needs the email key; three sends an hour", async () => {
		await expect(
			_sendChurchMessage(admin, msg({ byEmail: true }), now),
		).rejects.toBeInstanceOf(ConflictError);
		for (let i = 0; i < 3; i++) await _sendChurchMessage(admin, msg(), now);
		await expect(_sendChurchMessage(admin, msg(), now)).rejects.toBeInstanceOf(
			ConflictError,
		);
		// Scheduled ones don't count against the hour.
		await _sendChurchMessage(
			admin,
			msg({ when: "later", sendAtLocal: "2026-12-24T09:00" }),
			now,
		);
	});

	it("needs a channel and a real time", async () => {
		await expect(
			_sendChurchMessage(admin, msg({ byPush: false }), now),
		).rejects.toThrow();
		await expect(
			_sendChurchMessage(
				admin,
				msg({ when: "later", sendAtLocal: "2026-12-01T09:00" }),
				now,
			),
		).rejects.toBeInstanceOf(ValidationError);
	});
});

describe("sending", () => {
	it("app notifications go once, to accounts with a device", async () => {
		await db.pushSubscription.create({
			data: {
				userId: "u-mike",
				endpoint: "https://push.example/1",
				p256dh: "k",
				auth: "a",
			},
		});
		const { id } = await _sendChurchMessage(admin, msg(), now);
		const sent: string[] = [];
		const sender = async (_s: unknown, body: string) => {
			sent.push(body);
			return { statusCode: 201 };
		};
		const r = await deliverChurchMessage(id, "https://x", { now, sender });
		expect(r).toEqual({ pushed: 1, emailed: 0 });
		expect(JSON.parse(sent[0])).toMatchObject({
			title: "Pizza night",
			url: `/my/messages/${id}`,
		});
		// A second run doesn't send it again.
		expect(
			await deliverChurchMessage(id, "https://x", { now, sender }),
		).toBeNull();
		const report = await getChurchMessageReport(admin, id);
		expect(report).toMatchObject({ status: "sent", pushed: 1, opened: 0 });
	});

	it("scheduled messages wait, can be canceled, and go when due", async () => {
		const a = await _sendChurchMessage(
			admin,
			msg({ when: "later", sendAtLocal: "2026-12-24T09:00" }),
			now,
		);
		const b = await _sendChurchMessage(
			admin,
			msg({ when: "later", sendAtLocal: "2026-12-24T10:00" }),
			now,
		);
		expect(a.scheduled).toBe(true);
		expect(await runDueMessages({ origin: "https://x", now })).toBe(0);
		expect(await listMyMessages(mike)).toEqual([]);
		await _cancelChurchMessage(admin, { messageId: b.id });
		await expect(
			_cancelChurchMessage(admin, { messageId: b.id }),
		).rejects.toBeInstanceOf(ConflictError);
		const later = new Date("2026-12-24T18:00:00Z");
		expect(await runDueMessages({ origin: "https://x", now: later })).toBe(1);
		expect((await listMyMessages(mike)).map((m) => m.id)).toEqual([a.id]);
	});
});

describe("opening", () => {
	it("recipients see it and opening counts once; others can't see it", async () => {
		const { id } = await _sendChurchMessage(admin, msg(), now);
		await deliverChurchMessage(id, "https://x", { now, sender: null });
		expect(await countMyUnopenedMessages(mike)).toBe(1);
		const m = await getMyMessage(mike, id);
		expect(m).toMatchObject({ title: "Pizza night", preview: false });
		await markOpenedByUser(mike, id);
		expect(await countMyUnopenedMessages(mike)).toBe(0);
		expect(await getMyMessage(member, id)).toBeNull();
		expect((await getMyMessage(admin, id))?.preview).toBe(true);
		const r = await db.churchMessageRecipient.findFirstOrThrow({
			where: { messageId: id, personId: { not: "seed-person-mike" } },
		});
		expect(await openFromEmail(r.id)).toBe(id);
		expect(await openFromEmail("nope")).toBeNull();
		const report = await getChurchMessageReport(admin, id);
		expect(report?.opened).toBe(2);
	});
});

describe("merging duplicate people", () => {
	it("keeps one row per message on the kept record", async () => {
		await db.person.update({
			where: { id: "seed-person-member" },
			data: { userId: null },
		});
		const { id } = await _sendChurchMessage(
			admin,
			msg({ audience: "everyone", audienceId: "" }),
			now,
		);
		const both = await db.churchMessageRecipient.count({
			where: {
				messageId: id,
				personId: { in: ["seed-person-mike", "seed-person-member"] },
			},
		});
		expect(both).toBe(2);
		await _mergePeople(admin, {
			keepId: "seed-person-mike",
			otherId: "seed-person-member",
			choices: {},
		});
		const rows = await db.churchMessageRecipient.findMany({
			where: { messageId: id, personId: "seed-person-mike" },
		});
		expect(rows).toHaveLength(1);
	});
});
