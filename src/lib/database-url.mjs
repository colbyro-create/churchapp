// Resolves the runtime database URL. Plain ESM (not TS) so the build script
// (scripts/vercel-build.mjs, run with plain `node`) and the app share it.
//
// Why: Supabase's session pooler (DIRECT_URL, port 5432) and transaction
// pooler (runtime, port 6543) use the SAME host, user and password — only the
// port and the pgbouncer flags differ. Deriving the runtime URL from
// DIRECT_URL means there is one connection string to get right in Vercel, not
// two. (A stray space pasted into DATABASE_URL broke the first Supabase
// deploy; this removes that whole class of mistake.)
//
// Rules, in order:
//   1. DIRECT_URL points at Supabase's pooler on port 5432
//        → same URL on port 6543 with pgbouncer=true&connection_limit=1.
//   2. DATABASE_URL is a clean URL (parses, no whitespace) → use it.
//   3. DATABASE_URL is broken but DIRECT_URL is a clean URL → use DIRECT_URL
//        (it is what migrations use, so it is known to connect).
//   4. Otherwise → DATABASE_URL as-is (Prisma reports the problem).
//
// Never logs or returns anything about the password.

const SUPABASE_POOLER_SUFFIX = ".pooler.supabase.com";

/** @param {string | undefined} value */
function cleanUrl(value) {
	const v = value?.trim();
	if (!v || /\s/.test(v) || !URL.canParse(v)) return undefined;
	return new URL(v);
}

/**
 * @param {{ [key: string]: string | undefined }} env  usually process.env
 * @returns {{ url: string | undefined; source: "derived-from-DIRECT_URL" | "DATABASE_URL" | "DIRECT_URL" | "DATABASE_URL (invalid)" }}
 */
export function resolveDatabaseUrlWithSource(env) {
	const direct = cleanUrl(env.DIRECT_URL);
	if (
		direct?.hostname.endsWith(SUPABASE_POOLER_SUFFIX) &&
		(direct.port === "5432" || direct.port === "")
	) {
		direct.port = "6543";
		direct.searchParams.set("pgbouncer", "true");
		direct.searchParams.set("connection_limit", "1");
		return { url: direct.toString(), source: "derived-from-DIRECT_URL" };
	}
	const database = cleanUrl(env.DATABASE_URL);
	if (database)
		return { url: env.DATABASE_URL?.trim(), source: "DATABASE_URL" };
	if (direct) return { url: env.DIRECT_URL?.trim(), source: "DIRECT_URL" };
	return { url: env.DATABASE_URL, source: "DATABASE_URL (invalid)" };
}

/**
 * @param {{ [key: string]: string | undefined }} env  usually process.env
 * @returns {string | undefined}
 */
export function resolveDatabaseUrl(env) {
	return resolveDatabaseUrlWithSource(env).url;
}

/**
 * Password-free description for build logs, e.g.
 * "DIRECT_URL → db.abcd.supabase.co:5432".
 * @param {{ [key: string]: string | undefined }} env
 */
export function describeDatabaseUrl(env) {
	const { url, source } = resolveDatabaseUrlWithSource(env);
	const parsed = cleanUrl(url);
	return parsed
		? `${source} → ${parsed.hostname}:${parsed.port || "5432"}`
		: `${source} → (not a valid URL)`;
}
