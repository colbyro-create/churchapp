// Private notes against a real database: who sees what, view logging,
// children, and removal rules.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _addPersonNote, _deletePersonNote } from "../actions";
import { listPersonNotes } from "../queries";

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
// Real user rows (audit + author FKs), acting with other roles.
const staff: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "staff",
	personId: "seed-person-planner",
};
const leader: AppUser = {
	...base,
	id: "seed-user-member",
	role: "leader",
	personId: "seed-person-member",
	grants: { people: "manage" },
};
const today = new Date("2026-12-10T12:00:00Z");

beforeEach(resetTestDb);
afterAll(disconnectTestDb);

describe("visibility", () => {
	it("staff-only notes are hidden from leaders; leader notes are shared", async () => {
		await _addPersonNote(staff, {
			personId: "seed-person-pat",
			visibility: "staff",
			body: "Hospital visit.",
		});
		await _addPersonNote(leader, {
			personId: "seed-person-pat",
			visibility: "leaders",
			body: "Interested in serving.",
		});

		const forStaff = await listPersonNotes(staff, "seed-person-pat", { today });
		expect(forStaff?.notes.map((n) => n.body).sort()).toEqual([
			"Hospital visit.",
			"Interested in serving.",
		]);

		const forLeader = await listPersonNotes(leader, "seed-person-pat", {
			today,
		});
		expect(forLeader?.notes.map((n) => n.body)).toEqual([
			"Interested in serving.",
		]);
		expect(forLeader?.levels).toEqual(["leaders"]);
	});

	it("leaders without People: manage get nothing", async () => {
		const weak = { ...leader, grants: { people: "edit" as const } };
		expect(
			await listPersonNotes(weak, "seed-person-pat", { today }),
		).toBeNull();
	});

	it("a person never sees notes on their own profile, and can't write one", async () => {
		expect(
			await listPersonNotes(admin, "seed-person-admin", { today }),
		).toBeNull();
		await expect(
			_addPersonNote(admin, {
				personId: "seed-person-admin",
				visibility: "staff",
				body: "x",
			}),
		).rejects.toThrow(ForbiddenError);
	});
});

describe("view logging", () => {
	it("every time notes are shown, a view is recorded (without the note text)", async () => {
		await _addPersonNote(staff, {
			personId: "seed-person-pat",
			visibility: "staff",
			body: "Private.",
		});
		await listPersonNotes(admin, "seed-person-pat", { today });
		await listPersonNotes(staff, "seed-person-pat", { today });
		const views = await db.auditLog.findMany({
			where: { action: "person_notes.viewed", entityId: "seed-person-pat" },
			orderBy: { createdAt: "asc" },
		});
		expect(views.map((v) => v.actorUserId)).toEqual([
			"seed-user-admin",
			"seed-user-planner",
		]);
		expect(views[0]?.metadata).toEqual({ count: 1 });
		const created = await db.auditLog.findFirst({
			where: { action: "person_note.created" },
		});
		expect(JSON.stringify(created?.metadata)).not.toContain("Private.");
	});
});

describe("children", () => {
	beforeEach(async () => {
		await db.person.update({
			where: { id: "seed-person-ellie" },
			data: { birthdate: new Date("2015-03-01T00:00:00Z") },
		});
	});
	it("leaders can't read or write notes about a child", async () => {
		expect(
			await listPersonNotes(leader, "seed-person-ellie", { today }),
		).toBeNull();
		await expect(
			_addPersonNote(
				leader,
				{ personId: "seed-person-ellie", visibility: "leaders", body: "x" },
				{ today },
			),
		).rejects.toThrow(NotFoundError);
	});
	it("staff can", async () => {
		await _addPersonNote(
			staff,
			{
				personId: "seed-person-ellie",
				visibility: "staff",
				body: "Allergy follow-up.",
			},
			{ today },
		);
		expect(
			(await listPersonNotes(staff, "seed-person-ellie", { today }))?.notes,
		).toHaveLength(1);
	});
});

describe("removing", () => {
	it("authors remove their own; others can't; admins can remove any", async () => {
		const { id: mine } = await _addPersonNote(leader, {
			personId: "seed-person-pat",
			visibility: "leaders",
			body: "a",
		});
		const { id: staffs } = await _addPersonNote(staff, {
			personId: "seed-person-pat",
			visibility: "leaders",
			body: "b",
		});

		await expect(_deletePersonNote(leader, { noteId: staffs })).rejects.toThrow(
			ForbiddenError,
		);
		await _deletePersonNote(leader, { noteId: mine });
		await _deletePersonNote(admin, { noteId: staffs });

		expect(
			(await listPersonNotes(admin, "seed-person-pat", { today }))?.notes,
		).toHaveLength(0);
		const row = await db.personNote.findUniqueOrThrow({
			where: { id: staffs },
		});
		expect(row.deletedByUserId).toBe("seed-user-admin");
	});

	it("an author who loses access can't remove their old note", async () => {
		const { id } = await _addPersonNote(leader, {
			personId: "seed-person-pat",
			visibility: "leaders",
			body: "a",
		});
		const demoted = { ...leader, grants: {} };
		await expect(_deletePersonNote(demoted, { noteId: id })).rejects.toThrow(
			ForbiddenError,
		);
	});
});
