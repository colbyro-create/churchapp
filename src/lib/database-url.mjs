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
// Rules:
//   • DIRECT_URL points at Supabase's pooler on port 5432
//       → use the same URL on port 6543 with pgbouncer=true&connection_limit=1.
//   • Otherwise (local dev/test, or any non-Supabase setup)
//       → use DATABASE_URL unchanged.
//
// Never logs or returns anything about the password.

const SUPABASE_POOLER_SUFFIX = ".pooler.supabase.com";

/**
 * @param {{ [key: string]: string | undefined }} env  usually process.env
 * @returns {string | undefined}
 */
export function resolveDatabaseUrl(env) {
	const direct = env.DIRECT_URL?.trim();
	if (direct) {
		const url = URL.canParse(direct) ? new URL(direct) : undefined;
		if (
			url?.hostname.endsWith(SUPABASE_POOLER_SUFFIX) &&
			(url.port === "5432" || url.port === "")
		) {
			url.port = "6543";
			url.searchParams.set("pgbouncer", "true");
			url.searchParams.set("connection_limit", "1");
			return url.toString();
		}
	}
	return env.DATABASE_URL;
}
