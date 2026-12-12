// Attendance changes (docs/07 § 68). Server-only; wrapped by actions.ts.
//
//   • _saveHeadcounts → attendance.count (scoped to the event's counting teams)
//   • everything else → attendance.manage

import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { canCountAnyDate, headcountResource } from "./queries";
import { COLOR_SLOTS } from "./report";
import { cleanCounts, isTime, parseSessionKey } from "./sessions";

const id = z.string().min(1).max(40);
const name = z
	.string()
	.trim()
	.min(1, "Give it a name.")
	.max(80, "Keep the name under 80 characters.");
const ageGroup = z.enum(["adults", "youth", "kids", "volunteers", "other"]);
const color = z.coerce.number().int().min(1).max(COLOR_SLOTS);
const time = z
	.string()
	.trim()
	.refine((v) => v === "" || isTime(v), "Use a time like 10:00.")
	.transform((v) => (v === "" ? null : v));

const eventSchema = z
	.object({
		name,
		description: z
			.string()
			.trim()
			.max(500)
			.transform((v) => v || null),
		link: z.enum(["service", "calendar", "none"]),
		serviceTypeId: z.string().max(40).optional(),
		calendarEventId: z.string().max(40).optional(),
		defaultTime: time,
	})
	.superRefine((v, ctx) => {
		if (v.link === "service" && !v.serviceTypeId)
			ctx.addIssue({ code: "custom", message: "Pick a service type." });
		if (v.link === "calendar" && !v.calendarEventId)
			ctx.addIssue({ code: "custom", message: "Pick a calendar event." });
	});

async function linkFields(v: z.infer<typeof eventSchema>) {
	if (v.link === "service") {
		const t = await db.serviceType.findFirst({
			where: { id: v.serviceTypeId, isActive: true },
			select: { id: true },
		});
		if (!t) throw new ValidationError("Pick a service type.");
		return { serviceTypeId: t.id, calendarEventId: null };
	}
	if (v.link === "calendar") {
		const e = await db.event.findFirst({
			where: {
				id: v.calendarEventId,
				deletedAt: null,
				recurrenceParentId: null,
			},
			select: { id: true },
		});
		if (!e) throw new ValidationError("Pick a calendar event.");
		return { serviceTypeId: null, calendarEventId: e.id };
	}
	return { serviceTypeId: null, calendarEventId: null };
}

export async function _createCheckinEvent(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "attendance.manage");
	const v = eventSchema.parse(input);
	const link = await linkFields(v);
	const last = await db.checkinEvent.aggregate({ _max: { sortOrder: true } });
	const created = await db.checkinEvent.create({
		data: {
			name: v.name,
			description: v.description,
			defaultTime: v.defaultTime,
			...link,
			sortOrder: (last._max.sortOrder ?? -1) + 1,
			categories: {
				create: [{ name: "Everyone", ageGroup: "adults", color: 1 }],
			},
		},
		select: { id: true },
	});
	await audit({
		actorUserId: user.id,
		action: "attendance.event_created",
		entityType: "checkin_event",
		entityId: created.id,
		metadata: { name: v.name },
	});
	return created;
}

export async function _updateCheckinEvent(
	user: AppUser,
	input: unknown,
): Promise<void> {
	requirePermission(user, "attendance.manage");
	const { id: eventId, ...rest } = z
		.object({ id })
		.passthrough()
		.parse(input) as { id: string } & Record<string, unknown>;
	const v = eventSchema.parse(rest);
	const link = await linkFields(v);
	const res = await db.checkinEvent.updateMany({
		where: { id: eventId },
		data: {
			name: v.name,
			description: v.description,
			defaultTime: v.defaultTime,
			...link,
		},
	});
	if (!res.count) throw new NotFoundError("That event isn't here.");
}

export async function _archiveCheckinEvent(
	user: AppUser,
	input: unknown,
): Promise<void> {
	requirePermission(user, "attendance.manage");
	const v = z.object({ id, archived: z.boolean() }).parse(input);
	const res = await db.checkinEvent.updateMany({
		where: { id: v.id },
		data: { archivedAt: v.archived ? new Date() : null },
	});
	if (!res.count) throw new NotFoundError("That event isn't here.");
	await audit({
		actorUserId: user.id,
		action: v.archived
			? "attendance.event_archived"
			: "attendance.event_restored",
		entityType: "checkin_event",
		entityId: v.id,
	});
}

// ─── Headcount groups ───────────────────────────────────────────────────────

