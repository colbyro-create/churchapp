// Deterministic seed fixtures, factored out of prisma/seed.ts so integration
// tests can call them against a truncated test DB without shelling out.
//
// Invariants (see docs/06-delivery-plan.md § Seed fixtures):
//   • Idempotent — run twice, same state.
//   • Deterministic — no Faker, no randomness.
//   • Explicit IDs (`seed-*` prefix) so tests and manual debugging can find
//     rows by known keys.
//
// Two modes, controlled by `opts.includeDevFixtures`:
//   • **true** (default, dev + tests): full fixture set — campuses, ministries,
//     team positions, three dev users + their Person rows, the Thompson
//     household, five unlinked people, and a sample Sunday service plan with
//     items and assignments.
//   • **false** (prod-safe): config data only — campuses, ministries, team
//     positions. No users, no persons, no plans. The admin signs up via
//     Clerk, gets bootstrapped to admin via SQL, then creates real data
//     through the UI.
//
// When includeDevFixtures is true, the one calculated value is the service
// `startsAt`: the next upcoming Sunday at ~10:00 AM campus-local (stored as
// 15:00 UTC, which is 10 AM CDT for most of the year). Re-running on a later
// day pushes the event forward; within the same day, output is identical.

import type { PrismaClient } from "@prisma/client";
import {
	AssignmentStatus,
	EventType,
	PlanItemType,
	PlanStatus,
	Role,
} from "@prisma/client";

const SUNDAY_DOW = 0;
const SERVICE_HOUR_UTC = 15;

export function nextSundayAt10Chicago(now: Date = new Date()): Date {
	const dow = now.getUTCDay();
	const daysUntil = dow === SUNDAY_DOW ? 7 : (7 - dow + SUNDAY_DOW) % 7 || 7;
	const sunday = new Date(now);
	sunday.setUTCDate(now.getUTCDate() + daysUntil);
	sunday.setUTCHours(SERVICE_HOUR_UTC, 0, 0, 0);
	return sunday;
}

export type SeedOptions = {
	/**
	 * Include dev users, persons, household, and the sample service plan.
	 * Default true. Set to false for production seeding — campuses +
	 * ministries + team positions only.
	 */
	includeDevFixtures?: boolean;
};

export type SeedSummary = {
	/** Non-null only when `includeDevFixtures` is true. */
	startsAt: Date | null;
	includeDevFixtures: boolean;
};

