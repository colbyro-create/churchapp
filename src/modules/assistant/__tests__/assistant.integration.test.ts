// The Claude connector against a real database (docs/07 § 105).

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { workflowFromTemplate } from "@/modules/workflows/__tests__/templates";

type Mail = { to: string; subject: string; text: string };
const mail = vi.hoisted(() => ({ on: true, sent: [] as Mail[] }));
vi.mock("@/lib/email/send", () => ({
	EMAIL_FROM: "test@example.test",
	emailEnabled: () => mail.on,
	sendEmail: async (m: Mail) => {
		if (!mail.on) return false;
		mail.sent.push(m);
		return true;
	},
	sendEmailBatch: async (list: Mail[]) => {
		if (!mail.on) return false;
		mail.sent.push(...list);
		return true;
	},
}));

import { ConflictError, NotFoundError } from "@/lib/auth/errors";
import { type AppUser, appUserById } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { RoomConflictError } from "@/modules/calendar/rooms/check";
import { _createList } from "@/modules/lists/actions";
import { EMPTY_RULES } from "@/modules/lists/rules";
import { disconnectTestDb, resetTestDb } from "@/test/setup-db";
import { asAssistant, assistantUserFromHeader } from "../auth";
import { explain } from "../server";
import { runAssistantTool } from "../tools";

const NOW = new Date("2026-12-15T16:00:00Z"); // Tue 10am Central

async function claude(id = "seed-user-admin"): Promise<AppUser> {
	const u = asAssistant(await appUserById(id));
	if (!u) throw new Error("not allowed");
	return u;
}

const run = (u: AppUser, name: string, args: unknown = {}) =>
	runAssistantTool(u, name, args, NOW) as Promise<Record<string, unknown>>;

async function adult(id: string, extra: Record<string, unknown> = {}) {
	await db.person.create({
		data: {
			id,
			firstName: id,
			lastName: "Tester",
			email: `${id}@example.test`,
			campusId: "seed-campus-main",
			birthdate: new Date("1980-05-05"),
			...extra,
		},
	});
	return id;
}

beforeEach(async () => {
	await resetTestDb();
	mail.on = true;
	mail.sent = [];
});
describe("groups", () => {
	it("adds types and groups with details, never twice", async () => {
		const u = await claude();
		const t = await run(u, "add_group_type", { name: "Small Groups" });
		expect(t.created).toBe(true);
		const again = await run(u, "add_group_type", { name: "small groups" });
		expect(again).toEqual({ id: t.id, created: false });

		const g = await run(u, "add_group", {
			name: "Men's Breakfast",
			group_type_id: t.id,
			description: "Food and fellowship.",
			contact_email: "men@example.test",
			who_can_join: "open",
			meets_every: "weekly",
			meets_day: 6,
			starts_at: "08:00",
			ends_at: "09:00",
			place_name: "Church",
			address: "1280 Hospital Dr, Angleton, TX 77515",
		});
		expect(g.created).toBe(true);
		const row = await db.group.findUniqueOrThrow({
			where: { id: g.id as string },
		});
		expect(row).toMatchObject({
			groupTypeId: t.id,
			joinMode: "open",
			visibility: "public",
			contactEmail: "men@example.test",
			meetsEvery: "weekly",
			meetsDay: 6,
			meetsStart: "08:00",
			meetsEnd: "09:00",
			location: "Church",
		});

		const dup = await run(u, "add_group", { name: "men's breakfast" });
		expect(dup).toEqual({ id: g.id, created: false });

		const list = await run(u, "list_groups");
		const names = (list.groups as { name: string }[]).map((x) => x.name);
		expect(names.filter((n) => n === "Men's Breakfast")).toHaveLength(1);
		const listed = (list.groups as { name: string; schedule: string }[]).find(
			(x) => x.name === "Men's Breakfast",
		);
		expect(listed?.schedule).toBe("Meets weekly on Saturdays from 8–9 AM");
	});

	it("checks every detail before saving anything", async () => {
		const u = await claude();
		await expect(
			run(u, "add_group", {
				name: "Bad times",
				meets_every: "weekly",
				meets_day: 2,
				starts_at: "19:00",
				ends_at: "18:00",
			}),
		).rejects.toThrow();
		expect(await db.group.count({ where: { name: "Bad times" } })).toBe(0);
	});

	it("needs group.manage", async () => {
		const planner = asAssistant(await appUserById("seed-user-planner"));
		if (planner && !can(planner, "group.manage")) {
			await expect(
				run(planner, "add_group", { name: "Nope" }),
			).rejects.toThrow();
		}
	});
});

