// Sermon series library (docs/07 § 62): set a series' art and title once,
// then add it to as many weeks as you like, each with its own topic.
//
// Permissions (docs/04): everything here → serviceplan.update (the same
// people who edit plans). Art is cropped to 16:9 on the phone; the server
// checks it's a JPEG and stores the object key only.

"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionResult, toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { deleteObject, isStorageConfigured, putObject } from "@/lib/storage/s3";
import { MAX_EVENT_IMAGE_BYTES } from "@/modules/calendar/image-limits";
import {
	addWeeksSchema,
	createSeriesSchema,
	planSeriesSchema,
	seriesActiveSchema,
	topicsSchema,
	updateSeriesSchema,
} from "./series-schema";

const PERM = "serviceplan.update" as const;

async function liveSeries(id: string) {
	const s = await db.sermonSeries.findUnique({
		where: { id },
		select: { id: true, title: true, imageKey: true, isActive: true },
	});
	if (!s) throw new NotFoundError("SermonSeries", id);
	return s;
}

export async function _createSeries(user: AppUser, input: unknown) {
	requirePermission(user, PERM);
	const v = createSeriesSchema.parse(input);
	const row = await db.sermonSeries.create({
		data: { title: v.title, description: v.description },
		select: { id: true },
	});
	await audit({
		actorUserId: user.id,
		action: "series.created",
		entityType: "SermonSeries",
		entityId: row.id,
		metadata: { title: v.title },
	});
	return row;
}

export async function _updateSeries(user: AppUser, input: unknown) {
	requirePermission(user, PERM);
	const v = updateSeriesSchema.parse(input);
	await liveSeries(v.id);
	await db.$transaction([
		db.sermonSeries.update({
			where: { id: v.id },
			data: { title: v.title, description: v.description },
		}),
		// Lists and printouts read the copy on each plan.
		db.servicePlan.updateMany({
			where: { seriesId: v.id },
			data: { seriesTitle: v.title },
		}),
	]);
	return { id: v.id };
}

export async function _setSeriesActive(user: AppUser, input: unknown) {
	requirePermission(user, PERM);
	const v = seriesActiveSchema.parse(input);
	await liveSeries(v.id);
	await db.sermonSeries.update({
		where: { id: v.id },
		data: { isActive: v.active },
	});
	await audit({
		actorUserId: user.id,
		action: v.active ? "series.restored" : "series.archived",
		entityType: "SermonSeries",
		entityId: v.id,
	});
	return { id: v.id };
}

/** Put a plan in a series (or take it out), with this week's topic. */
export async function _setPlanSeries(user: AppUser, input: unknown) {
	requirePermission(user, PERM);
	const v = planSeriesSchema.parse(input);
	const plan = await db.servicePlan.findFirst({
		where: { id: v.planId, deletedAt: null },
		select: { id: true },
	});
	if (!plan) throw new NotFoundError("ServicePlan", v.planId);
	const series = v.seriesId ? await liveSeries(v.seriesId) : null;
	await db.servicePlan.update({
		where: { id: plan.id },
		data: {
			seriesId: series?.id ?? null,
			seriesTitle: series?.title ?? null,
			topic: v.topic,
		},
	});
	return { planId: plan.id };
}

/** Add a series to several weeks at once. */
export async function _addSeriesToPlans(user: AppUser, input: unknown) {
	requirePermission(user, PERM);
	const v = addWeeksSchema.parse(input);
	const series = await liveSeries(v.seriesId);
	if (!series.isActive)
		throw new ValidationError("Restore this series before adding weeks.");
	const r = await db.servicePlan.updateMany({
		where: { id: { in: [...new Set(v.planIds)] }, deletedAt: null },
		data: { seriesId: series.id, seriesTitle: series.title },
	});
	await audit({
		actorUserId: user.id,
		action: "series.weeks_added",
		entityType: "SermonSeries",
		entityId: series.id,
		metadata: { count: r.count },
	});
	return { added: r.count };
}

/** Save each week's topic from the series page. */
export async function _setSeriesTopics(user: AppUser, input: unknown) {
	requirePermission(user, PERM);
	const v = topicsSchema.parse(input);
	await liveSeries(v.seriesId);
	await db.$transaction(
		v.topics.map((t) =>
			db.servicePlan.updateMany({
				where: { id: t.planId, seriesId: v.seriesId, deletedAt: null },
				data: { topic: t.topic },
			}),
		),
	);
	return { saved: v.topics.length };
}

// ─── Series art ────────────────────────────────────────────────────────────

const isJpeg = (b: Uint8Array) =>
	b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