export async function seedDatabase(
	db: PrismaClient,
	opts: SeedOptions = {},
): Promise<SeedSummary> {
	const includeDevFixtures = opts.includeDevFixtures ?? true;
	// ─── Campuses ──────────────────────────────────────────────────────────
	const mainCampus = await db.campus.upsert({
		where: { slug: "main" },
		update: {},
		create: {
			id: "seed-campus-main",
			slug: "main",
			// Heart City Church has exactly one location. Dev/test fixtures keep
			// the generic name (tests reference it); prod gets the real one.
			name: includeDevFixtures ? "Main Campus" : "Heart City Church",
			timezone: "America/Chicago",
			isDefault: true,
		},
	});

	// A second campus exists only in dev/test fixtures (campus-scoping tests
	// use it). Production is single-location — see docs/07 decision D5.
	if (includeDevFixtures) {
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
	}

	// ─── Ministries ────────────────────────────────────────────────────────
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

	// ─── Membership statuses (docs/07 D: Visitor, Member, Serve Team; § 121 Staff) ─
	const statusSpecs = [
		{ id: "seed-status-visitor", name: "Visitor", sortOrder: 1 },
		{ id: "seed-status-member", name: "Member", sortOrder: 2 },
		{ id: "seed-status-serve-team", name: "Serve Team", sortOrder: 3 },
		{ id: "seed-status-staff", name: "Staff", sortOrder: 4 },
	];
	for (const st of statusSpecs) {
		await db.membershipStatus.upsert({
			where: { name: st.name },
			update: {},
			create: st,
		});
	}

	// ─── Calendars (docs/07 § 1B) ─────────────────────────────────────────
	const calendarSpecs = [
		{
			id: "seed-calendar-services",
			name: "Services",
			color: "#0197B2",
			sortOrder: 1,
		},
		{
			id: "seed-calendar-church",
			name: "Church-wide",
			color: "#F5B841",
			sortOrder: 2,
		},
		{
			id: "seed-calendar-ministries",
			name: "Ministries & groups",
			color: "#F26B4F",
			sortOrder: 3,
		},
	];
	for (const c of calendarSpecs) {
		await db.calendar.upsert({
			where: { name: c.name },
			update: {},
			create: c,
		});
	}

	// ─── Team Positions ───────────────────────────────────────────────────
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

	// Service types (docs/07 § 59). The migration makes the same row.
	await db.serviceType.upsert({
		where: { id: "service-type-sunday" },
		update: {},
		create: {
			id: "service-type-sunday",
			name: "Sunday Service",
			defaultTime: "10:00",
			defaultLengthMinutes: 75,
		},
	});

	await seedAttendance(db);

	// Config-only early exit. Everything below is dev + test sample data.
	if (!includeDevFixtures) {
		return { startsAt: null, includeDevFixtures: false };
	}

	// ─── Users ────────────────────────────────────────────────────────────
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

	// ─── Household ────────────────────────────────────────────────────────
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

	// ─── Persons ──────────────────────────────────────────────────────────
	// 3 linked to user accounts + 5 unlinked (picker variety + household).
	const peopleSpecs: Array<{
		id: string;
		userId: string | null;
		firstName: string;
		lastName: string;
		email: string | null;
		householdId: string | null;
		status?: "Visitor" | "Member" | "Serve Team";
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
			status: "Member",
		},
		{
			id: "seed-person-sarah",
			userId: null,
			firstName: "Sarah",
			lastName: "Thompson",
			email: "sarah.thompson@example.com",
			householdId: household.id,
			status: "Member",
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
			status: "Visitor",
		},
		{
			id: "seed-person-jordan",
			userId: null,
			firstName: "Jordan",
			lastName: "Lee",
			email: "jordan.lee@example.com",
			householdId: null,
			status: "Serve Team",
		},
	];

	const statusIds = new Map(
		(
			await db.membershipStatus.findMany({ select: { id: true, name: true } })
		).map((st) => [st.name, st.id]),
	);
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
				membershipStatusId: p.status ? statusIds.get(p.status) : null,
			},
		});
	}

	// Set household primary contact → Mike Thompson. Separate step so the
	// primaryPersonId FK resolves (Person must exist first).
	await db.household.update({
		where: { id: household.id },
		data: { primaryPersonId: "seed-person-mike" },
	});

	// Household roles (docs/07 § 4).
	const roles = [
		["seed-person-mike", "head"],
		["seed-person-sarah", "spouse"],
		["seed-person-ellie", "child"],
	] as const;
	for (const [personId, role] of roles) {
		await db.householdMember.upsert({
			where: { householdId_personId: { householdId: household.id, personId } },
			update: {},
			create: { householdId: household.id, personId, role },
		});
	}

	// ─── Event + ServicePlan ──────────────────────────────────────────────
	const startsAt = nextSundayAt10Chicago();
	const event = await db.event.upsert({
		where: { id: "seed-event-sunday" },
		// Re-running the seed on a later day pushes the event to the next
		// Sunday. Same-day re-runs are a no-op.
		update: { startsAt },
		create: {
			id: "seed-event-sunday",
			name: "Sunday AM",
			eventType: EventType.service,
			campusId: mainCampus.id,
			location: "Sanctuary",
			startsAt,
			createdByUserId: plannerUser.id,
			// The Services calendar isn't public here (docs/07 § 108).
			visibility: "private",
			hideFromPublic: true,
		},
	});

	await db.servicePlan.upsert({
		where: { id: "seed-plan-sunday" },
		update: {},
		create: {
			id: "seed-plan-sunday",
			eventId: event.id,
			title: "Sunday AM",
			serviceTypeId: "service-type-sunday",
			status: PlanStatus.draft,
			createdByUserId: plannerUser.id,
		},
	});

	// ─── Plan items ───────────────────────────────────────────────────────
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

	// ─── Assignments ──────────────────────────────────────────────────────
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
			// Already sent their notice (docs/07 § 146).
			notifiedAt: new Date("2026-01-01T00:00:00Z"),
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
			// Already sent their notice (docs/07 § 146).
			notifiedAt: new Date("2026-01-01T00:00:00Z"),
		},
	});

	return { startsAt, includeDevFixtures: true };
}

