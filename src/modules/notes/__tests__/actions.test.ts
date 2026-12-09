import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppRole, AppUser } from "@/lib/auth/get-current-user";
import { noteLevels } from "../access";
import { _addPersonNote } from "../actions";

function user(role: AppRole, grants?: AppUser["grants"]): AppUser {
	return {
		id: `u-${role}`,
		clerkId: null,
		role,
		firstName: "T",
		lastName: role,
		email: "t@t",
		campusId: "c",
		personId: `p-${role}`,
		grants,
	};
}

describe("noteLevels", () => {
	it("admin and staff see both levels", () => {
		expect(noteLevels(user("admin"))).toEqual(["staff", "leaders"]);
		expect(noteLevels(user("staff"))).toEqual(["staff", "leaders"]);
	});
	it("leader with People: manage sees leader notes only", () => {
		expect(noteLevels(user("leader", { people: "manage" }))).toEqual([
			"leaders",
		]);
	});
	it("everyone else sees none", () => {
		for (const u of [
			user("planner"),
			user("leader", { people: "edit" }),
			user("volunteer", { people: "manage" }),
			user("member"),
		]) {
			expect(noteLevels(u)).toEqual([]);
		}
	});
});

describe("_addPersonNote — before any database work", () => {
	it("a leader can't write a staff-only note", async () => {
		await expect(
			_addPersonNote(user("leader", { people: "manage" }), {
				personId: "x",
				visibility: "staff",
				body: "hi",
			}),
		).rejects.toThrow(ForbiddenError);
	});
	it("members and planners can't write notes", async () => {
		for (const u of [user("member"), user("planner")]) {
			await expect(
				_addPersonNote(u, { personId: "x", visibility: "leaders", body: "hi" }),
			).rejects.toThrow(ForbiddenError);
		}
	});
	it("rejects an empty note", async () => {
		await expect(
			_addPersonNote(user("admin"), {
				personId: "x",
				visibility: "staff",
				body: "   ",
			}),
		).rejects.toThrow(ZodError);
	});
});
