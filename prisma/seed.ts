// CLI wrapper around prisma/seed-fixtures.ts. This is the DEV seed entrypoint
// (`pnpm db:seed`). Includes full sample data: users, persons, household,
// service plan with items and assignments.
//
// For PRODUCTION seeding (config data only — campuses, ministries, team
// positions), use `pnpm db:seed:prod` → prisma/seed-prod.ts.

import { PrismaClient } from "@prisma/client";
import { fromZonedTime } from "date-fns-tz";
import { seedDatabase } from "./seed-fixtures";

async function main(): Promise<void> {
	const db = new PrismaClient();
	try {
		const { startsAt } = await seedDatabase(db);
		await seedSampleCalendar(db);

		console.log("Seed complete:");
		console.log("  Campuses:       2 (Main default, North)");
		console.log("  Ministries:     3 (Worship, Kids, Youth)");
		console.log("  Team Positions: 4 (all default-owned by Worship)");
		console.log("  Users:          3 (admin, planner, member)");
		console.log("  Persons:        8 (3 linked, 5 unlinked)");
		console.log("  Household:      1 (The Thompson Family)");
		if (startsAt) {
			console.log(
				`  Service:        1 plan + 3 items + 2 assignments at ${startsAt.toISOString()}`,
			);
		}
	} finally {
		await db.$disconnect();
	}
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});

// Dev only: a sample month (January 2027) so the calendar and its share
// images have something to show. Fixed dates → deterministic.
async function seedSampleCalendar(db: PrismaClient): Promise<void> {
	const campus = await db.campus.findFirst({ where: { isDefault: true } });
	const admin = await db.user.findUnique({ where: { id: "seed-user-admin" } });
	if (!campus || !admin) return;
	const tz = campus.timezone;
	const at = (local: string) => fromZonedTime(local, tz);
	const samples = [
		...[3, 10, 17, 24, 31].map((d) => ({
			id: `seed-sample-sunday-${d}`,
			name: "Sunday Service",
			calendarId: "seed-calendar-services",
			allDay: false,
			startsAt: at(`2027-01-${String(d).padStart(2, "0")}T10:00`),
			endsAt: at(`2027-01-${String(d).padStart(2, "0")}T11:30`),
		})),
		{
			id: "seed-sample-fasting",
			name: "21 Days of Prayer & Fasting",
			calendarId: "seed-calendar-church",
			allDay: true,
			startsAt: at("2027-01-03T00:00"),
			endsAt: at("2027-01-25T00:00"),
		},
		{
			id: "seed-sample-breakfast",
			name: "Contend Men's Breakfast",
			calendarId: "seed-calendar-ministries",
			allDay: false,
			startsAt: at("2027-01-16T09:00"),
			endsAt: at("2027-01-16T10:30"),
		},
		{
			id: "seed-sample-groups",
			name: "Winter Small Groups Kick Off",
			calendarId: "seed-calendar-ministries",
			allDay: false,
			startsAt: at("2027-01-17T17:00"),
			endsAt: at("2027-01-17T18:30"),
		},
		{
			id: "seed-sample-christmas-eve",
			name: "Christmas Eve Candlelight",
			calendarId: "seed-calendar-services",
			allDay: false,
			startsAt: at("2026-12-24T18:00"),
			endsAt: at("2026-12-24T19:00"),
		},
		{
			id: "seed-sample-serve-night",
			name: "Serve Team Night",
			calendarId: "seed-calendar-church",
			allDay: false,
			startsAt: at("2026-12-15T18:30"),
			endsAt: at("2026-12-15T20:00"),
		},
	];
	for (const e of samples) {
		await db.event.upsert({
			where: { id: e.id },
			update: {},
			create: {
				...e,
				eventType: "gathering",
				campusId: campus.id,
				createdByUserId: admin.id,
			},
		});
	}
}
