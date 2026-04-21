// CLI wrapper for PROD seeding. Seeds only config data:
//   • Campuses (Main default, North)
//   • Ministries (Worship, Kids, Youth)
//   • Team Positions (Worship Leader, Vocalist, Guitarist, Sound Tech)
//
// Skips:
//   • Dev users (admin@dev.local, planner@dev.local, member@dev.local)
//   • Sample Person / Household rows
//   • Sample service plan + items + assignments
//
// Idempotent — run against a fresh Neon DB once after `prisma migrate deploy`.
// Re-running is safe (upsert semantics) but also unnecessary.
//
// After this runs, bootstrap the first admin via SQL:
//   UPDATE users SET role='admin' WHERE email='your-email@example.com';
// (The users row will exist after the admin signs up via Clerk — lazy sync
// creates it on first request.)

import { PrismaClient } from "@prisma/client";
import { seedDatabase } from "./seed-fixtures";

async function main(): Promise<void> {
	const db = new PrismaClient();
	try {
		await seedDatabase(db, { includeDevFixtures: false });

		console.log("Production seed complete:");
		console.log("  Campuses:       2 (Main default, North)");
		console.log("  Ministries:     3 (Worship, Kids, Youth)");
		console.log("  Team Positions: 4 (all default-owned by Worship)");
		console.log("");
		console.log("Next: sign up via Clerk at your deployed URL, then");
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
