// Build entry point (`pnpm build`), used locally and by Vercel.
//
// On Vercel *production* builds only, it also applies pending database
// migrations and the idempotent config seed to Supabase before building.
// Preview builds (pull requests) never touch the database, so an unmerged
// branch can't change production data.
//
// If a migration fails, the build fails and Vercel keeps serving the previous
// deployment.

import { execSync } from "node:child_process";
import {
	describeDatabaseUrl,
	resolveDatabaseUrl,
} from "../src/lib/database-url.mjs";

function run(cmd) {
	console.log(`\n$ ${cmd}`);
	execSync(cmd, { stdio: "inherit" });
}

run("prisma generate");

if (process.env.VERCEL_ENV === "production") {
	if (!process.env.DIRECT_URL) {
		console.error(
			"DIRECT_URL is not set. Add Supabase's session-pooler connection string in Vercel → Settings → Environment Variables.",
		);
		process.exit(1);
	}
	// Child processes (migrate, seed) read DATABASE_URL from the environment;
	// give them the same derived runtime URL the app uses.
	console.log(`\nDatabase connection: ${describeDatabaseUrl(process.env)}`);
	const runtimeUrl = resolveDatabaseUrl(process.env);
	if (runtimeUrl) process.env.DATABASE_URL = runtimeUrl;
	run("prisma migrate deploy");
	run("tsx prisma/seed-prod.ts");
} else {
	console.log(
		`\nSkipping migrations + seed (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}).`,
	);
}

run("next build");
