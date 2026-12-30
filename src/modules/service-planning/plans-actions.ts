// Service types, templates, team needs and quick-add items (docs/07 § 59).
//
// Permissions (docs/04):
//   • service types (add, edit, archive)        → servicetype.manage
//   • templates (add, edit, items, needs)       → serviceplan.update
//   • a plan's "needed" numbers                 → serviceplan.assign
//   • quick-add an item to a plan               → serviceplan.update (via _addPlanItem)

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { formatInCampusTz, fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { requirePositionAccess } from "@/modules/scheduling/team-access";
import { _createService } from "./actions";
import { _addPlanItem } from "./items/actions";
import {
	addMinutes,
	localStart,
	MAX_PLANS_AT_ONCE,
	parseLength,
	planDates,
} from "./plan-rules";
import {
	createTemplateSchema,
	idSchema,
	moveSchema,
	planNeedSchema,
	quickItemSchema,
	renameTemplateSchema,
	serviceTypeSchema,
	setActiveSchema,
	stepPlanNeedSchema,
	templateFromPlanSchema,
	templateItemSchema,
	templateNeedSchema,
	typeTeamsSchema,
	updateServiceTypeSchema,
	updateTemplateItemSchema,
} from "./plans-schema";
import { _setPlanSeries } from "./series-actions";

/** "5:00" → seconds, or a friendly error on the length field. */
function lengthOf(raw: string | null | undefined): number | null {
	const v = parseLength(raw);
	if (v === undefined) {
		throw new ValidationError("Use a length like 5:00.", [
			{ path: ["length"], message: "Use a length like 5:00." },
		]);
	}
	return v;
}

// ─── Service types ─────────────────────────────────────────────────────────

export async function _createServiceType(user: AppUser, input: unknown) {
	requirePermission(user, "servicetype.manage");
	const v = serviceTypeSchema.parse(input);
	const last = await db.serviceType.aggregate({ _max: { sortOrder: true } });
	const row = await db.serviceType.create({
		data: {
			name: v.name,
			defaultTime: v.defaultTime ?? null,
			defaultLengthMinutes: v.defaultLengthMinutes ?? null,
			location: v.location || null,
			sortOrder: (last._max.sortOrder ?? 0) + 1,
		},
		select: { id: true },
	});
	await audit({
		actorUserId: user.id,
		action: "servicetype.created",
		entityType: "ServiceType",
		entityId: row.id,
		metadata: { name: v.name },
	});
	return row;
}

export async function _updateServiceType(user: AppUser, input: unknown) {
	requirePermission(user, "servicetype.manage");
	const v = updateServiceTypeSchema.parse(input);
	const r = await db.serviceType.updateMany({
		where: { id: v.id },
		data: {
			name: v.name,
			defaultTime: v.defaultTime ?? null,
			defaultLengthMinutes: v.defaultLengthMinutes ?? null,
			location: v.location || null,
		},
	});
	if (!r.count) throw new NotFoundError("ServiceType", v.id);
	return { id: v.id };
}

export async function _setServiceTypeActive(user: AppUser, input: unknown) {
	requirePermission(user, "servicetype.manage");
	const v = setActiveSchema.parse(input);
	const r = await db.serviceType.updateMany({
		where: { id: v.id },
		data: { isActive: v.active },
	});
	if (!r.count) throw new NotFoundError("ServiceType", v.id);
	await audit({
		actorUserId: user.id,
		action: v.active ? "servicetype.restored" : "servicetype.archived",
		entityType: "ServiceType",
		entityId: v.id,
	});
	return { id: v.id };
}

/** Which teams serve at a service type (docs/07 § 60). */
export async function _setServiceTypeTeams(user: AppUser, input: unknown) {
	requirePermission(user, "servicetype.manage");
	const v = typeTeamsSchema.parse(input);
	const type = await db.serviceType.findUnique({
		where: { id: v.serviceTypeId },
		select: { id: true },
	});
	if (!type) throw new NotFoundError("ServiceType", v.serviceTypeId);
	const ids = [...new Set(v.teamIds)];
	const found = await db.ministry.count({ where: { id: { in: ids } } });
	if (found !== ids.length) {
		throw new ValidationError("Pick teams from the list.", [
			{ path: ["teamIds"], message: "Pick teams from the list." },
		]);
	}
	await db.$transaction(async (tx) => {
		await tx.serviceTypeTeam.deleteMany({ where: { serviceTypeId: type.id } });
		if (ids.length) {
			await tx.serviceTypeTeam.createMany({
				data: ids.map((ministryId) => ({ serviceTypeId: type.id, ministryId })),
			});
		}
		await audit(
			{
				actorUserId: user.id,
				action: "servicetype.teams_changed",
				entityType: "ServiceType",
				entityId: type.id,
				metadata: { teamIds: ids },
			},
			tx,
		);
	});
	return { id: type.id, count: ids.length };
}

// ─── Templates ─────────────────────────────────────────────────────────────

export async function _createTemplate(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const v = createTemplateSchema.parse(input);
	const type = await db.serviceType.findUnique({
		where: { id: v.serviceTypeId },
		select: { id: true },
	});
	if (!type) throw new NotFoundError("ServiceType", v.serviceTypeId);
	return db.planTemplate.create({
		data: { serviceTypeId: type.id, name: v.name },
		select: { id: true },
	});
}

/** Save a plan's order and team needs as a new template for its type. */
export async function _saveTemplateFromPlan(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const v = templateFromPlanSchema.parse(input);
	const plan = await db.servicePlan.findFirst({
		where: { id: v.planId, deletedAt: null },
		select: {
			serviceTypeId: true,
			items: {
				orderBy: { orderIndex: "asc" },
				select: {
					itemType: true,
					title: true,
					notes: true,
					durationSeconds: true,
				},
			},
			needs: { select: { teamPositionId: true, needed: true } },
		},
	});
	if (!plan) throw new NotFoundError("ServicePlan", v.planId);
	if (!plan.serviceTypeId) {
		throw new ValidationError("Give this service a type first (Edit).");
	}
	const serviceTypeId = plan.serviceTypeId;
	const row = await db.$transaction(async (tx) => {
		const t = await tx.planTemplate.create({
			data: { serviceTypeId, name: v.name },
			select: { id: true },
		});
		if (plan.items.length) {
			await tx.planTemplateItem.createMany({
				data: plan.items.map((i, n) => ({
					...i,
					templateId: t.id,
					orderIndex: n + 1,
				})),
			});
		}
		if (plan.needs.length) {
			await tx.planTemplateNeed.createMany({
				data: plan.needs.map((x) => ({ ...x, templateId: t.id })),
			});
		}
		return t;
	});
	await audit({
		actorUserId: user.id,
		action: "plantemplate.created_from_plan",
		entityType: "PlanTemplate",
		entityId: row.id,
		metadata: { planId: v.planId },
	});
	return { id: row.id, serviceTypeId };
}

export async function _renameTemplate(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const v = renameTemplateSchema.parse(input);
	const r = await db.planTemplate.updateMany({
		where: { id: v.id },
		data: { name: v.name, notes: v.notes || null },
	});
	if (!r.count) throw new NotFoundError("PlanTemplate", v.id);
	return { id: v.id };
}

export async function _deleteTemplate(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const v = idSchema.parse(input);
	const t = await db.planTemplate.findUnique({
		where: { id: v.id },
		select: { id: true, name: true, serviceTypeId: true },
	});
	if (!t) throw new NotFoundError("PlanTemplate", v.id);
	await db.planTemplate.delete({ where: { id: t.id } });
	await audit({
		actorUserId: user.id,
		action: "plantemplate.deleted",
		entityType: "PlanTemplate",
		entityId: t.id,
		metadata: { name: t.name },
	});
	return { serviceTypeId: t.serviceTypeId };
}

export async function _addTemplateItem(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const v = templateItemSchema.parse(input);
	const durationSeconds = lengthOf(v.length);
	const t = await db.planTemplate.findUnique({
		where: { id: v.templateId },
		select: { id: true },
	});
	if (!t) throw new NotFoundError("PlanTemplate", v.templateId);
	const last = await db.planTemplateItem.aggregate({
		where: { templateId: t.id },
		_max: { orderIndex: true },
	});
	return db.planTemplateItem.create({
		data: {
			templateId: t.id,
			orderIndex: (last._max.orderIndex ?? 0) + 1,
			itemType: v.itemType,
			title: v.title,
			notes: v.notes || null,
			durationSeconds: v.itemType === "header" ? null : durationSeconds,
		},
		select: { id: true },
	});
}

export async function _updateTemplateItem(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const v = updateTemplateItemSchema.parse(input);
	const durationSeconds = lengthOf(v.length);
	const r = await db.planTemplateItem.updateMany({
		where: { id: v.id },
		data: {
			itemType: v.itemType,
			title: v.title,
			notes: v.notes || null,
			durationSeconds: v.itemType === "header" ? null : durationSeconds,
		},
	});
	if (!r.count) throw new NotFoundError("PlanTemplateItem", v.id);
	return { id: v.id };
}

export async function _removeTemplateItem(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const v = idSchema.parse(input);
	const r = await db.planTemplateItem.deleteMany({ where: { id: v.id } });
	if (!r.count) throw new NotFoundError("PlanTemplateItem", v.id);
	return { id: v.id };
}

/** Swap an item with its neighbor (template items have no unique order). */
export async function _moveTemplateItem(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const v = moveSchema.parse(input);
	const item = await db.planTemplateItem.findUnique({
		where: { id: v.id },
		select: { id: true, templateId: true, orderIndex: true },
	});
	if (!item) throw new NotFoundError("PlanTemplateItem", v.id);
	const other = await db.planTemplateItem.findFirst({
		where: {
			templateId: item.templateId,
			orderIndex:
				v.direction === "up"
					? { lt: item.orderIndex }
					: { gt: item.orderIndex },
		},
		orderBy: { orderIndex: v.direction === "up" ? "desc" : "asc" },
		select: { id: true, orderIndex: true },
	});
	if (!other) return { id: item.id };
	await db.$transaction([
		db.planTemplateItem.update({
			where: { id: item.id },
			data: { orderIndex: other.orderIndex },
		}),
		db.planTemplateItem.update({
			where: { id: other.id },
			data: { orderIndex: item.orderIndex },
		}),
	]);
	return { id: item.id };
}

export async function _setTemplateNeed(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const v = templateNeedSchema.parse(input);
	const [t, pos] = await Promise.all([
		db.planTemplate.findUnique({
			where: { id: v.templateId },
			select: { id: true },
		}),
		db.teamPosition.findUnique({
			where: { id: v.positionId },
			select: { id: true },
		}),
	]);
	if (!t) throw new NotFoundError("PlanTemplate", v.templateId);
	if (!pos) throw new NotFoundError("TeamPosition", v.positionId);
	const key = { templateId: t.id, teamPositionId: pos.id };
	await db.planTemplateNeed.upsert({
		where: { templateId_teamPositionId: key },
		update: { needed: v.needed },
		create: { ...key, needed: v.needed },
	});
	return key;
}

// ─── A plan's needs + quick-add ────────────────────────────────────────────

export async function _setPlanNeed(user: AppUser, input: unknown) {
	const v = planNeedSchema.parse(input);
	await requirePositionAccess(user, "serviceplan.assign", v.positionId);
	const [plan, pos] = await Promise.all([
		db.servicePlan.findFirst({
			where: { id: v.planId, deletedAt: null },
			select: { id: true },
		}),
		db.teamPosition.findUnique({
			where: { id: v.positionId },
			select: { id: true },
		}),
	]);
	if (!plan) throw new NotFoundError("ServicePlan", v.planId);
	if (!pos) throw new NotFoundError("TeamPosition", v.positionId);
	const key = { planId: plan.id, teamPositionId: pos.id };
	await db.servicePlanNeed.upsert({
		where: { planId_teamPositionId: key },
		update: { needed: v.needed },
		create: { ...key, needed: v.needed },
	});
	return key;
}

/**
 * One more / one fewer person needed for a position on a plan (docs/07
 * § 151). No row means 1. Kept between 0 and 50.
 */
export async function _stepPlanNeed(user: AppUser, input: unknown) {
	const v = stepPlanNeedSchema.parse(input);
	await requirePositionAccess(user, "serviceplan.assign", v.positionId);
	const row = await db.servicePlanNeed.findUnique({
		where: {
			planId_teamPositionId: {
				planId: v.planId,
				teamPositionId: v.positionId,
			},
		},
		select: { needed: true },
	});
	const needed = Math.min(50, Math.max(0, (row?.needed ?? 1) + v.delta));
	await _setPlanNeed(user, {
		planId: v.planId,
		positionId: v.positionId,
		needed,
	});
	return { needed };
}

/** The order's "Add item" row: a kind, a title and a length like 5:00. */
export async function _quickAddItem(user: AppUser, input: unknown) {
	const v = quickItemSchema.parse(input);
	const durationSeconds = lengthOf(v.length);
	return _addPlanItem(user, {
		planId: v.planId,
		itemType: v.itemType,
		title: v.title,
		durationSeconds: v.itemType === "header" ? null : durationSeconds,
	});
}

/**
 * "Add plan": a type, a day and time, an optional series, title and
 * template. The end time comes from the type's usual length.
 */
export async function _newPlan(
	user: AppUser,
	input: {
		serviceTypeId: string;
		day: string;
		time: string | null;
		seriesTitle: string | null;
		title: string | null;
		templateId: string | null;
		/** Check-ins & headcounts (docs/07 § 71). Default on. */
		checkinsOn?: boolean;
	},
) {
	requirePermission(user, "serviceplan.create");
	if (!/^\d{4}-\d{2}-\d{2}$/.test(input.day)) {
		throw new ValidationError("Pick a date.", [
			{ path: ["day"], message: "Pick a date." },
		]);
	}
	const type = await db.serviceType.findFirst({
		where: { id: input.serviceTypeId, isActive: true },
		select: {
			id: true,
			name: true,
			defaultTime: true,
			defaultLengthMinutes: true,
			location: true,
		},
	});
	if (!type) throw new NotFoundError("ServiceType", input.serviceTypeId);
	const time = input.time || type.defaultTime || "10:00";
	const end = type.defaultLengthMinutes
		? addMinutes(time, type.defaultLengthMinutes)
		: null;
	const { campusId } = await getChurchPlace();
	return _createService(user, {
		name: input.title || type.name,
		campusId,
		location: type.location,
		startsAt: localStart(input.day, time),
		endsAt: end ? localStart(input.day, end) : null,
		notes: null,
		serviceTypeId: type.id,
		seriesTitle: input.seriesTitle,
		templateId: input.templateId,
		checkinsOn: input.checkinsOn ?? true,
	});
}

/**
 * Add several plans at once (docs/07 § 81): `count` dates from `day`,
 * `everyWeeks` apart, each copying the same template. A date that already
 * has a plan of this service type at the same time is skipped, so running
 * it twice is safe (a 9 AM and an 11 AM service on one day are both fine).
 */
export async function _newPlans(
	user: AppUser,
	input: {
		serviceTypeId: string;
		day: string;
		count: number;
		everyWeeks: number;
		time: string | null;
		seriesTitle: string | null;
		title: string | null;
		templateId: string | null;
		checkinsOn?: boolean;
	},
): Promise<{ planIds: string[]; skipped: string[] }> {
	requirePermission(user, "serviceplan.create");
	const v = z
		.object({
			count: z.number().int().min(1).max(MAX_PLANS_AT_ONCE),
			everyWeeks: z.number().int().min(1).max(4),
		})
		.parse({ count: input.count, everyWeeks: input.everyWeeks });
	const days = planDates(input.day, v.count, v.everyWeeks);
	if (days.length === 0) {
		throw new ValidationError("Pick a date.", [
			{ path: ["day"], message: "Pick a date." },
		]);
	}
	const { timezone } = await getChurchPlace();
	const first = days[0] as string;
	const last = days[days.length - 1] as string;
	const existing = await db.servicePlan.findMany({
		where: {
			deletedAt: null,
			serviceTypeId: input.serviceTypeId,
			event: {
				deletedAt: null,
				startsAt: {
					gte: fromCampusLocal(`${first}T00:00`, timezone),
					lt: fromCampusLocal(`${last}T23:59`, timezone),
				},
			},
		},
		select: { event: { select: { startsAt: true } } },
	});
	const time = input.time || "";
	const taken = new Set(
		existing.map((p) =>
			formatInCampusTz(p.event.startsAt, timezone, "inputDatetimeLocal"),
		),
	);
	const planIds: string[] = [];
	const skipped: string[] = [];
	const type = await db.serviceType.findFirst({
		where: { id: input.serviceTypeId },
		select: { defaultTime: true },
	});
	const at = /^\d{2}:\d{2}$/.test(time) ? time : type?.defaultTime || "10:00";
	for (const day of days) {
		if (taken.has(`${day}T${at}`)) {
			skipped.push(day);
			continue;
		}
		const { planId } = await _newPlan(user, { ...input, day });
		planIds.push(planId);
	}
	return { planIds, skipped };
}

/** Turn check-ins & headcounts on or off for one plan (docs/07 § 71). */
export async function _setPlanCheckins(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.update");
	const v = z
		.object({ planId: z.string().min(1).max(40), on: z.boolean() })
		.parse(input);
	const plan = await db.servicePlan.findFirst({
		where: { id: v.planId, deletedAt: null },
		select: { id: true },
	});
	if (!plan) throw new NotFoundError("ServicePlan", v.planId);
	await db.$transaction(async (tx) => {
		await tx.servicePlan.update({
			where: { id: plan.id },
			data: { checkinsOn: v.on },
		});
		// Turning off cancels parents' pre-checks that the desk hasn't confirmed.
		if (!v.on) {
			await tx.checkin.deleteMany({
				where: { pending: true, session: { servicePlanId: plan.id } },
			});
		}
	});
}

// ─── Form actions ──────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

function opt(formData: FormData, name: string): string | null {
	const v = str(formData, name).trim();
	return v ? v : null;
}

/** Back to a Services page only. */
function back(formData: FormData, fallback: string): string {
	const b = str(formData, "back");
	// Leader app pages, or the members-app Leaders page (docs/07 § 151).
	return /^\/(services|my\/serving)(\/[\w-]+)*(\?[\w=&%-]*)?(#[\w-]+)?$/.test(b)
		? b
		: fallback;
}

/** Run, then go back (or to `next`); friendly errors come back as ?msg=. */
async function run(
	formData: FormData,
	fallback: string,
	fn: (user: AppUser) => Promise<string | undefined | unknown>,
): Promise<never> {
	const user = await getCurrentUser();
	let to = back(formData, fallback);
	let msg: string | null = null;
	try {
		const next = await fn(user);
		if (typeof next === "string") to = next;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/services", "layout");
	const [path, hash] = to.split("#");
	redirect(
		msg
			? `${path}${path?.includes("?") ? "&" : "?"}msg=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`
			: to,
	);
}

const typeFields = (formData: FormData) => ({
	name: str(formData, "name"),
	defaultTime: opt(formData, "defaultTime"),
	defaultLengthMinutes: opt(formData, "defaultLengthMinutes"),
	location: opt(formData, "location"),
});

export async function createServiceTypeFormAction(formData: FormData) {
	await run(formData, "/services", async (user) => {
		const { id } = await _createServiceType(user, typeFields(formData));
		return `/services/types/${id}`;
	});
}

export async function updateServiceTypeFormAction(formData: FormData) {
	const id = str(formData, "id");
	await run(formData, `/services/types/${id}`, (user) =>
		_updateServiceType(user, { id, ...typeFields(formData) }),
	);
}

export async function setServiceTypeActiveFormAction(formData: FormData) {
	const id = str(formData, "id");
	await run(formData, `/services/types/${id}`, (user) =>
		_setServiceTypeActive(user, {
			id,
			active: str(formData, "active") === "true",
		}),
	);
}

export async function setServiceTypeTeamsFormAction(formData: FormData) {
	const id = str(formData, "id");
	await run(formData, `/services/types/${id}?tab=teams`, (user) =>
		_setServiceTypeTeams(user, {
			serviceTypeId: id,
			teamIds: formData.getAll("team").filter((x) => typeof x === "string"),
		}),
	);
}

export async function createTemplateFormAction(formData: FormData) {
	const serviceTypeId = str(formData, "serviceTypeId");
	await run(
		formData,
		`/services/types/${serviceTypeId}?tab=templates`,
		async (user) => {
			const { id } = await _createTemplate(user, {
				serviceTypeId,
				name: str(formData, "name"),
			});
			return `/services/templates/${id}`;
		},
	);
}

export async function saveTemplateFromPlanFormAction(formData: FormData) {
	const planId = str(formData, "planId");
	await run(formData, `/services/${planId}`, async (user) => {
		const { id } = await _saveTemplateFromPlan(user, {
			planId,
			name: str(formData, "name"),
		});
		return `/services/templates/${id}`;
	});
}

export async function renameTemplateFormAction(formData: FormData) {
	const id = str(formData, "id");
	await run(formData, `/services/templates/${id}`, (user) =>
		_renameTemplate(user, {
			id,
			name: str(formData, "name"),
			notes: opt(formData, "notes"),
		}),
	);
}

export async function deleteTemplateFormAction(formData: FormData) {
	await run(formData, "/services", async (user) => {
		const { serviceTypeId } = await _deleteTemplate(user, {
			id: str(formData, "id"),
		});
		return `/services/types/${serviceTypeId}?tab=templates`;
	});
}

export async function addTemplateItemFormAction(formData: FormData) {
	const templateId = str(formData, "templateId");
	await run(formData, `/services/templates/${templateId}`, (user) =>
		_addTemplateItem(user, {
			templateId,
			itemType: str(formData, "itemType"),
			title: str(formData, "title"),
			length: opt(formData, "length"),
			notes: opt(formData, "notes"),
		}),
	);
}

export async function updateTemplateItemFormAction(formData: FormData) {
	await run(formData, "/services", (user) =>
		_updateTemplateItem(user, {
			id: str(formData, "id"),
			itemType: str(formData, "itemType"),
			title: str(formData, "title"),
			length: opt(formData, "length"),
			notes: opt(formData, "notes"),
		}),
	);
}

export async function removeTemplateItemFormAction(formData: FormData) {
	await run(formData, "/services", (user) =>
		_removeTemplateItem(user, { id: str(formData, "id") }),
	);
}

export async function moveTemplateItemFormAction(formData: FormData) {
	await run(formData, "/services", (user) =>
		_moveTemplateItem(user, {
			id: str(formData, "id"),
			direction: str(formData, "direction"),
		}),
	);
}

export async function setTemplateNeedFormAction(formData: FormData) {
	const templateId = str(formData, "templateId");
	await run(formData, `/services/templates/${templateId}`, (user) =>
		_setTemplateNeed(user, {
			templateId,
			positionId: str(formData, "positionId"),
			needed: str(formData, "needed"),
		}),
	);
}

/** One Save for every position's number (inputs named need:<positionId>). */
export async function setTemplateNeedsFormAction(formData: FormData) {
	const templateId = str(formData, "templateId");
	await run(
		formData,
		`/services/templates/${templateId}#team`,
		async (user) => {
			for (const [key, value] of formData.entries()) {
				if (!key.startsWith("need:") || typeof value !== "string") continue;
				await _setTemplateNeed(user, {
					templateId,
					positionId: key.slice(5),
					needed: value === "" ? "0" : value,
				});
			}
		},
	);
}

export async function setPlanNeedFormAction(formData: FormData) {
	const planId = str(formData, "planId");
	await run(formData, `/services/${planId}?tab=teams`, (user) =>
		_setPlanNeed(user, {
			planId,
			positionId: str(formData, "positionId"),
			needed: str(formData, "needed"),
		}),
	);
}

export async function stepPlanNeedFormAction(formData: FormData) {
	const planId = str(formData, "planId");
	await run(formData, `/services/${planId}?tab=teams`, async (user) => {
		await _stepPlanNeed(user, {
			planId,
			positionId: str(formData, "positionId"),
			delta: str(formData, "delta"),
		});
	});
}

export async function newPlanFormAction(formData: FormData) {
	const serviceTypeId = str(formData, "serviceTypeId");
	await run(formData, `/services/new?type=${serviceTypeId}`, async (user) => {
		const count = Number(opt(formData, "count") ?? "1") || 1;
		const { planIds, skipped } = await _newPlans(user, {
			serviceTypeId,
			day: str(formData, "day"),
			count,
			everyWeeks: Number(opt(formData, "everyWeeks") ?? "1") || 1,
			time: opt(formData, "time"),
			seriesTitle: opt(formData, "seriesTitle"),
			title: opt(formData, "title"),
			templateId: opt(formData, "templateId"),
			// The form always sends checkinsShown with the box (docs/07 § 71).
			checkinsOn: str(formData, "checkinsShown")
				? formData.get("checkinsOn") === "on"
				: true,
		});
		// Series from the library (every plan) + this week's topic (only when
		// adding one plan) (docs/07 § 62).
		const seriesId = opt(formData, "seriesId");
		const topic =
			planIds.length === 1 && count === 1 ? opt(formData, "topic") : null;
		if (seriesId || topic) {
			for (const planId of planIds) {
				await _setPlanSeries(user, { planId, seriesId, topic });
			}
		}
		if (count === 1 && planIds.length === 1) return `/services/${planIds[0]}`;
		const made = `Added ${planIds.length} ${planIds.length === 1 ? "plan" : "plans"}.`;
		const skip = skipped.length
			? ` Skipped ${skipped.length} ${skipped.length === 1 ? "date that already has" : "dates that already have"} a plan.`
			: "";
		if (planIds.length === 0) {
			throw new ValidationError(
				"Every one of those dates already has a plan at that time.",
				[],
			);
		}
		return `/services?done=${encodeURIComponent(made + skip)}`;
	});
}

export async function setPlanCheckinsFormAction(formData: FormData) {
	const planId = str(formData, "planId");
	const on = str(formData, "on") === "1";
	await run(formData, `/services/${planId}`, async (user) => {
		await _setPlanCheckins(user, { planId, on });
		revalidatePath("/checkins", "layout");
		revalidatePath("/my/serving", "layout");
		return `/services/${planId}?done=${encodeURIComponent(on ? "Check-ins on for this service." : "Check-ins off for this service.")}`;
	});
}

export async function quickAddItemFormAction(formData: FormData) {
	const planId = str(formData, "planId");
	await run(formData, `/services/${planId}`, (user) =>
		_quickAddItem(user, {
			planId,
			itemType: str(formData, "itemType"),
			title: str(formData, "title"),
			length: opt(formData, "length"),
		}),
	);
}