export async function _setSeriesImage(
	user: AppUser,
	input: { seriesId: string; bytes: Uint8Array },
	{
		store = putObject,
		remove = deleteObject,
	}: { store?: typeof putObject; remove?: typeof deleteObject } = {},
): Promise<{ key: string }> {
	requirePermission(user, PERM);
	if (
		input.bytes.length === 0 ||
		input.bytes.length > MAX_EVENT_IMAGE_BYTES ||
		!isJpeg(input.bytes)
	) {
		throw new ValidationError(
			"That picture couldn't be used. Try a different one.",
			[{ path: ["image"], message: "JPEG up to 1.5 MB" }],
		);
	}
	const s = await liveSeries(String(input.seriesId));
	if (!isStorageConfigured())
		throw new ForbiddenError("Picture storage isn't set up yet.");
	const key = `series/${s.id}/${randomUUID()}.jpg`;
	await store(key, input.bytes, "image/jpeg");
	await db.sermonSeries.update({
		where: { id: s.id },
		data: { imageKey: key },
	});
	if (s.imageKey) await remove(s.imageKey);
	return { key };
}

export async function _removeSeriesImage(
	user: AppUser,
	seriesId: string,
	{ remove = deleteObject }: { remove?: typeof deleteObject } = {},
): Promise<void> {
	requirePermission(user, PERM);
	const s = await liveSeries(seriesId);
	if (!s.imageKey) return;
	await db.sermonSeries.update({
		where: { id: s.id },
		data: { imageKey: null },
	});
	await remove(s.imageKey);
}

export async function uploadSeriesImageAction(
	formData: FormData,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		const seriesId = String(formData.get("seriesId") ?? "");
		const file = formData.get("image");
		if (!(file instanceof Blob))
			throw new ValidationError("Choose a picture first.", []);
		await _setSeriesImage(user, {
			seriesId,
			bytes: new Uint8Array(await file.arrayBuffer()),
		});
		revalidatePath("/services", "layout");
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}

export async function removeSeriesImageAction(
	seriesId: string,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		await _removeSeriesImage(user, seriesId);
		revalidatePath("/services", "layout");
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}

// ─── Form actions ──────────────────────────────────────────────────────────

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

function back(formData: FormData, fallback: string): string {
	const b = str(formData, "back");
	return /^\/services(\/[\w-]+)*(\?[\w=&%-]*)?$/.test(b) ? b : fallback;
}

async function run(
	formData: FormData,
	fallback: string,
	fn: (user: AppUser) => Promise<{ to?: string; done?: string }>,
): Promise<never> {
	const user = await getCurrentUser();
	let to = back(formData, fallback);
	let note = "";
	try {
		const r = await fn(user);
		if (r?.to) to = r.to;
		if (r?.done) note = `done=${encodeURIComponent(r.done)}`;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		note = `msg=${encodeURIComponent(e.error.issues?.[0]?.message ?? e.error.message)}`;
	}
	revalidatePath("/services", "layout");
	redirect(note ? `${to}${to.includes("?") ? "&" : "?"}${note}` : to);
}

export async function createSeriesFormAction(formData: FormData) {
	return run(formData, "/services/series/new", async (u) => {
		const r = await _createSeries(u, {
			title: str(formData, "title"),
			description: str(formData, "description") || undefined,
		});
		return { to: `/services/series/${r.id}` };
	});
}

export async function updateSeriesFormAction(formData: FormData) {
	const id = str(formData, "id");
	return run(formData, `/services/series/${id}`, async (u) => {
		await _updateSeries(u, {
			id,
			title: str(formData, "title"),
			description: str(formData, "description") || undefined,
		});
		return { done: "Saved." };
	});
}

export async function setSeriesActiveFormAction(formData: FormData) {
	const id = str(formData, "id");
	return run(formData, `/services/series/${id}`, async (u) => {
		const active = str(formData, "active") === "1";
		await _setSeriesActive(u, { id, active });
		return { done: active ? "Series restored." : "Series archived." };
	});
}

export async function setPlanSeriesFormAction(formData: FormData) {
	const planId = str(formData, "planId");
	return run(formData, `/services/${planId}`, async (u) => {
		await _setPlanSeries(u, {
			planId,
			seriesId: str(formData, "seriesId") || null,
			topic: str(formData, "topic"),
		});
		return { done: "Series saved." };
	});
}

export async function addSeriesToPlansFormAction(formData: FormData) {
	const seriesId = str(formData, "seriesId");
	return run(formData, `/services/series/${seriesId}`, async (u) => {
		const r = await _addSeriesToPlans(u, {
			seriesId,
			planIds: formData.getAll("planId").map(String),
		});
		return {
			done: `Added to ${r.added} ${r.added === 1 ? "week" : "weeks"}.`,
		};
	});
}

export async function setSeriesTopicsFormAction(formData: FormData) {
	const seriesId = str(formData, "seriesId");
	return run(formData, `/services/series/${seriesId}`, async (u) => {
		const topics = formData
			.getAll("planId")
			.map(String)
			.map((planId) => ({ planId, topic: str(formData, `topic-${planId}`) }));
		await _setSeriesTopics(u, { seriesId, topics });
		return { done: "Topics saved." };
	});
}

/** Take one week out of the series (from the series page). */
export async function removePlanFromSeriesFormAction(formData: FormData) {
	const seriesId = str(formData, "seriesId");
	return run(formData, `/services/series/${seriesId}`, async (u) => {
		await _setPlanSeries(u, {
			planId: str(formData, "removePlanId"),
			seriesId: null,
			topic: null,
		});
		return { done: "Taken out of the series." };
	});
}
