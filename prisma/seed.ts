// CLI wrapper around prisma/seed-fixtures.ts. This file is what
// `pnpm db:seed` runs; the reusable fixtures live alongside so
// integration tests can call `seedDatabase(db)` directly.

import { PrismaClient } from "@prisma/client";
import { seedDatabase } from "./seed-fixtures";

async function main(): Promise<void> {
	const db = new PrismaClient();
	try {
		const { startsAt } = await seedDatabase(db);

		console.log("Seed complete:");
		console.log("  Campuses:       2 (Main default, North)");
		console.log("  Ministries:     3 (Worship, Kids, Youth)");
		console.log("  Team Positions: 4 (all default-owned by Worship)");
		console.log("  Users:          3 (admin, planner, member)");
		console.log("  Persons:        8 (3 linked, 5 unlinked)");
		console.log("  Household:      1 (The Thompson Family)");
		console.log(
			`  Service:        1 plan + 3 items + 2 assignments at ${startsAt.toISOString()}`,
		);
	} finally {
		await db.$disconnect();
	}
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
