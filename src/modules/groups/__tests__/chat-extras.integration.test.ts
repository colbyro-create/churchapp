// Chat extras against a real database (docs/07 § 115): reactions, polls,
// photos and the group Prayer tab follow the chat rules (youth groups:
// leaders post, students react and vote, parents read along).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _addGroupMember, _createGroup } from "../actions";
import { _postMessage, _removeMessage } from "../chat-actions";
import {
	_answerPrayer,
	_closePoll,
	_createPoll,
	_markPrayed,
	_removePrayer,
	_sharePrayer,
	_startChatPhoto,
	_toggleReaction,
	_votePoll,
} from "../chat-extras-actions";
import { type GroupChat, getGroupChat, getGroupPrayer } from "../chat-queries";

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

const chatFor = async (u: AppUser) =>
	(await getGroupChat(u, groupId, today)) as GroupChat;

async function addStudent() {
	await db.user.create({
		data: {
			id: "u-ellie",
			email: "ellie@test.local",
			firstName: "E",
			lastName: "T",
			role: "member",
		},
	});
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { userId: "u-ellie" },
	});
	await _addGroupMember(
		admin,
		{ groupId, personId: "seed-person-ellie" },
		today,
	);
}
const ellie: AppUser = {
	...member,
	id: "u-ellie",
	personId: "seed-person-ellie",
};

