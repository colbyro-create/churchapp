// Guards docs/07 § 3.3: every table in the public schema has Row Level
// Security enabled. If this fails after adding a model, add
//   ALTER TABLE "<table>" ENABLE ROW LEVEL SECURITY;
// to that model's migration.

import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";

afterAll(async () => {
	await db.$disconnect();
});

describe("row level security", () => {
	it("is enabled on every table in the public schema", async () => {
		const rows = await db.$queryRaw<{ relname: string; rls: boolean }[]>`
			SELECT c.relname, c.relrowsecurity AS rls
			FROM pg_class c
			JOIN pg_namespace n ON n.oid = c.relnamespace
			WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
			ORDER BY c.relname
		`;

		// Sanity: we're actually looking at the migrated schema.
		expect(rows.map((r) => r.relname)).toContain("people");

		const missing = rows.filter((r) => !r.rls).map((r) => r.relname);
		expect(missing).toEqual([]);
	});
});
