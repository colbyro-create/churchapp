import { describe, expect, it } from "vitest";
import { describeDatabaseUrl, resolveDatabaseUrl } from "./database-url.mjs";

const SESSION =
	"postgresql://postgres.abcdefgh:s3cretPass@aws-0-us-east-1.pooler.supabase.com:5432/postgres";

describe("resolveDatabaseUrl", () => {
	it("derives the transaction-pooler URL from a Supabase session-pooler DIRECT_URL", () => {
		expect(resolveDatabaseUrl({ DIRECT_URL: SESSION })).toBe(
			"postgresql://postgres.abcdefgh:s3cretPass@aws-0-us-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1",
		);
	});

	it("ignores a broken DATABASE_URL when DIRECT_URL is a Supabase pooler", () => {
		const out = resolveDatabaseUrl({
			DIRECT_URL: SESSION,
			DATABASE_URL: "postgresql://x@y:6543/postgres oops",
		});
		expect(out).toContain(":6543/postgres?pgbouncer=true");
		expect(out).not.toContain(" ");
	});

	it("tolerates surrounding whitespace in DIRECT_URL", () => {
		expect(resolveDatabaseUrl({ DIRECT_URL: ` ${SESSION}\n` })).toContain(
			":6543/postgres?",
		);
	});

	it("keeps any existing query params", () => {
		expect(
			resolveDatabaseUrl({ DIRECT_URL: `${SESSION}?sslmode=require` }),
		).toBe(
			"postgresql://postgres.abcdefgh:s3cretPass@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true&connection_limit=1",
		);
	});

	it("uses DATABASE_URL unchanged for local / non-Supabase setups", () => {
		const local =
			"postgresql://churchapp:churchapp@localhost:5432/churchapp_dev";
		expect(resolveDatabaseUrl({ DATABASE_URL: local, DIRECT_URL: local })).toBe(
			local,
		);
		expect(resolveDatabaseUrl({ DATABASE_URL: local })).toBe(local);
	});

	it("falls back to DATABASE_URL when DIRECT_URL is not a valid URL", () => {
		expect(
			resolveDatabaseUrl({
				DATABASE_URL: "postgresql://a@b/c",
				DIRECT_URL: "nope",
			}),
		).toBe("postgresql://a@b/c");
	});

	const DIRECT_DB =
		"postgresql://postgres:s3cretPass@db.abcdefgh.supabase.co:5432/postgres";

	it("falls back to DIRECT_URL when DATABASE_URL contains a space (non-pooler DIRECT_URL)", () => {
		expect(
			resolveDatabaseUrl({
				DIRECT_URL: DIRECT_DB,
				DATABASE_URL: `postgresql://x@y:6543/postgres ${DIRECT_DB}`,
			}),
		).toBe(DIRECT_DB);
	});

	it("prefers a clean DATABASE_URL over a non-pooler DIRECT_URL", () => {
		const pooled =
			"postgresql://postgres.abcdefgh:p@aws-0-us-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true";
		expect(
			resolveDatabaseUrl({ DIRECT_URL: DIRECT_DB, DATABASE_URL: pooled }),
		).toBe(pooled);
	});

	it("trims a clean DATABASE_URL", () => {
		expect(resolveDatabaseUrl({ DATABASE_URL: " postgresql://a@b/c\n" })).toBe(
			"postgresql://a@b/c",
		);
	});

	it("describes the choice without the password", () => {
		const text = describeDatabaseUrl({
			DIRECT_URL: DIRECT_DB,
			DATABASE_URL: "broken value",
		});
		expect(text).toBe("DIRECT_URL → db.abcdefgh.supabase.co:5432");
		expect(text).not.toContain("s3cret");
		expect(describeDatabaseUrl({ DIRECT_URL: SESSION })).toBe(
			"derived-from-DIRECT_URL → aws-0-us-east-1.pooler.supabase.com:6543",
		);
	});
});
