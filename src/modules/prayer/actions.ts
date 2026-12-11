// Prayer requests (docs/07 § 49).
//
// Permissions (docs/04):
//   • send a request          → prayer.submit (everyone signed in; 5 an hour)
//   • mark prayed             → prayer.read (admin + staff + prayer partners, § 51)
//   • archive / restore       → prayer.manage (admin + staff; partners with Manage)

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { prayerAlertLater } from "./notify";
import { tooManyRecent } from "./rules";
import { prayerIdSchema, submitPrayerSchema } from "./schema";

const HOUR = 3600 * 1000;

export async function _submitPrayerRequest(
	user: AppUser,
	input: { body: string; wantsContact: boolean },
	now = new Date(),
): Promise<{ id: string }> {
	requirePermission(user, "prayer.submit");
	const data = submitPrayerSchema.parse(input);
	const recent = await db.prayerRequest.count({
		where: {
			userId: user.id,
			createdAt: { gte: new Date(now.getTime() - HOUR) },
		},
	});
	if (tooManyRecent(recent)) {
		throw new ValidationError(
			"You've sent several requests in the last hour. Please try again a little later.",
		);
	}
	const created = await db.prayerRequest.create({
		data: {
			userId: user.id,
			personId: user.personId,
			body: data.body,
			wantsContact: data.wantsContact,
		},
		select: { id: true },
	});
	await audit({
		actorUserId: user.id,
		action: "prayer.submitted",
		entityType: "PrayerRequest",
		entityId: created.id,
	});
	prayerAlertLater(created.id);
	return created;
}

async function findRequest(id: string) {
	const r = await db.prayerRequest.findUnique({
		where: { id },
		select: { id: true },
	});
	if (!r) throw new NotFoundError("That prayer request is gone.");
	return r;
}

export async function _setPrayed(
	user: AppUser,
	input: { id: string; prayed: boolean },
): Promise<void> {
	requirePermission(user, "prayer.read");
	const { id } = prayerIdSchema.parse({ id: input.id });
	await findRequest(id);
	await db.prayerRequest.update({
		where: { id },
		data: input.prayed
			? { prayedAt: new Date(), prayedById: user.id }
			: { prayedAt: null, prayedById: null },
	});
}

export async function _setArchived(
	user: AppUser,
	input: { id: string; archived: boolean },
): Promise<void> {
	requirePermission(user, "prayer.manage");
	const { id } = prayerIdSchema.parse({ id: input.id });
	await findRequest(id);
	await db.prayerRequest.update({
		where: { id },
		data: { archivedAt: input.archived ? new Date() : null },
	});
	await audit({
		actorUserId: user.id,
		action: input.archived ? "prayer.archived" : "prayer.restored",
		entityType: "PrayerRequest",
		entityId: id,
	});
}

// ─── Form actions ────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

export async function submitPrayerFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let msg: string | null = null;
	try {
		await _submitPrayerRequest(user, {
			body: str(formData, "body"),
			wantsContact: formData.get("wantsContact") === "on",
		});
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/my/prayer");
	redirect(
		msg ? `/my/prayer?msg=${encodeURIComponent(msg)}` : "/my/prayer?sent=1",
	);
}

function inboxBack(formData: FormData): string {
	const v = str(formData, "view");
	return v === "prayed" || v === "archived" ? `/prayer?view=${v}` : "/prayer";
}

async function inboxRun(
	formData: FormData,
	fn: (user: AppUser, id: string) => Promise<void>,
): Promise<never> {
	const user = await getCurrentUser();
	let msg: string | null = null;
	try {
		await fn(user, str(formData, "id"));
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.message;
	}
	revalidatePath("/prayer");
	revalidatePath("/");
	const to = inboxBack(formData);
	redirect(
		msg
			? `${to}${to.includes("?") ? "&" : "?"}msg=${encodeURIComponent(msg)}`
			: to,
	);
}

export async function markPrayedFormAction(formData: FormData) {
	return inboxRun(formData, (u, id) =>
		_setPrayed(u, { id, prayed: str(formData, "prayed") !== "0" }),
	);
}

export async function archivePrayerFormAction(formData: FormData) {
	return inboxRun(formData, (u, id) =>
		_setArchived(u, { id, archived: str(formData, "archived") !== "0" }),
	);
}
