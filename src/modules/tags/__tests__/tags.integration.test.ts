// Tags against a real database: who can manage/apply, bulk tagging,
// children, filtering the People list.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { listPeople } from "@/modules/people/queries";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import {
	_createTag,
	_renameTag,
	_setTagActive,
	_tagPeople,
	_untagPeople,
} from "../actions";
import { listTags, listTagsForPerson } from "../queries";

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
const editorLeader: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { people: "edit" },
};
const viewerLeader: AppUser = {
	...base,
	id: "seed-user-member",
	role: "leader",
	personId: "seed-person-member",
	grants: { people: "view" },
};
const member: AppUser = {
	...base,
	id: "seed-user-member",
	role: "member",
	personId: "seed-person-member",
};
const today = new Date("2026-12-10T12:00:00Z");

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("managing tags", () => {
	it("admin creates, renames and archives; names are unique ignoring case", async () => {
		const { id } = await _createTag(admin, { name: "Baptism class" });
		await expect(_createTag(admin, { name: "baptism CLASS" })).rejects.toThrow(
			ConflictError,
		);
		await _renameTag(admin, { tagId: id, name: "Baptism – Jan" });
		await _setTagActive(admin, { tagId: id, isActive: false });
		expect(await listTags(admin)).toEqual([]);
		const all = await listTags(admin, { includeArchived: true });
		expect(all).toMatchObject([{ id, name: "Baptism – Jan", isActive: false }]);
		expect(
			await db.auditLog.count({ where: { entityType: "Tag", entityId: id } }),
		).toBe(3);
	});

	it("leaders can't create tags; members can't even read them", async () => {
		await expect(_createTag(editorLeader, { name: "X" })).rejects.toThrow(
			ForbiddenError,
		);
		await expect(listTags(member)).rejects.toThrow(ForbiddenError);
		expect(await listTagsForPerson(member, "seed-person-member")).toBeNull();
	});
});

describe("tagging people", () => {
	it("bulk adds (no duplicates), filters the list, and removes", async () => {
		const { id } = await _createTag(admin, { name: "Newcomers" });
		const first = await _tagPeople(editorLeader, {
			tagId: id,
			personIds: ["seed-person-pat", "seed-person-mike"],
		});
		expect(first.changed).toBe(2);
		const again = await _tagPeople(editorLeader, {
			tagId: id,
			personIds: ["seed-person-pat", "seed-person-jordan"],
		});
		expect(again.changed).toBe(1);

		const tagged = await listPeople(admin, { tagId: id, today });
		expect(tagged.map((p) => p.id).sort()).toEqual([
			"seed-person-jordan",
			"seed-person-mike",
			"seed-person-pat",
		]);
		expect(tagged[0].tags).toEqual([{ id, name: "Newcomers" }]);
		expect((await listTags(admin))[0].count).toBe(3);

		await _untagPeople(editorLeader, {
			tagId: id,
			personIds: ["seed-person-pat"],
		});
		expect(await listTagsForPerson(admin, "seed-person-pat")).toEqual([]);
	});

	it("leaders with only People: view can see tags but not apply them", async () => {
		const { id } = await _createTag(admin, { name: "Choir" });
		await expect(
			_tagPeople(viewerLeader, { tagId: id, personIds: ["seed-person-pat"] }),
		).rejects.toThrow(ForbiddenError);
		expect(await listTags(viewerLeader)).toHaveLength(1);
	});

	it("archived tags can't be applied", async () => {
		const { id } = await _createTag(admin, { name: "Old" });
		await _setTagActive(admin, { tagId: id, isActive: false });
		await expect(
			_tagPeople(admin, { tagId: id, personIds: ["seed-person-pat"] }),
		).rejects.toThrow(NotFoundError);
	});
});

describe("children", () => {
	beforeEach(async () => {
		await db.person.update({
			where: { id: "seed-person-ellie" },
			data: { birthdate: new Date("2015-03-01T00:00:00Z") },
		});
	});

	it("a leader's bulk selection skips children; their counts leave children out", async () => {
		const { id } = await _createTag(admin, { name: "Summer camp" });
		const res = await _tagPeople(
			editorLeader,
			{ tagId: id, personIds: ["seed-person-ellie", "seed-person-pat"] },
			{ today },
		);
		expect(res.changed).toBe(1);
		expect(await listTagsForPerson(admin, "seed-person-ellie")).toEqual([]);

		await _tagPeople(admin, { tagId: id, personIds: ["seed-person-ellie"] });
		expect((await listTags(admin, { today }))[0].count).toBe(2);
		expect((await listTags(editorLeader, { today }))[0].count).toBe(1);
		const leaderList = await listPeople(editorLeader, { tagId: id, today });
		expect(leaderList.map((p) => p.id)).toEqual(["seed-person-pat"]);
	});
});
