// Registration money, tracked by hand (docs/07 § 57).
// - registration.manage: add-ons, discounts, payment instructions and the
//   scholarship setting.
// - registration.payments: record / void payments and refunds, apply a
//   discount, give or take back a scholarship.
// - registration.edit: change an attendee's add-ons.
// Nothing here charges a card; leaders record what they received.

"use server";

import { addDays } from "date-fns";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { getChurchPlace } from "@/modules/calendar/queries";
import { failure, ok, type RegFormState, str } from "./form-helpers";
import { normalizeCode } from "./ledger";
import {
	addOnIdSchema,
	addOnSchema,
	adjustmentIdSchema,
	applyDiscountSchema,
	discountIdSchema,
	discountSchema,
	moveAddOnSchema,
	paymentIdSchema,
	paymentSettingsSchema,
	recordPaymentSchema,
	registrantAddOnsSchema,
	scholarshipSchema,
	updateAddOnSchema,
	updateDiscountSchema,
} from "./money-schema";
import { parseCost } from "./rules";

function cents(text: string, field: string, required = false): number | null {
	const c = parseCost(text);
	if (c === "invalid" || (required && c === null)) {
		const message = required
			? "Write an amount like 150 or 75.50."
			: "Write the price like 150 or 75.50.";
		throw new ValidationError(message, [{ path: [field], message }]);
	}
	return c;
}

async function loadRegistration(id: string) {
	const r = await db.registration.findFirst({
		where: { id, deletedAt: null },
		select: { id: true },
	});
	if (!r) throw new NotFoundError("Registration", id);
	return r;
}

async function loadSubmission(id: string) {
	const s = await db.registrationSubmission.findFirst({
		where: { id, registration: { deletedAt: null } },
		select: { id: true, number: true, registrationId: true },
	});
	if (!s) throw new NotFoundError("Registration", id);
	return s;
}

// ─── Add-ons ───────────────────────────────────────────────────────────────