/**
 * Attendance (docs/07 § 68): an Ushers team, "Sunday Morning" (every Sunday
 * Service plan; ushers count) and "Heart City Youth", with the headcount
 * groups the church used in Planning Center. Made once — after that the
 * church edits them, and later seeds never change them back.
 */
async function seedAttendance(db: PrismaClient): Promise<void> {
	let ushers = await db.ministry.findFirst({
		where: { name: { startsWith: "Usher", mode: "insensitive" } },
		select: { id: true },
	});
	if (!ushers) {
		ushers = await db.ministry.upsert({
			where: { slug: "ushers" },
			update: {},
			create: { id: "seed-ministry-ushers", slug: "ushers", name: "Ushers" },
			select: { id: true },
		});
	}
	const sunday = await db.checkinEvent.findUnique({
		where: { id: "checkin-sunday" },
		select: { id: true },
	});
	if (!sunday) {
		await db.checkinEvent.create({
			data: {
				id: "checkin-sunday",
				name: "Sunday Morning",
				serviceTypeId: "service-type-sunday",
				defaultTime: "10:00",
				sortOrder: 0,
				categories: {
					create: [
						{
							id: "att-sanctuary",
							name: "Sanctuary",
							ageGroup: "adults",
							color: 1,
							sortOrder: 0,
						},
						{
							id: "att-kids",
							name: "Kids",
							ageGroup: "kids",
							color: 2,
							sortOrder: 1,
						},
						{
							id: "att-preschool",
							name: "Preschool",
							ageGroup: "kids",
							color: 3,
							sortOrder: 2,
						},
						{
							id: "att-nursery",
							name: "Nursery",
							ageGroup: "kids",
							color: 4,
							sortOrder: 3,
						},
						{
							id: "att-kids-workers",
							name: "Kids Workers",
							ageGroup: "volunteers",
							color: 5,
							sortOrder: 4,
						},
					],
				},
				counterTeams: { create: [{ ministryId: ushers.id }] },
			},
		});
	}
	// Kids rooms (docs/07 § 69): only when Sunday Morning has none yet.
	const sundayRooms = await db.checkinRoom.count({
		where: { checkinEventId: "checkin-sunday" },
	});
	if (sundayRooms === 0) {
		const cats = new Set(
			(
				await db.attendanceCategory.findMany({
					where: { checkinEventId: "checkin-sunday" },
					select: { id: true },
				})
			).map((c) => c.id),
		);
		const cat = (id: string) => (cats.has(id) ? id : null);
		await db.checkinRoom.createMany({
			data: [
				{
					id: "room-nursery",
					checkinEventId: "checkin-sunday",
					name: "Nursery",
					minMonths: 0,
					maxMonths: 35,
					categoryId: cat("att-nursery"),
					sortOrder: 0,
				},
				{
					id: "room-preschool",
					checkinEventId: "checkin-sunday",
					name: "Preschool",
					minMonths: 36,
					maxGrade: 0,
					categoryId: cat("att-preschool"),
					sortOrder: 1,
				},
				{
					id: "room-elementary",
					checkinEventId: "checkin-sunday",
					name: "Elementary",
					minGrade: 1,
					maxGrade: 5,
					categoryId: cat("att-kids"),
					sortOrder: 2,
				},
			],
			skipDuplicates: true,
		});
	}
	const youth = await db.checkinEvent.findUnique({
		where: { id: "checkin-youth" },
		select: { id: true },
	});
	if (!youth) {
		await db.checkinEvent.create({
			data: {
				id: "checkin-youth",
				name: "Heart City Youth",
				defaultTime: "19:00",
				sortOrder: 1,
				categories: {
					create: [
						{
							id: "att-youth",
							name: "Youth",
							ageGroup: "youth",
							color: 1,
							sortOrder: 0,
						},
						{
							id: "att-youth-leaders",
							name: "Leaders",
							ageGroup: "volunteers",
							color: 2,
							sortOrder: 1,
						},
					],
				},
			},
		});
	}
}
