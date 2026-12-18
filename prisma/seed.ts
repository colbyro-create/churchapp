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

	// Rooms & equipment (docs/07 § 30) — sample names; the church adds its own.
	const rooms = [
		{
			id: "seed-room-sanctuary",
			name: "Sanctuary",
			kind: "room" as const,
			capacity: 300,
		},
		{
			id: "seed-room-hall",
			name: "Fellowship Hall",
			kind: "room" as const,
			capacity: 120,
		},
		{
			id: "seed-room-kids",
			name: "Kids Wing",
			kind: "room" as const,
			capacity: 60,
		},
		{
			id: "seed-room-youth",
			name: "Youth Room",
			kind: "room" as const,
			capacity: 40,
		},
		{
			id: "seed-room-projector",
			name: "Portable projector",
			kind: "equipment" as const,
			capacity: null,
		},
	];
	for (const [i, r] of rooms.entries()) {
		await db.resource.upsert({
			where: { id: r.id },
			update: {},
			create: { ...r, campusId: campus.id, sortOrder: i + 1 },
		});
	}
	const bookings = [
		...[3, 10, 17, 24, 31].map((d) => [
			"seed-sample-sunday-" + d,
			"seed-room-sanctuary",
		]),
		["seed-sample-breakfast", "seed-room-hall"],
		["seed-sample-groups", "seed-room-hall"],
	];
	for (const [eventId, resourceId] of bookings) {
		await db.eventResource.upsert({
			where: { eventId_resourceId: { eventId, resourceId } },
			update: {},
			create: { eventId, resourceId },
		});
	}
	// Ministries need approval in dev, with one request waiting.
	await db.calendar.update({
		where: { id: "seed-calendar-ministries" },
		data: { requiresApproval: true },
	});
	const member = await db.user.findFirst({ where: { role: "planner" } });
	await db.event.upsert({
		where: { id: "seed-sample-youth-lockin" },
		update: {},
		create: {
			id: "seed-sample-youth-lockin",
			name: "Youth Lock-In",
			calendarId: "seed-calendar-ministries",
			allDay: false,
			startsAt: at("2027-01-22T19:00"),
			endsAt: at("2027-01-22T23:00"),
			eventType: "gathering",
			campusId: campus.id,
			createdByUserId: (member ?? admin).id,
			approvalStatus: "pending",
			resources: { create: [{ resourceId: "seed-room-youth" }] },
		},
	});

	await seedSampleSignups(db, admin.id);
	await seedSampleGroups(db, campus.id, admin.id);
	// Public page + feed demo (docs/07 § 32): Church-wide and Services public.
	await db.calendar.updateMany({
		where: { id: { in: ["seed-calendar-church", "seed-calendar-services"] } },
		data: { isPublic: true },
	});
	// Events on the other calendars start Private (docs/07 § 108).
	await db.event.updateMany({
		where: {
			calendarId: {
				notIn: ["seed-calendar-church", "seed-calendar-services"],
			},
		},
		data: { visibility: "private", hideFromPublic: true },
	});
	await db.event.updateMany({
		where: { id: "seed-event-sunday" },
		data: { visibility: "public", hideFromPublic: false },
	});
}