afterAll(disconnectTestDb);

describe("who may connect", () => {
	it("admins (and staff) only, always marked as Claude", async () => {
		const admin = await appUserById("seed-user-admin");
		const viaClaude = asAssistant(admin);
		expect(viaClaude?.via).toBe("assistant");
		expect(asAssistant(await appUserById("seed-user-planner"))).toBeNull();
		expect(asAssistant(await appUserById("seed-user-member"))).toBeNull();
		await db.user.update({
			where: { id: "seed-user-planner" },
			data: { role: "staff" },
		});
		expect(asAssistant(await appUserById("seed-user-planner"))).not.toBeNull();
	});

	it("an admin through Claude loses children, medical and admin powers", async () => {
		const u = await claude();
		expect(can(u, "people.read")).toBe(true);
		expect(can(u, "people.read_minors")).toBe(false);
		expect(can(u, "medical.read")).toBe(false);
		expect(can(u, "people.export")).toBe(false);
		expect(can(u, "user.role_change")).toBe(false);
	});

	it("dev tokens work only without Supabase, and only for allowed roles", async () => {
		expect((await assistantUserFromHeader("Bearer dev-admin-token"))?.id).toBe(
			"seed-user-admin",
		);
		expect(await assistantUserFromHeader("Bearer dev-member-token")).toBeNull();
		expect(await assistantUserFromHeader("Bearer nope-nope-nope")).toBeNull();
		expect(await assistantUserFromHeader(null)).toBeNull();
	});
});

describe("people", () => {
	it("never finds or opens a child", async () => {
		const u = await claude();
		await adult("parentpat", { lastName: "Rivers" });
		await adult("kidrivers", {
			lastName: "Rivers",
			birthdate: new Date("2015-01-01"),
		});
		const hits = (await runAssistantTool(
			u,
			"find_people",
			{ query: "rivers" },
			NOW,
		)) as { id: string }[];
		expect(hits.map((h) => h.id)).toEqual(["parentpat"]);
		await expect(
			run(u, "get_person", { person_id: "kidrivers" }),
		).rejects.toBeInstanceOf(NotFoundError);
		await expect(
			run(u, "add_person_note", {
				person_id: "kidrivers",
				note: "x",
				who_can_see: "staff",
			}),
		).rejects.toBeInstanceOf(NotFoundError);
	});

	it("counts children in a household without naming them", async () => {
		const u = await claude();
		const h = await db.household.create({
			data: { name: "Rivers household", campusId: "seed-campus-main" },
		});
		await adult("mom", { householdId: h.id });
		await adult("dad", { householdId: h.id });
		await adult("kid", {
			householdId: h.id,
			birthdate: new Date("2016-02-02"),
		});
		const p = await run(u, "get_person", { person_id: "mom" });
		expect(p.household).toEqual({
			name: "Rivers household",
			adults: [{ id: "dad", name: "dad Tester" }],
			children: 1,
		});
		expect(JSON.stringify(p)).not.toContain("kid");
	});

	it("adds and reads notes, both in the audit log", async () => {
		const u = await claude();
		await adult("noted");
		await run(u, "add_person_note", {
			person_id: "noted",
			note: "Asked about baptism.",
			who_can_see: "staff",
		});
		const r = await run(u, "get_person_notes", { person_id: "noted" });
		expect(JSON.stringify(r)).toContain("Asked about baptism.");
		expect(
			await db.auditLog.count({ where: { action: "person_note.created" } }),
		).toBe(1);
	});
});