export async function _addAddOn(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = addOnSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadRegistration(f.registrationId);
	const price = cents(f.price, "price");
	const last = await db.registrationAddOn.aggregate({
		where: { registrationId: f.registrationId },
		_max: { sortOrder: true },
	});
	return db.$transaction(async (tx) => {
		const row = await tx.registrationAddOn.create({
			data: {
				registrationId: f.registrationId,
				name: f.name,
				description: f.description ?? null,
				priceCents: price,
				capacity: f.capacity ?? null,
				sortOrder: (last._max.sortOrder ?? 0) + 1,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.add_on_added",
				entityType: "Registration",
				entityId: f.registrationId,
				metadata: { name: f.name, priceCents: price },
			},
			tx,
		);
		return row;
	});
}

async function loadAddOn(id: string) {
	const a = await db.registrationAddOn.findFirst({
		where: { id, isActive: true, registration: { deletedAt: null } },
	});
	if (!a) throw new NotFoundError("Add-on", id);
	return a;
}

/** Edit an add-on. People who already took it keep the price they saw. */
export async function _updateAddOn(user: AppUser, input: unknown) {
	const { id, ...f } = updateAddOnSchema.parse(input);
	requirePermission(user, "registration.manage");
	const a = await loadAddOn(id);
	const price = cents(f.price, "price");
	await db.$transaction(async (tx) => {
		await tx.registrationAddOn.update({
			where: { id },
			data: {
				name: f.name,
				description: f.description ?? null,
				priceCents: price,
				capacity: f.capacity ?? null,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.add_on_updated",
				entityType: "Registration",
				entityId: a.registrationId,
				metadata: { id, name: f.name, priceCents: price },
			},
			tx,
		);
	});
}

/** Hide an add-on. People who already took it keep it. */
export async function _removeAddOn(user: AppUser, input: unknown) {
	const { id } = addOnIdSchema.parse(input);
	requirePermission(user, "registration.manage");
	const a = await loadAddOn(id);
	await db.$transaction(async (tx) => {
		await tx.registrationAddOn.update({
			where: { id },
			data: { isActive: false },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.add_on_removed",
				entityType: "Registration",
				entityId: a.registrationId,
				metadata: { id, name: a.name },
			},
			tx,
		);
	});
}

export async function _moveAddOn(user: AppUser, input: unknown) {
	const { id, direction } = moveAddOnSchema.parse(input);
	requirePermission(user, "registration.manage");
	const a = await loadAddOn(id);
	const list = await db.registrationAddOn.findMany({
		where: { registrationId: a.registrationId, isActive: true },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: { id: true },
	});
	const i = list.findIndex((x) => x.id === id);
	const j = direction === "up" ? i - 1 : i + 1;
	if (j < 0 || j >= list.length) return;
	[list[i], list[j]] = [list[j], list[i]];
	await db.$transaction(
		list.map((x, n) =>
			db.registrationAddOn.update({
				where: { id: x.id },
				data: { sortOrder: n + 1 },
			}),
		),
	);
}

/**
 * A leader changes one attendee's add-ons (limits aren't checked: a
 * leader's call). Kept add-ons keep their price; new ones take today's.
 */
export async function _setRegistrantAddOns(user: AppUser, input: unknown) {
	const f = registrantAddOnsSchema.parse(input);
	requirePermission(user, "registration.edit");
	const x = await db.registrant.findFirst({
		where: { id: f.registrantId, registration: { deletedAt: null } },
		select: {
			id: true,
			personId: true,
			registrationId: true,
			addOns: { select: { addOnId: true } },
		},
	});
	if (!x) throw new NotFoundError("Registrant", f.registrantId);
	const want = [...new Set(f.addOnIds)];
	const have = x.addOns.map((a) => a.addOnId);
	const add = want.filter((id) => !have.includes(id));
	const drop = have.filter((id) => !want.includes(id));
	const available = await db.registrationAddOn.findMany({
		where: {
			registrationId: x.registrationId,
			isActive: true,
			id: { in: add },
		},
		select: { id: true, priceCents: true },
	});
	if (available.length !== add.length) {
		throw new ValidationError("That add-on isn't available.", [
			{ path: ["addOnIds"], message: "That add-on isn't available." },
		]);
	}
	if (!add.length && !drop.length) return;
	await db.$transaction(async (tx) => {
		if (drop.length) {
			await tx.registrantAddOn.deleteMany({
				where: { registrantId: x.id, addOnId: { in: drop } },
			});
		}
		if (available.length) {
			await tx.registrantAddOn.createMany({
				data: available.map((a) => ({
					registrantId: x.id,
					addOnId: a.id,
					priceCents: a.priceCents,
				})),
			});
		}
		await audit(
			{
				actorUserId: user.id,
				action: "registrant.add_ons_changed",
				entityType: "Registration",
				entityId: x.registrationId,
				metadata: { personId: x.personId, added: add, removed: drop },
			},
			tx,
		);
	});
}

// ─── Discounts ─────────────────────────────────────────────────────────────

async function discountFields(
	registrationId: string,
	f: {
		name: string;
		code: string;
		kind: "amount" | "percent";
		value: string;
		maxUses?: number;
		expiresOn?: string;
	},
	exceptId?: string,
) {
	let amountCents: number | null = null;
	let percent: number | null = null;
	if (f.kind === "amount") {
		amountCents = cents(f.value, "value", true);
	} else {
		const n = Number(f.value.replace(/%$/, ""));
		if (!Number.isInteger(n) || n < 1 || n > 100) {
			const message = "A whole percent from 1 to 100.";
			throw new ValidationError(message, [{ path: ["value"], message }]);
		}
		percent = n;
	}
	const code = normalizeCode(f.code) || null;
	if (code) {
		const clash = await db.registrationDiscount.findFirst({
			where: {
				registrationId,
				code,
				isActive: true,
				...(exceptId ? { id: { not: exceptId } } : {}),
			},
			select: { id: true },
		});
		if (clash)
			throw new ConflictError("Another discount already uses that code.");
	}
	let expiresAt: Date | null = null;
	if (f.expiresOn) {
		// Works through the end of that church-local day.
		const { timezone } = await getChurchPlace();
		expiresAt = addDays(fromCampusLocal(`${f.expiresOn}T00:00`, timezone), 1);
	}
	return {
		name: f.name,
		code,
		kind: f.kind,
		amountCents,
		percent,
		maxUses: f.maxUses ?? null,
		expiresAt,
	};
}

export async function _addDiscount(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = discountSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadRegistration(f.registrationId);
	const data = await discountFields(f.registrationId, f);
	return db.$transaction(async (tx) => {
		const row = await tx.registrationDiscount.create({
			data: { registrationId: f.registrationId, ...data },
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.discount_added",
				entityType: "Registration",
				entityId: f.registrationId,
				metadata: { name: data.name, code: data.code },
			},
			tx,
		);
		return row;
	});
}

async function loadDiscount(id: string) {
	const d = await db.registrationDiscount.findFirst({
		where: { id, isActive: true, registration: { deletedAt: null } },
	});
	if (!d) throw new NotFoundError("Discount", id);
	return d;
}

/** Edit a discount. Registrations already using it change with it. */
export async function _updateDiscount(user: AppUser, input: unknown) {
	const { id, ...f } = updateDiscountSchema.parse(input);
	requirePermission(user, "registration.manage");
	const d = await loadDiscount(id);
	const data = await discountFields(d.registrationId, f, id);
	await db.$transaction(async (tx) => {
		await tx.registrationDiscount.update({ where: { id }, data });
		// Keep the registrations using it in step with the new amount.
		await tx.registrationAdjustment.updateMany({
			where: { discountId: id, removedAt: null },
			data: {
				label: data.name,
				amountCents: data.amountCents,
				percent: data.percent,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.discount_updated",
				entityType: "Registration",
				entityId: d.registrationId,
				metadata: { id, name: data.name, code: data.code },
			},
			tx,
		);
	});
}

/** Turn a discount off. Registrations that already used it keep it. */
export async function _removeDiscount(user: AppUser, input: unknown) {
	const { id } = discountIdSchema.parse(input);
	requirePermission(user, "registration.manage");
	const d = await loadDiscount(id);
	await db.$transaction(async (tx) => {
		await tx.registrationDiscount.update({
			where: { id },
			data: { isActive: false },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.discount_removed",
				entityType: "Registration",
				entityId: d.registrationId,
				metadata: { id, name: d.name },
			},
			tx,
		);
	});
}

export async function _setPaymentSettings(user: AppUser, input: unknown) {
	const f = paymentSettingsSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadRegistration(f.id);
	await db.registration.update({
		where: { id: f.id },
		data: {
			paymentInstructions: f.paymentInstructions ?? null,
			scholarshipsEnabled: f.scholarshipsEnabled,
			scholarshipInfo: f.scholarshipInfo ?? null,
		},
	});
}

// ─── Payments, discounts and scholarships on one registration ──────────────

export async function _recordPayment(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = recordPaymentSchema.parse(input);
	requirePermission(user, "registration.payments");
	const s = await loadSubmission(f.submissionId);
	const amountCents = cents(f.amount, "amount", true) as number;
	return db.$transaction(async (tx) => {
		const row = await tx.registrationPayment.create({
			data: {
				submissionId: s.id,
				kind: f.kind,
				method: f.method,
				amountCents,
				receivedOn: new Date(`${f.receivedOn}T12:00:00Z`),
				reference: f.reference ?? null,
				note: f.note ?? null,
				recordedByUserId: user.id,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action:
					f.kind === "refund"
						? "registration.refund_recorded"
						: "registration.payment_recorded",
				entityType: "Registration",
				entityId: s.registrationId,
				metadata: {
					number: s.number,
					amountCents,
					method: f.method,
				},
			},
			tx,
		);
		return row;
	});
}

/** Void a payment typed in by mistake. It stays on the record, crossed out. */
export async function _voidPayment(user: AppUser, input: unknown) {
	const { id } = paymentIdSchema.parse(input);
	requirePermission(user, "registration.payments");
	const p = await db.registrationPayment.findFirst({
		where: { id, submission: { registration: { deletedAt: null } } },
		include: { submission: { select: { number: true, registrationId: true } } },
	});
	if (!p) throw new NotFoundError("Payment", id);
	if (p.voidedAt) return;
	await db.$transaction(async (tx) => {
		await tx.registrationPayment.update({
			where: { id },
			data: { voidedAt: new Date(), voidedByUserId: user.id },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.payment_voided",
				entityType: "Registration",
				entityId: p.submission.registrationId,
				metadata: {
					number: p.submission.number,
					amountCents: p.amountCents,
					kind: p.kind,
				},
			},
			tx,
		);
	});
}

/** A leader applies any of the registration's discounts (code or not). */
export async function _applyDiscount(user: AppUser, input: unknown) {
	const f = applyDiscountSchema.parse(input);
	requirePermission(user, "registration.payments");
	const s = await loadSubmission(f.submissionId);
	const d = await db.registrationDiscount.findFirst({
		where: {
			id: f.discountId,
			registrationId: s.registrationId,
			isActive: true,
		},
	});
	if (!d) throw new NotFoundError("Discount", f.discountId);
	const already = await db.registrationAdjustment.findFirst({
		where: { submissionId: s.id, discountId: d.id, removedAt: null },
		select: { id: true },
	});
	if (already) throw new ConflictError("That discount is already applied.");
	await db.$transaction(async (tx) => {
		await tx.registrationAdjustment.create({
			data: {
				submissionId: s.id,
				kind: "discount",
				label: d.name,
				discountId: d.id,
				amountCents: d.kind === "amount" ? d.amountCents : null,
				percent: d.kind === "percent" ? d.percent : null,
				createdByUserId: user.id,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.discount_applied",
				entityType: "Registration",
				entityId: s.registrationId,
				metadata: { number: s.number, discount: d.name },
			},
			tx,
		);
	});
}

export async function _grantScholarship(user: AppUser, input: unknown) {
	const f = scholarshipSchema.parse(input);
	requirePermission(user, "registration.payments");
	const s = await loadSubmission(f.submissionId);
	const amountCents = cents(f.amount, "amount", true) as number;
	await db.$transaction(async (tx) => {
		await tx.registrationAdjustment.create({
			data: {
				submissionId: s.id,
				kind: "scholarship",
				label: "Scholarship",
				amountCents,
				note: f.note ?? null,
				createdByUserId: user.id,
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.scholarship_given",
				entityType: "Registration",
				entityId: s.registrationId,
				metadata: { number: s.number, amountCents },
			},
			tx,
		);
	});
}

/** Take back a discount or scholarship (kept on the record as removed). */
export async function _removeAdjustment(user: AppUser, input: unknown) {
	const { id } = adjustmentIdSchema.parse(input);
	requirePermission(user, "registration.payments");
	const a = await db.registrationAdjustment.findFirst({
		where: { id, submission: { registration: { deletedAt: null } } },
		include: { submission: { select: { number: true, registrationId: true } } },
	});
	if (!a) throw new NotFoundError("Adjustment", id);
	if (a.removedAt) return;
	await db.$transaction(async (tx) => {
		await tx.registrationAdjustment.update({
			where: { id },
			data: { removedAt: new Date() },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.adjustment_removed",
				entityType: "Registration",
				entityId: a.submission.registrationId,
				metadata: {
					number: a.submission.number,
					kind: a.kind,
					label: a.label,
				},
			},
			tx,
		);
	});
}

// ─── Form actions ──────────────────────────────────────────────────────────

function revalidate(registrationId: string) {
	revalidatePath(`/registrations/${registrationId}`, "layout");
}

function addOnFields(formData: FormData) {
	return {
		name: str(formData, "name"),
		description: str(formData, "description"),
		price: str(formData, "price"),
		capacity: str(formData, "capacity"),
	};
}

export async function addAddOnFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	const registrationId = str(formData, "registrationId");
	try {
		await _addAddOn(user, { registrationId, ...addOnFields(formData) });
	} catch (err) {
		return failure(err, prev);
	}
	revalidate(registrationId);
	return ok(prev);
}

export async function updateAddOnFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	try {
		await _updateAddOn(user, {
			id: str(formData, "id"),
			...addOnFields(formData),
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidate(str(formData, "registrationId"));
	return ok(prev);
}

export async function removeAddOnFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _removeAddOn(user, { id: str(formData, "id") });
	revalidate(str(formData, "registrationId"));
}

export async function moveAddOnFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _moveAddOn(user, {
		id: str(formData, "id"),
		direction: str(formData, "direction"),
	});
	revalidate(str(formData, "registrationId"));
}

export async function setRegistrantAddOnsFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _setRegistrantAddOns(user, {
		registrantId: str(formData, "registrantId"),
		addOnIds: formData
			.getAll("addOnIds")
			.filter((v): v is string => typeof v === "string"),
	});
	revalidate(str(formData, "registrationId"));
}

function discountFormFields(formData: FormData) {
	return {
		name: str(formData, "name"),
		code: str(formData, "code"),
		kind: str(formData, "kind"),
		value: str(formData, "value"),
		maxUses: str(formData, "maxUses"),
		expiresOn: str(formData, "expiresOn"),
	};
}

export async function addDiscountFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	const registrationId = str(formData, "registrationId");
	try {
		await _addDiscount(user, {
			registrationId,
			...discountFormFields(formData),
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidate(registrationId);
	return ok(prev);
}

export async function updateDiscountFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	try {
		await _updateDiscount(user, {
			id: str(formData, "id"),
			...discountFormFields(formData),
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidate(str(formData, "registrationId"));
	return ok(prev);
}

export async function removeDiscountFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _removeDiscount(user, { id: str(formData, "id") });
	revalidate(str(formData, "registrationId"));
}

export async function savePaymentSettingsFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	try {
		await _setPaymentSettings(user, {
			id,
			paymentInstructions: str(formData, "paymentInstructions"),
			scholarshipsEnabled: formData.get("scholarshipsEnabled") === "on",
			scholarshipInfo: str(formData, "scholarshipInfo"),
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidate(id);
	return { ...ok(prev), error: undefined };
}

export async function recordPaymentFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	try {
		await _recordPayment(user, {
			submissionId: str(formData, "submissionId"),
			kind: str(formData, "kind") || "payment",
			method: str(formData, "method"),
			amount: str(formData, "amount"),
			receivedOn: str(formData, "receivedOn"),
			reference: str(formData, "reference"),
			note: str(formData, "note"),
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidate(str(formData, "registrationId"));
	return ok(prev);
}

export async function voidPaymentFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _voidPayment(user, { id: str(formData, "id") });
	revalidate(str(formData, "registrationId"));
}

export async function applyDiscountFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	try {
		await _applyDiscount(user, {
			submissionId: str(formData, "submissionId"),
			discountId: str(formData, "discountId"),
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidate(str(formData, "registrationId"));
	return ok(prev);
}

export async function grantScholarshipFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	try {
		await _grantScholarship(user, {
			submissionId: str(formData, "submissionId"),
			amount: str(formData, "amount"),
			note: str(formData, "note"),
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidate(str(formData, "registrationId"));
	return ok(prev);
}

export async function removeAdjustmentFormAction(formData: FormData) {
	const user = await getCurrentUser();
	await _removeAdjustment(user, { id: str(formData, "id") });
	revalidate(str(formData, "registrationId"));
}