// Dev only: two events that take sign-ups (docs/07 § 31).
async function seedSampleSignups(
	db: PrismaClient,
	adminId: string,
): Promise<void> {
	const regs = [
		{
			id: "seed-reg-breakfast",
			eventId: "seed-sample-breakfast",
			capacity: 20,
			costCents: 500,
			mode: "person" as const,
			instructions: "Breakfast tacos and coffee provided.",
			questions: [
				{
					id: "seed-q-breakfast-guest",
					label: "Bringing a friend who's new to Heart City?",
					kind: "yesno" as const,
					options: [],
					required: false,
				},
			],
			people: [["seed-person-mike"], ["seed-person-pat"]],
		},
		{
			id: "seed-reg-groups",
			eventId: "seed-sample-groups",
			capacity: null,
			costCents: null,
			mode: "family" as const,
			instructions: null,
			questions: [
				{
					id: "seed-q-groups-night",
					label: "Which night works best?",
					kind: "choice" as const,
					options: ["Sunday", "Tuesday", "Wednesday"],
					required: true,
				},
				{
					id: "seed-q-groups-childcare",
					label: "Need childcare?",
					kind: "yesno" as const,
					options: [],
					required: false,
				},
			],
			people: [["seed-person-mike", "seed-person-sarah", "seed-person-ellie"]],
		},
	];
	for (const r of regs) {
		const { questions, people, ...data } = r;
		await db.registration.upsert({
			where: { id: r.id },
			update: {},
			// Seeded sign-ups are live (docs/07 § 97: new ones start as drafts).
			create: {
				...data,
				publishedAt: new Date("2026-12-01T12:00:00Z"),
				createdByUserId: adminId,
			},
		});
		for (const [i, q] of questions.entries()) {
			await db.registrationQuestion.upsert({
				where: { id: q.id },
				update: {},
				create: { ...q, registrationId: r.id, sortOrder: i + 1 },
			});
		}
		for (const [g, group] of people.entries()) {
			for (const personId of group) {
				await db.registrant.upsert({
					where: {
						registrationId_personId: { registrationId: r.id, personId },
					},
					update: {},
					create: {
						registrationId: r.id,
						personId,
						groupId: `${r.id}-group-${g + 1}`,
						status: "confirmed",
						signedUpByUserId: adminId,
					},
				});
			}
		}
	}
}

