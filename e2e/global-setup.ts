// Playwright global setup. Runs once before all tests.
//
// Truncates the test DB and reseeds it so every run starts from the
// deterministic fixtures in prisma/seed-fixtures.ts. Uses its own
// PrismaClient so we don't pollute the app's db singleton — the webServer
// that follows creates its own client inside the dev process.

import { PrismaClient } from "@prisma/client";
import { seedDatabase } from "../prisma/seed-fixtures";

const TABLES = [
	"audit_log",
	"service_plan_assignments",
	"service_plan_items",
	"service_plans",
	"events",
	"song_attachments",
	"songs",
	"team_positions",
	"ministries",
	"people",
	"households",
	"users",
	"campuses",
];

export default async function globalSetup(): Promise<void> {
	if (!process.env.DATABASE_URL?.includes("churchapp_test")) {
		throw new Error(
			"Playwright global setup: DATABASE_URL must target churchapp_test. " +
				"Use `pnpm test:e2e` (which loads .env.test.local) rather than running playwright directly.",
		);
	}

	const db = new PrismaClient();
	try {
		const list = TABLES.map((t) => `"${t}"`).join(", ");
		await db.$executeRawUnsafe(
			`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`,
		);
		await seedDatabase(db);
		console.log("[playwright] test DB seeded.");
	} finally {
		await db.$disconnect();
	}
}