describe("reactions", () => {
	it("people in the group tap reactions on and off; outsiders can't", async () => {
		const { id } = await _postMessage(pat, { groupId, body: "Hi" }, today);
		expect(
			await _toggleReaction(member, { messageId: id, emoji: "🙏" }),
		).toEqual({
			on: true,
		});
		await _toggleReaction(pat, { messageId: id, emoji: "🙏" });
		let c = await chatFor(member);
		expect(c.messages[0].reactions).toEqual([
			{ emoji: "🙏", count: 2, mine: true },
		]);
		await _toggleReaction(member, { messageId: id, emoji: "🙏" });
		c = await chatFor(member);
		expect(c.messages[0].reactions).toEqual([
			{ emoji: "🙏", count: 1, mine: false },
		]);
		await expect(
			_toggleReaction(jordan, { messageId: id, emoji: "👍" }),
		).rejects.toBeInstanceOf(NotFoundError);
		await expect(
			_toggleReaction(member, { messageId: id, emoji: "💩" }),
		).rejects.toThrow();
	});

	it("in a youth group students react; parents reading along can't", async () => {
		await addStudent();
		const { id } = await _postMessage(pat, { groupId, body: "Pizza!" }, today);
		await _toggleReaction(ellie, { messageId: id, emoji: "🎉" });
		await expect(
			_toggleReaction(mike, { messageId: id, emoji: "👍" }),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("polls", () => {
	it("leaders ask, people vote (one answer), change votes, and the asker closes it", async () => {
		const { pollId } = await _createPoll(pat, {
			groupId,
			question: "Which night?",
			options: ["Tue", "Thu", "tue", ""],
		});
		const c0 = await chatFor(member);
		const poll = c0.messages[0].poll;
		expect(poll?.options.map((o) => o.label)).toEqual(["Tue", "Thu"]);
		const [tue, thu] = poll?.options.map((o) => o.id) ?? [];
		await _votePoll(member, { pollId, optionIds: [tue, thu] });
		let c = await chatFor(member);
		expect(c.messages[0].poll).toMatchObject({ voters: 1, voted: true });
		expect(c.messages[0].poll?.options[0]).toMatchObject({
			votes: 1,
			mine: true,
		});
		expect(c.messages[0].poll?.options[1].votes).toBe(0);
		await _votePoll(member, { pollId, optionIds: [thu] });
		c = await chatFor(member);
		expect(c.messages[0].poll?.options.map((o) => o.votes)).toEqual([0, 1]);
		await expect(_closePoll(member, { pollId })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await _closePoll(pat, { pollId });
		await expect(
			_votePoll(member, { pollId, optionIds: [tue] }),
		).rejects.toBeInstanceOf(ConflictError);
	});

	it("youth groups: only leaders ask; students vote", async () => {
		await addStudent();
		await expect(
			_createPoll(ellie, { groupId, question: "?", options: ["a", "b"] }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const { pollId } = await _createPoll(pat, {
			groupId,
			question: "Camp?",
			options: ["Yes", "No"],
			multiple: false,
		});
		const c = await chatFor(ellie);
		await _votePoll(ellie, {
			pollId,
			optionIds: [c.messages[0].poll?.options[0].id ?? ""],
		});
		expect((await chatFor(pat)).messages[0].poll?.voters).toBe(1);
		await expect(
			_createPoll(pat, { groupId, question: "x", options: ["a"] }),
		).rejects.toBeInstanceOf(ValidationError);
	});
});

describe("photos", () => {
	const fakeSign = async () => "https://upload.example/signed";
	it("people who can post get an upload link; the photo must be this group's JPEG", async () => {
		const { key } = await _startChatPhoto(
			member,
			{ groupId, size: 200_000 },
			fakeSign,
			() => true,
		);
		expect(key.startsWith(`group-chat/${groupId}/`)).toBe(true);
		await expect(
			_startChatPhoto(jordan, { groupId, size: 1 }, fakeSign, () => true),
		).rejects.toBeInstanceOf(NotFoundError);
		await expect(
			_startChatPhoto(member, { groupId, size: 9e6 }, fakeSign, () => true),
		).rejects.toBeInstanceOf(ValidationError);
		const head = async () => ({ size: 200_000, contentType: "image/jpeg" });
		const { id } = await _postMessage(
			member,
			{ groupId, body: "", imageKey: key },
			today,
			head,
		);
		const row = await db.groupMessage.findUniqueOrThrow({ where: { id } });
		expect(row.imageKey).toBe(key);
		// The same photo can't be posted twice, and another group's key is refused.
		await expect(
			_postMessage(member, { groupId, body: "", imageKey: key }, today, head),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_postMessage(
				member,
				{
					groupId,
					body: "x",
					imageKey: "group-chat/other/123e4567-e89b-12d3-a456-426614174000.jpg",
				},
				today,
				head,
			),
		).rejects.toBeInstanceOf(ValidationError);
		await expect(
			_postMessage(
				member,
				{
					groupId,
					body: "",
					imageKey: key.replace(/.{8}\.jpg$/, "00000000.jpg"),
				},
				today,
				async () => ({ size: 10, contentType: "image/png" }),
			),
		).rejects.toBeInstanceOf(ValidationError);
	});

	it("students in a youth group can't add photos", async () => {
		await addStudent();
		await expect(
			_startChatPhoto(
				ellie,
				{ groupId, size: 10 },
				async () => "u",
				() => true,
			),
		).rejects.toBeInstanceOf(ForbiddenError);
	});
});

describe("prayer tab", () => {
	it("people share, others pray, the author marks answered; outsiders see nothing", async () => {
		const { id } = await _sharePrayer(member, {
			groupId,
			body: "My mom's surgery Friday",
		});
		await _markPrayed(pat, { requestId: id });
		let p = await getGroupPrayer(member, groupId, today);
		expect(p?.open).toHaveLength(1);
		expect(p?.open[0]).toMatchObject({ prayedCount: 1, canChange: true });
		expect(await getGroupPrayer(jordan, groupId, today)).toBeNull();
		await expect(
			_sharePrayer(jordan, { groupId, body: "x" }),
		).rejects.toBeInstanceOf(NotFoundError);
		await expect(
			_answerPrayer(pat, { requestId: id, note: "nope" }),
		).resolves.toBeUndefined(); // leaders moderate
		await _answerPrayer(member, { requestId: id, answered: false });
		await _answerPrayer(member, { requestId: id, note: "It went well!" });
		p = await getGroupPrayer(member, groupId, today);
		expect(p?.answered[0]).toMatchObject({ answerNote: "It went well!" });
		await _removePrayer(member, { requestId: id });
		p = await getGroupPrayer(member, groupId, today);
		expect(p?.open.length ?? 0).toBe(0);
		expect(p?.answered.length ?? 0).toBe(0);
	});

	it("youth groups: leaders share, students tap I prayed, staff reading is logged", async () => {
		await addStudent();
		await expect(
			_sharePrayer(ellie, { groupId, body: "x" }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const { id } = await _sharePrayer(pat, { groupId, body: "Camp week" });
		await _markPrayed(ellie, { requestId: id });
		await expect(_markPrayed(mike, { requestId: id })).rejects.toBeInstanceOf(
			ForbiddenError,
		);
		await expect(
			_removePrayer(ellie, { requestId: id }),
		).rejects.toBeInstanceOf(ForbiddenError);
		const staff = { ...admin, personId: null };
		await getGroupPrayer(staff, groupId, today);
		expect(
			await db.auditLog.count({ where: { action: "group.prayer_viewed" } }),
		).toBe(1);
	});
});

describe("removed messages", () => {
	it("hide their photo, poll and reactions", async () => {
		const { messageId } = await _createPoll(pat, {
			groupId,
			question: "Q",
			options: ["a", "b"],
		});
		await _toggleReaction(member, { messageId, emoji: "👍" });
		await _removeMessage(pat, { messageId });
		const c = await chatFor(member);
		expect(c.messages[0]).toMatchObject({
			removed: true,
			poll: null,
			reactions: [],
		});
	});
});
