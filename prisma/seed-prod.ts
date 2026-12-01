// CLI wrapper for PROD seeding. Seeds only config data:
//   • Campus (one: Heart City Church — single location, docs/07 D5)
//   • Ministries (Worship, Kids, Youth)
//   • Team Positions (Worship Leader, Vocalist, Guitarist, Sound Tech)
//
// Skips:
//   • Dev users (admin@dev.local, planner@dev.local, member@dev.local)
//   • Sample Person / Household rows
//   • Sample service plan + items + assignments
//
// Idempotent (upsert semantics). Runs automatically on every Vercel production
// build after `prisma migrate deploy` (scripts/vercel-build.mjs).
//
// After this runs, bootstrap the first admin via SQL:
//   UPDATE users SET role='admin' WHERE email='your-email@example.com';
// (The users row will exist after the admin signs up — lazy sync creates it
// on first request.)

import { PrismaClient } from "@prisma/client";
import { seedDatabase } from "./seed-fixtures";

async function main(): Promise<void> {
	const db = new PrismaClient();
	try {
		await seedDatabase(db, { includeDevFixtures: false });

		console.log("Production seed complete:");
		console.log("  Campus:         1 (Heart City Church)");
		console.log("  Ministries:     3 (Worship, Kids, Youth)");
		console.log("  Team Positions: 4 (all default-owned by Worship)");
		console.log("");
		console.log("Next: sign up at your deployed URL, then");
		console.log("promote yourself to admin with:");
		console.log("  UPDATE users SET role='admin' WHERE email='<you>';");
	} finally {
		await db.$disconnect();
	}
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
