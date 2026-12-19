// Announcements & pages (docs/07 § 110): staff write them (pages.manage).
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
import { type AppUser, getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { deleteObject, isStorageConfigured, putObject } from "@/lib/storage/s3";
import { MAX_EVENT_IMAGE_BYTES } from "@/modules/calendar/image-limits";
import { getChurchPlace } from "@/modules/calendar/queries";
import { freeSlug, slugify } from "./rules";
import { pageIdSchema, savePageSchema } from "./schema";

/** Create (no id) or change a page. Returns its id and web address. */
export async function _savePage(
	user: AppUser,
	input: unknown,
): Promise<{ id: string; slug: string }> {
	const f = savePageSchema.parse(input);
	requirePermission(user, "pages.manage");
	const { timezone } = await getChurchPlace();
	const before = f.id
		? await db.churchPage.findFirst({
				where: { id: f.id, deletedAt: null },
				select: { id: true, slug: true, visibility: true },
			})
		: null;
	if (f.id && !before) throw new NotFoundError("Page", f.id);

	let slug = f.slug ?? before?.slug;
	if (slug) {
		const clash = await db.churchPage.findFirst({
			where: { slug, NOT: { id: f.id ?? "" } },
			select: { id: true },
		});
		if (clash) {
			throw new ValidationError("Another page already uses that web address.", [
				{ path: ["slug"], message: "Pick a different web address." },
			]);
		}
	} else {
		const base = slugify(f.title);
		const taken = await db.churchPage.findMany({
			where: { slug: { startsWith: base } },
			select: { slug: true },
		});
		slug = freeSlug(base, new Set(taken.map((t) => t.slug)));
	}

	const data = {
		slug,
		title: f.title,
		summary: f.summary,
		body: f.body.trim(),
		buttonLabel: f.buttonUrl ? f.buttonLabel : null,
		buttonUrl: f.buttonUrl,
		visibility: f.visibility,
		onHome: f.onHome,
		homeFrom: f.homeFrom
			? fromCampusLocal(`${f.homeFrom}T00:00`, timezone)
			: null,
		homeUntil: f.homeUntil
			? fromCampusLocal(`${f.homeUntil}T23:59:59`, timezone)
			: null,
		sortOrder: f.sortOrder,
		updatedByUserId: user.id,
	};
	return db.$transaction(async (tx) => {
		const row = before
			? await tx.churchPage.update({
					where: { id: before.id },
					data,
					select: { id: true, slug: true },
				})
			: await tx.churchPage.create({
					data: { ...data, createdByUserId: user.id },
					select: { id: true, slug: true },
				});
		await audit(
			{
				actorUserId: user.id,
				action: before ? "page.updated" : "page.created",
				entityType: "ChurchPage",
				entityId: row.id,
				metadata: {
					title: f.title,
					visibility: f.visibility,
					...(before && before.visibility !== f.visibility
						? { visibilityFrom: before.visibility }
						: {}),
				},
			},
			tx,
		);
		return row;
	});
}

export async function _deletePage(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id } = pageIdSchema.parse(input);
	requirePermission(user, "pages.manage");
	const p = await db.churchPage.findFirst({
		where: { id, deletedAt: null },
		select: { id: true, title: true, slug: true },
	});
	if (!p) throw new NotFoundError("Page", id);
	await db.$transaction(async (tx) => {
		// Free the web address so a new page can use it.
		await tx.churchPage.update({
			where: { id },
			data: {
				deletedAt: new Date(),
				slug: `${p.slug}-deleted-${Date.now().toString(36)}`,
				visibility: "private",
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "page.deleted",
				entityType: "ChurchPage",
				entityId: id,
				metadata: { title: p.title },
			},
			tx,
		);
	});
}

// ─── Picture ────────────────────────────────────────────────────────────

function isJpeg(b: Uint8Array): boolean {
	return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

export async function _setPageImage(
	user: AppUser,
	input: { pageId: string; bytes: Uint8Array },
	{
		store = putObject,
		remove = deleteObject,
		configured = isStorageConfigured,
	}: {
		store?: typeof putObject;
		remove?: typeof deleteObject;
		configured?: () => boolean;
	} = {},
): Promise<{ key: string }> {
	const { id } = pageIdSchema.parse({ id: input.pageId });
	requirePermission(user, "pages.manage");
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
	const p = await db.churchPage.findFirst({
		where: { id, deletedAt: null },
		select: { imageKey: true },
	});
	if (!p) throw new NotFoundError("Page", id);
	if (!configured())
		throw new ForbiddenError("Picture storage isn't set up yet.");
	const key = `pages/${id}/${randomUUID()}.jpg`;
	await store(key, input.bytes, "image/jpeg");
	await db.$transaction(async (tx) => {
		await tx.churchPage.update({ where: { id }, data: { imageKey: key } });
		await audit(
			{
				actorUserId: user.id,
				action: "page.image_changed",
				entityType: "ChurchPage",
				entityId: id,
			},
			tx,
		);
	});
	if (p.imageKey) await remove(p.imageKey);
	return { key };
}

export async function _removePageImage(
	user: AppUser,
	input: unknown,
	{ remove = deleteObject }: { remove?: typeof deleteObject } = {},
): Promise<void> {
	const { id } = pageIdSchema.parse(input);
	requirePermission(user, "pages.manage");
	const p = await db.churchPage.findFirst({
		where: { id, deletedAt: null },
		select: { imageKey: true },
	});
	if (!p) throw new NotFoundError("Page", id);
	if (!p.imageKey) return;
	await db.churchPage.update({ where: { id }, data: { imageKey: null } });
	await remove(p.imageKey);
}

// ─── Form wrappers ──────────────────────────────────────────────────────

function refresh() {
	revalidatePath("/announcements", "layout");
	revalidatePath("/my", "layout");
	revalidatePath("/news", "layout");
}

export type PageFormState = {
	attempt: number;
	error?: string;
	field?: string;
	values?: Record<string, string>;
};

const FIELDS = [
	"id",
	"title",
	"slug",
	"summary",
	"body",
	"buttonLabel",
	"buttonUrl",
	"visibility",
	"homeFrom",
	"homeUntil",
	"sortOrder",
] as const;

export async function savePageFormAction(
	prev: PageFormState,
	formData: FormData,
): Promise<PageFormState> {
	const values: Record<string, string> = {};
	for (const k of FIELDS) values[k] = String(formData.get(k) ?? "");
	values.onHome = formData.get("onHome") ? "on" : "";
	let saved: { id: string } | null = null;
	try {
		const user = await getCurrentUser();
		saved = await _savePage(user, {
			...values,
			id: values.id || undefined,
			onHome: values.onHome === "on",
		});
	} catch (err) {
		const r = toActionError(err);
		return {
			attempt: prev.attempt + 1,
			error: r.error.message,
			field: r.error.issues?.[0]?.path?.[0]?.toString(),
			values,
		};
	}
	refresh();
	redirect(`/announcements/${saved.id}?saved=1`);
}

export async function deletePageFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	await _deletePage(user, { id: String(formData.get("id") ?? "") });
	refresh();
	redirect("/announcements?deleted=1");
}

export async function uploadPageImageAction(
	formData: FormData,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		const file = formData.get("image");
		if (!(file instanceof Blob))
			throw new ValidationError("Choose a picture first.", []);
		await _setPageImage(user, {
			pageId: String(formData.get("pageId") ?? ""),
			bytes: new Uint8Array(await file.arrayBuffer()),
		});
		refresh();
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}

export async function removePageImageAction(
	pageId: string,
): Promise<ActionResult<null>> {
	try {
		const user = await getCurrentUser();
		await _removePageImage(user, { id: pageId });
		refresh();
		return { ok: true, data: null };
	} catch (err) {
		return toActionError(err);
	}
}