export async function _addCategory(
	user: AppUser,
	input: unknown,
): Promise<void> {
	requirePermission(user, "attendance.manage");
	const v = z.object({ eventId: id, name, ageGroup }).parse(input);
	const existing = await db.attendanceCategory.findMany({
		where: { checkinEventId: v.eventId },
		select: { sortOrder: true, color: true, isActive: true, name: true },
	});
	const event = await db.checkinEvent.findUnique({
		where: { id: v.eventId },
		select: { id: true },
	});
	if (!event) throw new NotFoundError("That event isn't here.");
	if (
		existing.some(
			(c) => c.isActive && c.name.toLowerCase() === v.name.toLowerCase(),
		)
	)
		throw new ValidationError(`There's already a “${v.name}” group.`);
	if (existing.filter((c) => c.isActive).length >= 12)
		throw new ValidationError("Twelve groups is the most one event can have.");
	// Next color in the fixed order, so neighbors in the chart stay apart.
	const usedColors = new Set(
		existing.filter((c) => c.isActive).map((c) => c.color),
	);
	const next =
		Array.from({ length: COLOR_SLOTS }, (_, i) => i + 1).find(
			(c) => !usedColors.has(c),
		) ?? (existing.length % COLOR_SLOTS) + 1;
	await db.attendanceCategory.create({
		data: {
			checkinEventId: v.eventId,
			name: v.name,
			ageGroup: v.ageGroup,
			color: next,
			sortOrder: Math.max(-1, ...existing.map((c) => c.sortOrder)) + 1,
		},
	});
}

export async function _updateCategory(
	user: AppUser,
	input: unknown,
): Promise<void> {
	requirePermission(user, "attendance.manage");
	const v = z
		.object({ id, name, ageGroup, color, isActive: z.boolean() })
		.parse(input);
	const res = await db.attendanceCategory.updateMany({
		where: { id: v.id },
		data: {
			name: v.name,
			ageGroup: v.ageGroup,
			color: v.color,
			isActive: v.isActive,
		},
	});
	if (!res.count) throw new NotFoundError("That group isn't here.");
}

export async function _moveCategory(
	user: AppUser,
	input: unknown,
): Promise<void> {
	requirePermission(user, "attendance.manage");
	const v = z.object({ id, dir: z.enum(["up", "down"]) }).parse(input);
	const cat = await db.attendanceCategory.findUnique({
		where: { id: v.id },
		select: { checkinEventId: true },
	});
	if (!cat) throw new NotFoundError("That group isn't here.");
	const all = await db.attendanceCategory.findMany({
		where: { checkinEventId: cat.checkinEventId, isActive: true },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: { id: true },
	});
	const i = all.findIndex((c) => c.id === v.id);
	const j = v.dir === "up" ? i - 1 : i + 1;
	if (i < 0 || j < 0 || j >= all.length) return;
	[all[i], all[j]] = [all[j], all[i]];
	await db.$transaction(
		all.map((c, n) =>
			db.attendanceCategory.update({
				where: { id: c.id },
				data: { sortOrder: n },
			}),
		),
	);
}

export async function _setCounterTeams(
	user: AppUser,
	input: unknown,
): Promise<void> {
	requirePermission(user, "attendance.manage");
	const v = z
		.object({ eventId: id, ministryIds: z.array(id).max(50) })
		.parse(input);
	const event = await db.checkinEvent.findUnique({
		where: { id: v.eventId },
		select: { id: true },
	});
	if (!event) throw new NotFoundError("That event isn't here.");
	const teams = await db.ministry.findMany({
		where: { id: { in: v.ministryIds }, isActive: true },
		select: { id: true, name: true },
	});
	await db.$transaction([
		db.checkinCounterTeam.deleteMany({ where: { checkinEventId: v.eventId } }),
		db.checkinCounterTeam.createMany({
			data: teams.map((t) => ({ checkinEventId: v.eventId, ministryId: t.id })),
		}),
	]);
	await audit({
		actorUserId: user.id,
		action: "attendance.counters_changed",
		entityType: "checkin_event",
		entityId: v.eventId,
		metadata: { teams: teams.map((t) => t.name) },
	});
}

// ─── Counting ───────────────────────────────────────────────────────────────