// Dev only: group types and a few groups (docs/07 § 37). Fixed IDs →
// deterministic. "seed-person-member" leads Prayer Partners so a member
// account can try the leader tools in the members app.
async function seedSampleGroups(
	db: PrismaClient,
	campusId: string,
	adminId: string,
): Promise<void> {
	const types = [
		{ id: "seed-gtype-small", name: "Small Groups", sortOrder: 1 },
		{ id: "seed-gtype-men", name: "Men's Ministry", sortOrder: 2 },
		{ id: "seed-gtype-youth", name: "Youth", sortOrder: 3 },
	];
	for (const t of types) {
		await db.groupType.upsert({ where: { id: t.id }, update: {}, create: t });
	}
	const groups = [
		{
			id: "seed-group-contend",
			groupTypeId: "seed-gtype-men",
			name: "Contend Men",
			description: "Men sharpening men. Breakfast, the Word and prayer.",
			meetsEvery: "weekly" as const,
			meetsDay: 6,
			meetsStart: "08:00",
			meetsEnd: "09:30",
			location: "Fellowship Hall",
			joinMode: "open" as const,
			members: [
				["seed-person-mike", "leader"],
				["seed-person-jordan", "member"],
			],
			pending: [] as string[],
		},
		{
			id: "seed-group-prayer",
			groupTypeId: "seed-gtype-small",
			name: "Prayer Partners",
			description: "We meet to pray for the church, the city and each other.",
			meetsEvery: "weekly" as const,
			meetsDay: 3,
			meetsStart: "18:30",
			meetsEnd: "19:30",
			location: "Prayer Room",
			joinMode: "request" as const,
			members: [
				["seed-person-member", "leader"],
				["seed-person-sarah", "member"],
			],
			pending: ["seed-person-pat"],
		},
		{
			id: "seed-group-youth",
			groupTypeId: "seed-gtype-youth",
			name: "Youth Group",
			description: "Grades 6–12. Games, worship and small groups.",
			meetsEvery: "weekly" as const,
			meetsDay: 3,
			meetsStart: "19:00",
			meetsEnd: "20:30",
			location: "Youth Room",
			joinMode: "request" as const,
			members: [
				["seed-person-planner", "leader"],
				["seed-person-ellie", "member"],
			],
			pending: [] as string[],
		},
		{
			id: "seed-group-young-adults",
			groupTypeId: "seed-gtype-small",
			name: "Young Adult Small Group",
			description: "For 18–30s. Dinner, a short study and real friends.",
			meetsEvery: "weekly" as const,
			meetsDay: 0,
			meetsStart: "19:00",
			meetsEnd: "20:00",
			location: "Church",
			address: "1280 Hospital Dr, Angleton, TX 77515",
			joinMode: "request" as const,
			contactEmail: "info@heartcitychurch.net",
			members: [["seed-person-sarah", "leader"]],
			pending: [] as string[],
		},
	];
	const tag = await db.groupTag.upsert({
		where: { id: "seed-gtag-young-adult" },
		update: {},
		create: {
			id: "seed-gtag-young-adult",
			category: "Stage of Life",
			name: "Young Adult",
		},
	});
	for (const g of groups) {
		const { members, pending, ...data } = g;
		await db.group.upsert({
			where: { id: g.id },
			update: {},
			create: { ...data, campusId, createdByUserId: adminId },
		});
		if (g.id === "seed-group-young-adults") {
			await db.groupTagLink.upsert({
				where: { groupId_tagId: { groupId: g.id, tagId: tag.id } },
				update: {},
				create: { groupId: g.id, tagId: tag.id },
			});
		}
		const rows = [
			...members.map(([personId, role]) => ({
				personId,
				role: role as "leader" | "member",
				status: "active" as const,
			})),
			...pending.map((personId) => ({
				personId,
				role: "member" as const,
				status: "pending" as const,
			})),
		];
		for (const r of rows) {
			await db.groupMember.upsert({
				where: { groupId_personId: { groupId: g.id, personId: r.personId } },
				update: {},
				create: {
					groupId: g.id,
					...r,
					addedByUserId: adminId,
					joinedAt:
						r.status === "active" ? new Date("2026-09-01T12:00:00Z") : null,
				},
			});
		}
	}

	// Group meetings (docs/07 § 39): one past Contend breakfast with
	// attendance, one coming up with an RSVP. Saturdays, 8 AM CST.
	const meetings = [
		{
			id: "seed-gevent-contend-past",
			startsAt: new Date("2026-11-28T14:00:00Z"),
			endsAt: new Date("2026-11-28T15:30:00Z"),
			attendanceTakenAt: new Date("2026-11-28T16:00:00Z"),
			visitorCount: 1,
		},
		{
			id: "seed-gevent-contend-next",
			startsAt: new Date("2027-01-09T14:00:00Z"),
			endsAt: new Date("2027-01-09T15:30:00Z"),
			reminderDaysBefore: 2,
		},
	];
	for (const m of meetings) {
		await db.groupEvent.upsert({
			where: { id: m.id },
			update: {},
			create: {
				...m,
				groupId: "seed-group-contend",
				name: "Contend Men",
				location: "Fellowship Hall",
				createdByUserId: adminId,
			},
		});
	}
	for (const [personId, attended] of [
		["seed-person-mike", true],
		["seed-person-jordan", false],
	] as const) {
		await db.groupEventAttendance.upsert({
			where: {
				eventId_personId: { eventId: "seed-gevent-contend-past", personId },
			},
			update: {},
			create: { eventId: "seed-gevent-contend-past", personId, attended },
		});
	}
	// Group chat (docs/07 § 42): a welcome from the Prayer Partners leader.
	await db.groupMessage.upsert({
		where: { id: "seed-gmsg-prayer-welcome" },
		update: {},
		create: {
			id: "seed-gmsg-prayer-welcome",
			groupId: "seed-group-prayer",
			authorUserId: "seed-user-member",
			body: "Welcome to Prayer Partners! Share requests here any time.",
			createdAt: new Date("2026-12-01T15:00:00Z"),
		},
	});
	// A shared link (docs/07 § 41). Files need storage, so the seed has none.
	await db.groupResource.upsert({
		where: { id: "seed-gres-contend-plan" },
		update: {},
		create: {
			id: "seed-gres-contend-plan",
			groupId: "seed-group-contend",
			kind: "link",
			name: "Reading plan",
			description: "This season's chapters, one a week.",
			url: "https://example.com/reading-plan",
			createdByUserId: adminId,
		},
	});
	await db.groupEventRsvp.upsert({
		where: {
			eventId_personId: {
				eventId: "seed-gevent-contend-next",
				personId: "seed-person-mike",
			},
		},
		update: {},
		create: {
			eventId: "seed-gevent-contend-next",
			personId: "seed-person-mike",
			response: "yes",
			guests: 1,
		},
	});
}
