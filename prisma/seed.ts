// Deterministic dev seed.
//
// Invariants (see docs/06-delivery-plan.md § Seed fixtures):
//   • Idempotent — run twice, same state.
//   • Deterministic — no Faker, no randomness.
//   • Explicit IDs (`seed-*` prefix) so tests and manual debugging can find
//     rows by known keys.
//
// The one calculated value is the service `startsAt`: the next upcoming
// Sunday at 10:00 AM campus-local. Re-running on a later day pushes the event
// forward. Within the same day, output is identical.

import {
	AssignmentStatus,
	EventType,
	PlanItemType,
	PlanStatus,
	PrismaClient,
	Role,
} from "@prisma/client";

const db = new PrismaClient();

// Chicago = UTC-6 (CDT, summer) or UTC-5 (CST, winter). We accept a small
// seasonal drift of the stored UTC time; any display code will re-render in
// the campus tz. Picking 15:00 UTC yields 10:00 AM during CDT (most of the
// year). If the seed runs in winter, the service displays as 9:00 AM. Good
// enough for dev; production uses proper tz math at write time.
const SUNDAY_DOW = 0;
const SERVICE_HOUR_UTC = 15;

function nextSundayAt10Chicago(now: Date = new Date()): Date {
	const dow = now.getUTCDay();
	const daysUntil = dow === SUNDAY_DOW ? 7 : (7 - dow + SUNDAY_DOW) % 7 || 7;
	const sunday = new Date(now);
	sunday.setUTCDate(now.getUTCDate() + daysUntil);
	sunday.setUTCHours(SERVICE_HOUR_UTC, 0, 0, 0);
	return sunday;
}