/** Find or make the stored session for a link key. */
export async function ensureSession(
	tx: Prisma.TransactionClient,
	event: {
		id: string;
		serviceTypeId: string | null;
		calendarEventId: string | null;
	},
	rawKey: string,
	timezone: string,
): Promise<string> {
	const key = parseSessionKey(rawKey);
	if (!key) throw new NotFoundError("That date isn't here.");
	if (key.kind === "session") {
		const s = await tx.checkinSession.findFirst({
			where: { id: key.id, checkinEventId: event.id },
			select: { id: true },
		});
		if (!s) throw new NotFoundError("That date isn't here.");
		return s.id;
	}
	let startsAt: Date;
	let link: { servicePlanId?: string; eventId?: string } = {};
	if (key.kind === "plan") {
		const p = await tx.servicePlan.findFirst({
			where: {
				id: key.id,
				deletedAt: null,
				serviceTypeId: event.serviceTypeId ?? "__none__",
				event: { deletedAt: null },
			},
			select: { checkinsOn: true, event: { select: { startsAt: true } } },
		});
		if (!p) throw new NotFoundError("That service isn't here.");
		const existing = await tx.checkinSession.findFirst({
			where: { checkinEventId: event.id, servicePlanId: key.id },
			select: { id: true },
		});
		if (existing) return existing.id;
		if (!p.checkinsOn)
			throw new ValidationError(
				"Check-ins are turned off for this service. Turn them on from the plan in Services.",
			);
		startsAt = p.event.startsAt;
		link = { servicePlanId: key.id };
	} else if (key.kind === "event") {
		const root = event.calendarEventId ?? "__none__";
		const ev = await tx.event.findFirst({
			where: {
				id: key.id,
				deletedAt: null,
				OR: [{ id: root }, { recurrenceParentId: root }],
			},
			select: { startsAt: true },
		});
		if (!ev) throw new NotFoundError("That date isn't here.");
		const existing = await tx.checkinSession.findFirst({
			where: { checkinEventId: event.id, eventId: key.id },
			select: { id: true },
		});
		if (existing) return existing.id;
		startsAt = ev.startsAt;
		link = { eventId: key.id };
	} else {
		startsAt = fromCampusLocal(`${key.day}T${key.time}`, timezone);
		if (startsAt.getTime() > Date.now() + 36 * 3_600_000)
			throw new ValidationError(
				"You can't count a day that hasn't happened yet.",
			);
		if (startsAt.getFullYear() < 2000)
			throw new ValidationError("Pick a real date.");
	}
	const s = await tx.checkinSession.upsert({
		where: { checkinEventId_startsAt: { checkinEventId: event.id, startsAt } },
		update: link,
		create: { checkinEventId: event.id, startsAt, ...link },
		select: { id: true },
	});
	return s.id;
}

export async function _saveHeadcounts(
	user: AppUser,
	input: unknown,
): Promise<{ sessionId: string; total: number }> {
	const v = z
		.object({
			eventId: id,
			key: z.string().min(3).max(80),
			counts: z.record(z.string(), z.string()),
			note: z
				.string()
				.trim()
				.max(500, "Keep the note under 500 characters.")
				.optional(),
		})
		.parse(input);
	const event = await db.checkinEvent.findUnique({
		where: { id: v.eventId },
		select: {
			id: true,
			serviceTypeId: true,
			calendarEventId: true,
			categories: { select: { id: true } },
		},
	});
	if (!event) throw new NotFoundError("That event isn't here.");
	requirePermission(
		user,
		"attendance.count",
		await headcountResource(event.id),
	);
	if (parseSessionKey(v.key)?.kind === "date" && !canCountAnyDate(user))
		throw new ForbiddenError(
			"Headcounts are only for services set up for check-ins.",
		);
	const cleaned = cleanCounts(
		v.counts,
		new Set(event.categories.map((c) => c.id)),
	);
	if ("error" in cleaned) throw new ValidationError(cleaned.error);
	const { timezone } = await getChurchPlace();
	const sessionId = await db.$transaction(async (tx) => {
		const sid = await ensureSession(tx, event, v.key, timezone);
		// One writer at a time per session.
		await tx.$queryRaw`SELECT id FROM checkin_sessions WHERE id = ${sid} FOR UPDATE`;
		// Groups filled in by kids check-in aren't typed over (docs/07 § 69).
		const auto = new Set(
			(
				await tx.headcount.findMany({
					where: { sessionId: sid, fromCheckins: true },
					select: { categoryId: true },
				})
			).map((h) => h.categoryId),
		);
		cleaned.cleared = cleaned.cleared.filter((c) => !auto.has(c));
		for (const c of auto) delete cleaned.counts[c];
		for (const [categoryId, total] of Object.entries(cleaned.counts)) {
			await tx.headcount.upsert({
				where: { sessionId_categoryId: { sessionId: sid, categoryId } },
				update: { total, updatedByUserId: user.id },
				create: { sessionId: sid, categoryId, total, updatedByUserId: user.id },
			});
		}
		if (cleaned.cleared.length) {
			await tx.headcount.deleteMany({
				where: { sessionId: sid, categoryId: { in: cleaned.cleared } },
			});
		}
		if (v.note !== undefined) {
			await tx.checkinSession.update({
				where: { id: sid },
				data: { note: v.note || null },
			});
		}
		return sid;
	});
	const total = Object.values(cleaned.counts).reduce((n, c) => n + c, 0);
	return { sessionId, total };
}

export async function _deleteSession(
	user: AppUser,
	input: unknown,
): Promise<void> {
	requirePermission(user, "attendance.manage");
	const v = z.object({ id }).parse(input);
	const s = await db.checkinSession.findUnique({
		where: { id: v.id },
		select: {
			id: true,
			startsAt: true,
			checkinEventId: true,
			headcounts: { select: { total: true } },
		},
	});
	if (!s) throw new NotFoundError("That date isn't here.");
	await db.checkinSession.delete({ where: { id: s.id } });
	await audit({
		actorUserId: user.id,
		action: "attendance.session_deleted",
		entityType: "checkin_event",
		entityId: s.checkinEventId,
		metadata: {
			startsAt: s.startsAt.toISOString(),
			total: s.headcounts.reduce((n, h) => n + h.total, 0),
		},
	});
}
