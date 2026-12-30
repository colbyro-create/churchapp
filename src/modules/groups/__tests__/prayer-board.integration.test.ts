// Heart City Prayer as a message board (docs/07 § 160), against a real
// database: adults read, share and tap 🙏 without joining; alerts are
// opt-in (sharing turns them on); the person who shared hears when
// someone prays; children and the leader Groups list never see it;
// only group managers change its name.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _saveSubscription } from "@/modules/notifications/actions";
import { chatRecipientUserIds } from "@/modules/notifications/chat-notify";
import type { PushSender } from "@/modules/notifications/send";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _deleteGroup } from "../actions";
import { _postMessage } from "../chat-actions";
import { _toggleReaction } from "../chat-extras-actions";
import {
	_setPrayerAlerts,
	_updatePrayerBoard,
	getPrayerBoard,
	getPrayerBoardSettings,
	notifyPraying,
	PRAYING,
} from "../prayer-board";
import { listGroupsForLeaders } from "../queries";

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
	firstName: "Dev",
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const mike: AppUser = {
	...member,
	firstName: "Mike",
	id: "u-mike",
	personId: "seed-person-mike",
};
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
	for (const [id, personId, firstName] of [
		["u-mike", "seed-person-mike", "Mike"],
		["u-ellie", "seed-person-ellie", "Ellie"],
		["u-new", null, "New"],
	] as const) {
		await db.user.create({
			data: {
				id,
				email: `${id}@test.local`,
				firstName,
				lastName: "U",
				role: "member",
			},
		});
		if (personId) {
			await db.person.update({ where: { id: personId }, data: { userId: id } });
		}
	}
	await db.user.update({
		where: { id: "seed-user-member" },
		data: { firstName: "Dev" },
	});
	// No board row: getPrayerBoard makes it (§ 159).
	await db.group.deleteMany({ where: { everyone: true } });
});
afterAll(disconnectTestDb);

const sub = (n: number) => ({
	endpoint: `https://push.example.com/send/${n}`,
	keys: { p256dh: `BKey${n}abcdefgh`, auth: `Auth${n}abcd` },
});

describe("Heart City Prayer board", () => {
	it("adults open it, share and pray without joining", async () => {
		const board = await getPrayerBoard(mike, today);
		expect(board.state).toBe("open");
		if (board.state !== "open") return;
		expect(board.alerts).toBe(false);
		await _postMessage(member, { groupId, body: "Pray for my mom" }, today);
		await _postMessage(mike, { groupId, body: "New job, pray please" }, today);
		const after = await getPrayerBoard(mike, today);
		if (after.state !== "open") throw new Error("closed");
		// Newest first, like a board.
		expect(after.chat.messages.map((m) => m.body)).toEqual([
			"New job, pray please",
			"Pray for my mom",
		]);
		const momId = after.chat.messages[1].id;
		expect(
			await _toggleReaction(mike, { messageId: momId, emoji: PRAYING }),
		).toEqual({ on: true });
		const again = await getPrayerBoard(member, today);
		if (again.state !== "open") throw new Error("closed");
		const mom = again.chat.messages.find((m) => m.id === momId);
		expect(mom?.reactions).toEqual([{ emoji: PRAYING, count: 1, mine: false }]);
	});

	it("children and people with no record get the right screen", async () => {
		expect((await getPrayerBoard(ellie, today)).state).toBe("adults_only");
		expect((await getPrayerBoard(unlinked, today)).state).toBe("needs_record");
		await getPrayerBoard(mike, today);
		await expect(
			_postMessage(ellie, { groupId, body: "hi" }, today),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("alerts: on joins + unmutes, off mutes; recipients follow", async () => {
		await getPrayerBoard(mike, today);
		expect(await chatRecipientUserIds(groupId, admin.id, today)).toEqual([]);
		await _setPrayerAlerts(mike, true);
		expect(await chatRecipientUserIds(groupId, admin.id, today)).toEqual([
			"u-mike",
		]);
		const on = await getPrayerBoard(mike, today);
		expect(on.state === "open" && on.alerts).toBe(true);
		await _setPrayerAlerts(mike, false);
		expect(await chatRecipientUserIds(groupId, admin.id, today)).toEqual([]);
		const off = await getPrayerBoard(mike, today);
		expect(off.state === "open" && off.alerts).toBe(false);
		await _setPrayerAlerts(mike, true);
		expect(await chatRecipientUserIds(groupId, admin.id, today)).toEqual([
			"u-mike",
		]);
	});

	it("the person who shared hears when someone prays — never the request", async () => {
		await getPrayerBoard(mike, today);
		await _saveSubscription(member, sub(1));
		await _saveSubscription(mike, sub(2));
		const { id } = await _postMessage(
			member,
			{ groupId, body: "Surgery Tuesday" },
			today,
		);
		const seen: { endpoint: string; body: string }[] = [];
		const sender: PushSender = async (s, body) => {
			seen.push({ endpoint: s.endpoint, body });
			return { statusCode: 201 };
		};
		expect(await notifyPraying(id, mike.id, sender, today)).toEqual({
			sent: 1,
		});
		expect(seen.map((s) => s.endpoint)).toEqual([sub(1).endpoint]);
		const payload = JSON.parse(seen[0].body);
		expect(payload).toMatchObject({
			body: "Mike is praying for your request.",
			url: "/my/prayer/board",
		});
		expect(JSON.stringify(payload)).not.toContain("Surgery");
		// Praying for your own request tells nobody.
		expect(await notifyPraying(id, member.id, sender, today)).toEqual({
			sent: 0,
		});
	});

	it("isn't in the leader Groups list and can't be deleted", async () => {
		await getPrayerBoard(mike, today);
		const rows = await listGroupsForLeaders(admin);
		expect(rows.some((r) => r.id === groupId)).toBe(false);
		await expect(_deleteGroup(admin, { groupId })).rejects.toThrow();
	});

	it("only group managers rename it (audited)", async () => {
		await _updatePrayerBoard(admin, {
			name: "Pray Together",
			description: "Share and pray.",
		});
		const s = await getPrayerBoardSettings(admin, today);
		expect(s).toMatchObject({ name: "Pray Together", alerts: 0 });
		expect(
			await db.auditLog.count({ where: { action: "prayer_board.updated" } }),
		).toBe(1);
		await expect(
			_updatePrayerBoard(member, { name: "Mine" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await expect(getPrayerBoardSettings(member)).rejects.toBeInstanceOf(
			ForbiddenError,
		);
	});
});
