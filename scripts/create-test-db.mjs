// Idempotent test-DB bootstrap. Runs `CREATE DATABASE churchapp_test` inside
// the local docker Postgres container; swallows the "already exists" error so
// re-runs are safe. Called by `pnpm test:db:init`.
//
// Why this exists: the docker-compose.yml creates `churchapp_dev` via
// POSTGRES_DB, but the test DB has to be made separately. Running CREATE
// DATABASE via the Prisma CLI isn't an option (it connects to a specific
// database and can't create peer databases).

import { execSync } from "node:child_process";

const CONTAINER = "churchapp-postgres";
const USER = "churchapp";
const TEST_DB = "churchapp_test";

try {
	execSync(
		`docker exec ${CONTAINER} psql -U ${USER} -d postgres -c "CREATE DATABASE ${TEST_DB}"`,
		{ stdio: "pipe" },
	);
	console.log(`Test DB "${TEST_DB}" created.`);
} catch (err) {
	const stderr =
		(err.stderr?.toString() ?? "") + (err.stdout?.toString() ?? "");
	if (stderr.includes("already exists")) {
		console.log(`Test DB "${TEST_DB}" already exists — OK.`);
		process.exit(0);
	}
	console.error("Failed to create test DB:");
	console.error(stderr || err.message);
	process.exit(1);
}