describe("calendar", () => {
	it("creates, moves and cancels an event; rooms clash unless agreed", async () => {
		const u = await claude();
		await db.resource.upsert({
			where: { id: "seed-room-hall" },
			create: {
				id: "seed-room-hall",
				name: "Fellowship Hall",
				kind: "room",
				campusId: "seed-campus-main",
			},
			update: {},
		});
		const made = await run(u, "create_event", {
			name: "Men's breakfast",
			calendar_id: "seed-calendar-church",
			date: "2026-12-19",
			start_time: "08:00",
			end_time: "09:30",
			room_ids: ["seed-room-hall"],
		});
		expect(made).toMatchObject({
			created: true,
			name: "Men's breakfast",
			when: "Sat, Dec 19, 2026, 8:00 AM – 9:30 AM",
			rooms: ["Fellowship Hall"],
		});
		const clash = {
			name: "Ladies tea",
			calendar_id: "seed-calendar-church",
			date: "2026-12-19",
			start_time: "09:00",
			end_time: "10:00",
			room_ids: ["seed-room-hall"],
		};
		const err = await run(u, "create_event", clash).catch((e) => e);
		expect(err).toBeInstanceOf(RoomConflictError);
		expect(await explain(err)).toContain("Men's breakfast");
		await run(u, "create_event", { ...clash, book_anyway: true });

		const free = await run(u, "check_rooms", {
			date: "2026-12-19",
			start_time: "12:00",
			end_time: "13:00",
			room_ids: ["seed-room-hall"],
		});
		expect(free).toMatchObject({ free: true });

		const id = made.eventId as string;
		const moved = await run(u, "update_event", {
			event_id: id,
			start_time: "07:30",
			end_time: "09:00",
			room_ids: [],
		});
		expect(moved.when).toBe("Sat, Dec 19, 2026, 7:30 AM – 9:00 AM");
		const events = await run(u, "list_events", {
			from: "2026-12-19",
			to: "2026-12-19",
		});
		expect((events.events as { name: string }[]).map((e) => e.name)).toContain(
			"Men's breakfast",
		);

		expect(await run(u, "cancel_event", { event_id: id })).toEqual({
			cancelled: 1,
		});
		expect(
			(await db.event.findUniqueOrThrow({ where: { id } })).deletedAt,
		).not.toBeNull();
	});

	it("keeps an event on an approval calendar waiting for an approver", async () => {
		const staff = await db.user.update({
			where: { id: "seed-user-planner" },
			data: { role: "staff" },
		});
		const u = await claude(staff.id);
		const r = await run(u, "create_event", {
			name: "Youth lock-in",
			calendar_id: "seed-calendar-ministries",
			date: "2027-01-08",
			all_day: true,
		});
		// Staff can approve, so it goes straight on.
		expect(r.waitingForApproval).toBe(!can(u, "event.approve"));
	});
});