async function main() {
	// ─── Campuses ────────────────────────────────────────────────────────────
	const mainCampus = await db.campus.upsert({
		where: { slug: "main" },
		update: {},
		create: {
			id: "seed-campus-main",
			slug: "main",
			name: "Main Campus",
			timezone: "America/Chicago",
			isDefault: true,
		},
	});

	await db.campus.upsert({
		where: { slug: "north" },
		update: {},
		create: {
			id: "seed-campus-north",
			slug: "north",
			name: "North Campus",
			timezone: "America/Chicago",
			isDefault: false,
		},
	});

	// ─── Ministries ──────────────────────────────────────────────────────────
	const worship = await db.ministry.upsert({
		where: { slug: "worship" },
		update: {},
		create: {
			id: "seed-ministry-worship",
			slug: "worship",
			name: "Worship",
			description: "Music, tech, and arts for Sunday services.",
		},
	});

	await db.ministry.upsert({
		where: { slug: "kids" },
		update: {},
		create: {
			id: "seed-ministry-kids",
			slug: "kids",
			name: "Kids",
			description: "Children's ministry — nursery through 5th grade.",
		},
	});

	await db.ministry.upsert({
		where: { slug: "youth" },
		update: {},
		create: {
			id: "seed-ministry-youth",
			slug: "youth",
			name: "Youth",
			description: "Middle school and high school students.",
		},
	});

	// ─── Team Positions ─────────────────────────────────────────────────────
	const positionSpecs = [
		{ slug: "worship-leader", name: "Worship Leader" },
		{ slug: "vocalist", name: "Vocalist" },
		{ slug: "guitarist", name: "Guitarist" },
		{ slug: "sound-tech", name: "Sound Tech" },
	];

	const positions: Record<string, { id: string }> = {};
	for (const p of positionSpecs) {
		positions[p.slug] = await db.teamPosition.upsert({
			where: { slug: p.slug },
			update: {},
			create: {
				id: `seed-position-${p.slug}`,
				slug: p.slug,
				name: p.name,
				defaultMinistryId: worship.id,
			},
		});
	}

	// ─── Users ──────────────────────────────────────────────────────────────
	const adminUser = await db.user.upsert({
		where: { email: "admin@dev.local" },
		update: {},
		create: {
			id: "seed-user-admin",
			email: "admin@dev.local",
			firstName: "Dev",
			lastName: "Admin",
			role: Role.admin,
			campusId: mainCampus.id,
		},
	});

	const plannerUser = await db.user.upsert({
		where: { email: "planner@dev.local" },
		update: {},
		create: {
			id: "seed-user-planner",
			email: "planner@dev.local",
			firstName: "Dev",
			lastName: "Planner",
			role: Role.planner,
			campusId: mainCampus.id,
		},
	});

	const memberUser = await db.user.upsert({
		where: { email: "member@dev.local" },
		update: {},
		create: {
			id: "seed-user-member",
			email: "member@dev.local",
			firstName: "Dev",
			lastName: "Member",
			role: Role.member,
			campusId: mainCampus.id,
		},
	});

	// ─── Household ──────────────────────────────────────────────────────────
	const household = await db.household.upsert({
		where: { id: "seed-household-thompson" },
		update: {},
		create: {
			id: "seed-household-thompson",
			name: "The Thompson Family",
			campusId: mainCampus.id,
			address: "123 Main St, Springfield IL",
		},
	});

	// ─── Persons ────────────────────────────────────────────────────────────
	// 3 linked to user accounts + 5 unlinked (picker variety + household).
	const peopleSpecs: Array<{
		id: string;
		userId: string | null;
		firstName: string;
		lastName: string;
		email: string | null;
		householdId: string | null;
	}> = [
		{
			id: "seed-person-admin",
			userId: adminUser.id,
			firstName: "Dev",
			lastName: "Admin",
			email: "admin@dev.local",
			householdId: null,
		},
		{
			id: "seed-person-planner",
			userId: plannerUser.id,
			firstName: "Dev",
			lastName: "Planner",
			email: "planner@dev.local",
			householdId: null,
		},
		{
			id: "seed-person-member",
			userId: memberUser.id,
			firstName: "Dev",
			lastName: "Member",
			email: "member@dev.local",
			householdId: null,
		},
		{
			id: "seed-person-mike",
			userId: null,
			firstName: "Mike",
			lastName: "Thompson",
			email: "mike.thompson@example.com",
			householdId: household.id,
		},
		{
			id: "seed-person-sarah",
			userId: null,
			firstName: "Sarah",
			lastName: "Thompson",
			email: "sarah.thompson@example.com",
			householdId: household.id,
		},
		{
			id: "seed-person-ellie",
			userId: null,
			firstName: "Ellie",
			lastName: "Thompson",
			email: null,
			householdId: household.id,
		},
		{
			id: "seed-person-pat",
			userId: null,
			firstName: "Pat",
			lastName: "Nguyen",
			email: "pat.nguyen@example.com",
			householdId: null,
		},
		{
			id: "seed-person-jordan",
			userId: null,
			firstName: "Jordan",
			lastName: "Lee",
			email: "jordan.lee@example.com",
			householdId: null,
		},
	];

	for (const p of peopleSpecs) {
		await db.person.upsert({
			where: { id: p.id },
			update: {},
			create: {
				id: p.id,
				userId: p.userId,
				campusId: mainCampus.id,
				firstName: p.firstName,
				lastName: p.lastName,
				email: p.email,
				householdId: p.householdId,
			},
		});
	}

	// Set household primary contact → Mike Thompson. Separate step so the
	// primaryPersonId FK resolves (Person must exist first).
	await db.household.update({
		where: { id: household.id },
		data: { primaryPersonId: "seed-person-mike" },
	});

	// ─── Event + ServicePlan ────────────────────────────────────────────────
	const startsAt = nextSundayAt10Chicago();
	const event = await db.event.upsert({
		where: { id: "seed-event-sunday" },
		// Re-running the seed on a later day pushes the event to the next Sunday.
		update: { startsAt },
		create: {
			id: "seed-event-sunday",
			name: "Sunday AM",
			eventType: EventType.service,
			campusId: mainCampus.id,
			location: "Sanctuary",
			startsAt,
			createdByUserId: plannerUser.id,
		},
	});

	await db.servicePlan.upsert({
		where: { id: "seed-plan-sunday" },
		update: {},
		create: {
			id: "seed-plan-sunday",
			eventId: event.id,
			title: "Sunday AM",
			status: PlanStatus.draft,
			createdByUserId: plannerUser.id,
		},
	});

	// ─── Plan items ─────────────────────────────────────────────────────────
	const itemSpecs = [
		{
			id: "seed-item-opening",
			orderIndex: 1,
			itemType: PlanItemType.song,
			title: "Opening Song — Great Are You Lord",
			durationSeconds: 240,
			refScripture: null as string | null,
		},
		{
			id: "seed-item-scripture",
			orderIndex: 2,
			itemType: PlanItemType.scripture,
			title: "Scripture Reading",
			durationSeconds: 120,
			refScripture: "John 1:1-14",
		},
		{
			id: "seed-item-closing",
			orderIndex: 3,
			itemType: PlanItemType.song,
			title: "Closing Song — Doxology",
			durationSeconds: 120,
			refScripture: null,
		},
	];

	for (const i of itemSpecs) {
		await db.servicePlanItem.upsert({
			where: { id: i.id },
			update: {},
			create: {
				id: i.id,
				planId: "seed-plan-sunday",
				orderIndex: i.orderIndex,
				itemType: i.itemType,
				title: i.title,
				durationSeconds: i.durationSeconds,
				refScripture: i.refScripture,
			},
		});
	}

	// ─── Assignments ────────────────────────────────────────────────────────
	// Planner → Worship Leader; Member → Vocalist. Member has something to
	// confirm in the member-home smoke test.
	await db.servicePlanAssignment.upsert({
		where: { id: "seed-assignment-leader" },
		update: {},
		create: {
			id: "seed-assignment-leader",
			planId: "seed-plan-sunday",
			teamPositionId: positions["worship-leader"].id,
			personId: "seed-person-planner",
			status: AssignmentStatus.unconfirmed,
		},
	});

	await db.servicePlanAssignment.upsert({
		where: { id: "seed-assignment-vocalist" },
		update: {},
		create: {
			id: "seed-assignment-vocalist",
			planId: "seed-plan-sunday",
			teamPositionId: positions.vocalist.id,
			personId: "seed-person-member",
			status: AssignmentStatus.unconfirmed,
		},
	});

	// ─── Report ─────────────────────────────────────────────────────────────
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
}

main()
	.catch((e) => {
		console.error(e);
		process.exit(1);
	})
	.finally(async () => {
		await db.$disconnect();
	});
