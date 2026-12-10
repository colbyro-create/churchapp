// Group automations against a real database (docs/07 § 44).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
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
	_saveGroupAutomations,
	_setGroupJoinTag,
} from "../actions";
import { sendRequestAlert, sendWelcome } from "../automations";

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
const pat: AppUser = { ...member, id: "u-pat", personId: "seed-person-pat" };
const jordan: AppUser = {
	...member,
	id: "u-jordan",
	personId: "seed-person-jordan",
};

let openId: string;
let askId: string;
let tagId: string;

const tagsOf = (personId: string) =>
	db.personTag.findMany({
		where: { personId },
		select: { tagId: true, sourceGroupId: true },
	});

/** Two groups: Open (anyone joins) and Ask (leader approves). Pat leads both. */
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
		await db.person.update({
			where: { id: personId },
			data: { userId: id, email },
		});
	}
	({ id: openId } = await _createGroup(admin, {
		name: "Open Group",
		joinMode: "open",
	}));
	({ id: askId } = await _createGroup(admin, {
		name: "Ask Group",
		joinMode: "request",
	}));
	for (const groupId of [openId, askId]) {
		await _addGroupMember(
			admin,
			{ groupId, personId: "seed-person-pat", role: "leader" },
			today,
		);
	}
	({ id: tagId } = await db.tag.create({ data: { name: "In a group" } }));
});
afterAll(disconnectTestDb);

describe("tag on join", () => {
	it("tags people already in the group, then joiners; leaving takes it off", async () => {
		const r = await _setGroupJoinTag(admin, { id: openId, joinTagId: tagId });
		expect(r).toEqual({ added: 1, removed: 0 }); // Pat
		await _joinGroup(
			member,
			{ groupId: openId, personIds: ["seed-person-member"] },
			today,
		);
		expect(await tagsOf("seed-person-member")).toEqual([
			{ tagId, sourceGroupId: openId },
		]);
		await _leaveGroup(
			member,
			{ groupId: openId, personId: "seed-person-member" },
			today,
		);
		expect(await tagsOf("seed-person-member")).toEqual([]);
	});

	it("approving a request tags; removing untags", async () => {
		await _setGroupJoinTag(admin, { id: askId, joinTagId: tagId });
		await _joinGroup(
			jordan,
			{ groupId: askId, personIds: ["seed-person-jordan"] },
			today,
		);
		expect(await tagsOf("seed-person-jordan")).toEqual([]); // still asking
		const m = await db.groupMember.findUniqueOrThrow({
			where: {
				groupId_personId: { groupId: askId, personId: "seed-person-jordan" },
			},
		});
		await _decideRequest(pat, { memberId: m.id, approve: true });
		expect(await tagsOf("seed-person-jordan")).toHaveLength(1);
		await _removeGroupMember(pat, { memberId: m.id });
		expect(await tagsOf("seed-person-jordan")).toEqual([]);
	});

	it("never takes off a tag given by hand", async () => {
		await db.personTag.create({
			data: { personId: "seed-person-member", tagId },
		});
		await _setGroupJoinTag(admin, { id: openId, joinTagId: tagId });
		await _joinGroup(
			member,
			{ groupId: openId, personIds: ["seed-person-member"] },
			today,
		);
		await _leaveGroup(
			member,
			{ groupId: openId, personId: "seed-person-member" },
			today,
		);
		expect(await tagsOf("seed-person-member")).toEqual([
			{ tagId, sourceGroupId: null },
		]);
	});

	it("keeps the tag while another group still gives it", async () => {
		await _setGroupJoinTag(admin, { id: openId, joinTagId: tagId });
		await _setGroupJoinTag(admin, { id: askId, joinTagId: tagId });
		// Pat leads both; the tag came from the first group.
		await _deleteGroup(admin, { groupId: openId });
		expect(await tagsOf("seed-person-pat")).toEqual([
			{ tagId, sourceGroupId: askId },
		]);
		await _deleteGroup(admin, { groupId: askId });
		expect(await tagsOf("seed-person-pat")).toEqual([]);
	});

	it("switching the tag swaps it; turning it off removes it", async () => {
		const other = await db.tag.create({ data: { name: "Small groups" } });
		await _setGroupJoinTag(admin, { id: openId, joinTagId: tagId });
		expect(
			await _setGroupJoinTag(admin, { id: openId, joinTagId: other.id }),
		).toEqual({
			added: 1,
			removed: 1,
		});
		expect(await tagsOf("seed-person-pat")).toEqual([
			{ tagId: other.id, sourceGroupId: openId },
		]);
		await _setGroupJoinTag(admin, { id: openId, joinTagId: "" });
		expect(await tagsOf("seed-person-pat")).toEqual([]);
		expect(
			await db.auditLog.count({ where: { action: "group.join_tag_set" } }),
		).toBe(3);
	});

	it("only staff who can tag people choose the tag", async () => {
		await expect(
			_setGroupJoinTag(pat, { id: openId, joinTagId: tagId }),
		).rejects.toBeInstanceOf(ForbiddenError);
		await db.tag.update({ where: { id: tagId }, data: { isActive: false } });
		await expect(
			_setGroupJoinTag(admin, { id: openId, joinTagId: tagId }),
		).rejects.toThrow(/Choose a tag/);
	});
});

describe("welcome and request settings", () => {
	it("the group's own leaders and staff change them; others can't", async () => {
		await _saveGroupAutomations(pat, {
			id: openId,
			welcomeOn: "on",
			welcomeMessage: "Bring a friend!",
			notifyLeadersOfRequests: "",
		});
		expect(
			await db.group.findUniqueOrThrow({
				where: { id: openId },
				select: {
					welcomeOn: true,
					welcomeMessage: true,
					notifyLeadersOfRequests: true,
				},
			}),
		).toEqual({
			welcomeOn: true,
			welcomeMessage: "Bring a friend!",
			notifyLeadersOfRequests: false,
		});
		await expect(
			_saveGroupAutomations(jordan, { id: openId, welcomeOn: "on" }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});

	it("welcome goes to the person, or a child's parents", async () => {
		expect(
			(await sendWelcome(openId, ["seed-person-member"], "https://x", null))
				.pushedUserIds,
		).toEqual([]); // off by default
		await db.group.update({ where: { id: openId }, data: { welcomeOn: true } });
		const adult = await sendWelcome(
			openId,
			["seed-person-jordan"],
			"https://x",
			null,
		);
		expect(adult).toEqual({
			emails: ["jordan@test.local"],
			pushedUserIds: ["u-jordan"],
		});
		const child = await sendWelcome(
			openId,
			["seed-person-ellie"],
			"https://x",
			null,
			today,
		);
		expect(child.pushedUserIds).toContain("u-mike");
		expect(child.emails).toContain("mike@test.local");
		expect(child.pushedUserIds).not.toContain("u-jordan");
	});

	it("leaders hear about requests, without the child's name", async () => {
		const r = await sendRequestAlert(
			askId,
			"seed-person-mike",
			["seed-person-ellie"],
			"https://x",
			null,
			today,
		);
		expect(r.pushedUserIds).toEqual(["u-pat"]);
		expect(r.emails).toEqual(["pat@test.local"]);
		expect(r.line).toMatch(/asked for 1 child to join Ask Group$/);
		expect(r.line).not.toMatch(/Ellie/);
		await db.group.update({
			where: { id: askId },
			data: { notifyLeadersOfRequests: false },
		});
		expect(
			(
				await sendRequestAlert(
					askId,
					null,
					["seed-person-jordan"],
					"https://x",
					null,
				)
			).pushedUserIds,
		).toEqual([]);
	});
});