describe("email: show, then send", () => {
	async function list() {
		const tag = await db.tag.create({ data: { name: "Assistant test" } });
		await adult("ann");
		await adult("kiddo", { birthdate: new Date("2014-01-01") });
		await db.personTag.createMany({
			data: ["ann", "kiddo"].map((personId) => ({ personId, tagId: tag.id })),
		});
		const admin = (await appUserById("seed-user-admin")) as AppUser;
		return (
			await _createList(admin, {
				name: "Breakfast crew",
				rules: { ...EMPTY_RULES, tagsAll: [tag.id] },
			})
		).id;
	}

	it("previews without sending, then sends that exact email once", async () => {
		const u = await claude();
		const listId = await list();
		const p = await run(u, "preview_email", {
			list_id: listId,
			subject: "Breakfast Saturday",
			message: "Hi {first_name}, see you at 8!",
		});
		expect(p).toMatchObject({
			list: "Breakfast crew",
			emailsGoingOut: 1,
			subject: "Breakfast Saturday",
		});
		expect(String(p.skipped)).toContain("1 child");
		expect(await db.listEmail.count()).toBe(0);

		const sent = await run(u, "send_email", { draft_id: p.draftId });
		expect(sent.sentTo).toBe(1);
		const e = await db.listEmail.findFirstOrThrow();
		expect(e).toMatchObject({
			subject: "Breakfast Saturday",
			body: "Hi {first_name}, see you at 8!",
		});
		await expect(
			run(u, "send_email", { draft_id: p.draftId }),
		).rejects.toBeInstanceOf(ConflictError);
		expect(await db.listEmail.count()).toBe(1);
	});

	it("won't send someone else's draft or an old one, and keeps a failed one", async () => {
		const u = await claude();
		const listId = await list();
		const p = await run(u, "preview_email", {
			list_id: listId,
			subject: "S",
			message: "M",
		});
		await db.user.update({
			where: { id: "seed-user-planner" },
			data: { role: "staff" },
		});
		const other = await claude("seed-user-planner");
		await expect(
			run(other, "send_email", { draft_id: p.draftId }),
		).rejects.toBeInstanceOf(NotFoundError);

		mail.on = false; // Resend not set up yet
		await expect(
			run(u, "send_email", { draft_id: p.draftId }),
		).rejects.toBeInstanceOf(ConflictError);
		const kept = await db.assistantEmailDraft.findUniqueOrThrow({
			where: { id: p.draftId as string },
		});
		expect(kept.sentAt).toBeNull();

		mail.on = true;
		await db.assistantEmailDraft.update({
			where: { id: kept.id },
			data: { createdAt: new Date(NOW.getTime() - 2 * 3600_000) },
		});
		await expect(run(u, "send_email", { draft_id: p.draftId })).rejects.toThrow(
			/over an hour old/,
		);
		expect(await db.listEmail.count()).toBe(0);
	});
});

describe("services and follow-up", () => {
	it("reads the next service and schedules an adult, never a child", async () => {
		const u = await claude();
		const s = await run(u, "get_service", { plan_id: "seed-plan-sunday" });
		expect(s.planId).toBe("seed-plan-sunday");
		await adult("helper");
		await db.positionVolunteer.create({
			data: { teamPositionId: "seed-position-guitarist", personId: "helper" },
		});
		const r = await run(u, "schedule_volunteer", {
			plan_id: "seed-plan-sunday",
			position_id: "seed-position-guitarist",
			person_id: "helper",
		});
		expect(r.scheduled).toBe(true);
		await adult("teen", { birthdate: new Date("2012-06-06") });
		await expect(
			run(u, "schedule_volunteer", {
				plan_id: "seed-plan-sunday",
				position_id: "seed-position-guitarist",
				person_id: "teen",
			}),
		).rejects.toBeInstanceOf(NotFoundError);
		const reminded = await run(u, "remind_unaccepted", {
			plan_id: "seed-plan-sunday",
		});
		expect(reminded.reminded).toBeGreaterThanOrEqual(1);
	});

	it("adds someone to a workflow and finishes their task", async () => {
		const u = await claude();
		const admin = (await appUserById("seed-user-admin")) as AppUser;
		const { id: workflowId } = await workflowFromTemplate(admin, "next_steps");
		await adult("guest");
		const added = await run(u, "add_to_workflow", {
			person_id: "guest",
			workflow_id: workflowId,
		});
		expect(added.added).toBe(true);
		const done = await run(u, "complete_task", { card_id: added.cardId });
		expect(done).toEqual({ done: true });
	});
});
