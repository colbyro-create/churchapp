// Saved lists against a real database: rules, owners, children.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createTag, _tagPeople } from "@/modules/tags/actions";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _createList, _deleteList, _updateList } from "../actions";
import { getSavedList, listSavedLists, runListRules } from "../queries";
import { EMPTY_RULES } from "../rules";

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
const leader: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "leader",
	personId: "seed-person-planner",
	grants: { people: "edit" },
};
const viewer: AppUser = {
	...base,
	id: "seed-user-member",
	role: "volunteer",
	personId: "seed-person-member",
	grants: { people: "view" },
};
const member: AppUser = { ...viewer, role: "member", grants: {} };
const today = new Date("2026-12-10T12:00:00Z");

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();

describe("rules", () => {
	it("tags, birthday month and email rules combine", async () => {
		const { id: tag } = await _createTag(admin, { name: "Choir" });
		await _tagPeople(admin, {
			tagId: tag,
			personIds: ["seed-person-pat", "seed-person-mike"],
		});
		await db.person.update({
			where: { id: "seed-person-pat" },
			data: { birthdate: new Date("1990-04-15T00:00:00Z") },
		});
		const res = await runListRules(
			admin,
			{ ...EMPTY_RULES, tagsAll: [tag], birthdayMonth: 4 },
			{ today },
		);
		expect(ids(res.rows)).toEqual(["seed-person-pat"]);

		const notChoir = await runListRules(
			admin,
			{ ...EMPTY_RULES, tagsNone: [tag], hasEmail: "yes" },
			{ today },
		);
		expect(notChoir.rows.some((r) => r.id === "seed-person-pat")).toBe(false);
		expect(notChoir.total).toBe(notChoir.rows.length);
	});

	it("children never show up for viewers who can't see them", async () => {
		await db.person.update({
			where: { id: "seed-person-ellie" },
			data: { birthdate: new Date("2015-03-01T00:00:00Z") },
		});
		const rules = { ...EMPTY_RULES, ageGroup: "children" as const };
		expect(ids((await runListRules(admin, rules, { today })).rows)).toEqual([
			"seed-person-ellie",
		]);
		expect((await runListRules(leader, rules, { today })).total).toBe(0);
	});

	it("members can't run lists", async () => {
		await expect(runListRules(member, EMPTY_RULES)).rejects.toThrow(
			ForbiddenError,
		);
	});
});

describe("owners", () => {
	it("a leader makes a list that others can open but only they (or admin) can change", async () => {
		const { id } = await _createList(leader, {
			name: "Everyone with email",
			rules: { ...EMPTY_RULES, hasEmail: "yes" },
		});
		const seen = await listSavedLists(viewer, { today });
		expect(seen).toMatchObject([{ id, name: "Everyone with email" }]);
		expect(seen[0].canEdit).toBe(false);
		expect(seen[0].count).toBeGreaterThan(0);

		await expect(
			_updateList(viewer, { listId: id, name: "Mine", rules: EMPTY_RULES }),
		).rejects.toThrow(ForbiddenError);
		await _updateList(leader, {
			listId: id,
			name: "Renamed",
			rules: EMPTY_RULES,
		});
		expect((await getSavedList(admin, id))?.name).toBe("Renamed");

		await _deleteList(admin, { listId: id });
		expect(await getSavedList(leader, id)).toBeNull();
		expect(
			await db.auditLog.count({
				where: { entityType: "SavedList", entityId: id },
			}),
		).toBe(3);
	});

	it("volunteers can't make lists", async () => {
		await expect(
			_createList(viewer, { name: "x", rules: EMPTY_RULES }),
		).rejects.toThrow(ForbiddenError);
	});
});
