// CSV export against a real database: admin only, children off by default,
// lists, audit.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import { _createList } from "@/modules/lists/actions";
import { EMPTY_RULES } from "@/modules/lists/rules";
import { parseCsv } from "@/modules/people-import/csv";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { _exportPeople } from "../actions";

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
const staff: AppUser = {
	...base,
	id: "seed-user-planner",
	role: "staff",
	personId: "seed-person-planner",
};
const today = new Date("2026-12-10T12:00:00Z");

beforeEach(async () => {
	await resetTestDb();
	await db.person.update({
		where: { id: "seed-person-ellie" },
		data: { birthdate: new Date("2015-03-01T00:00:00Z") },
	});
});
afterAll(disconnectTestDb);

function ids(csv: string): string[] {
	const rows = parseCsv(csv);
	const col = rows[0].indexOf("Heart City ID");
	return rows.slice(1).map((r) => r[col]);
}

describe("export", () => {
	it("admin only — staff can't export", async () => {
		await expect(_exportPeople(staff, {})).rejects.toThrow(ForbiddenError);
	});

	it("leaves children out unless asked, and logs both", async () => {
		const without = await _exportPeople(admin, {}, { today });
		expect(ids(without.csv)).not.toContain("seed-person-ellie");
		const total = await db.person.count({ where: { deletedAt: null } });
		expect(without.count).toBe(total - 1);

		const withKids = await _exportPeople(
			admin,
			{ includeChildren: true },
			{ today },
		);
		expect(ids(withKids.csv)).toContain("seed-person-ellie");

		const logs = await db.auditLog.findMany({
			where: { action: "people.exported" },
			orderBy: { createdAt: "asc" },
		});
		expect(
			logs.map(
				(l) => (l.metadata as { includeChildren: boolean }).includeChildren,
			),
		).toEqual([false, true]);
	});

	it("exports just a saved list", async () => {
		const status = await db.membershipStatus.findFirstOrThrow({
			where: { name: "Member" },
		});
		await db.person.update({
			where: { id: "seed-person-pat" },
			data: { membershipStatusId: status.id },
		});
		const { id } = await _createList(admin, {
			name: "Members",
			rules: { ...EMPTY_RULES, statusIds: [status.id] },
		});
		const res = await _exportPeople(admin, { listId: id }, { today });
		expect(ids(res.csv)).toContain("seed-person-pat");
		expect(res.filename).toMatch(/^heart-city-members-2026-12-10\.csv$/);
		const all = await db.person.count({
			where: { deletedAt: null, membershipStatusId: status.id },
		});
		expect(res.count).toBe(all);
	});

	it("can leave tags out", async () => {
		const res = await _exportPeople(admin, { includeTags: false }, { today });
		expect(parseCsv(res.csv)[0]).not.toContain("Tags");
	});
});
