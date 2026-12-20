// Registration writes (docs/07 § 31).
// - registration.manage: turn sign-ups on/off, settings, questions.
// - registration.edit: add people, cancel anyone, move off the waitlist.
// - registration.signup: sign up / cancel yourself and your own family.
// Sign-ups lock the registration row while counting, so two people can't
// both take the last spot.

"use server";

import { randomInt, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { safeMyReturn } from "@/lib/congregation";
import { formatInCampusTz, fromCampusLocal } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { emailEnabled, sendEmail } from "@/lib/email/send";
import { siteOrigin } from "@/lib/site-origin";
import { getChurchPlace } from "@/modules/calendar/queries";
import { describeTiming } from "@/modules/calendar/timing";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { guestPersonId, parseGuest } from "@/modules/guests/record";
import { getPublicEvent } from "@/modules/sharing/public";
import { alertStaff, applyConfirmTag, releaseConfirmTag } from "./automations";
import {
	approvedEmail,
	declinedEmail,
	type EmailEvent,
	promotedEmail,
	signupEmail,
} from "./emails";
import { type AgreementInput, checkAgreements } from "./extras-rules";
import { familyFor } from "./family";
import { failure, type RegFormState, str } from "./form-helpers";
import {
	infoEventSelect,
	liveRegistration,
	regInfo,
	regVisibility,
} from "./info";
import {
	addOnLeft,
	checkCode,
	type LedgerPerson,
	ledger,
	normalizeCode,
} from "./ledger";
import {
	dayKeyIn,
	limitProblem,
	makeTicketCode,
	parseLimit,
} from "./options-rules";
import {
	checkAnswers,
	formatCost,
	hasOptions,
	MULTI_SEP,
	needOf,
	parseCost,
	placeGroup,
	priceFor,
	promotable,
	type Question,
	resolveSelections,
	type SelectionLoad,
	STANDARD,
	signupWindow,
	WINDOW_MESSAGES,
} from "./rules";
import {
	addRegistrantsSchema,
	archiveRegistrationSchema,
	changeSelectionSchema,
	confirmationMessageSchema,
	createRegistrationSchema,
	declineSubmissionSchema,
	deleteRegistrationSchema,
	guestSignUpSchema,
	moveQuestionSchema,
	moveSelectionTypeSchema,
	publishRegistrationSchema,
	questionIdSchema,
	questionSchema,
	registrantIdSchema,
	registrationSettingsSchema,
	requiresApprovalSchema,
	selectionTypeIdSchema,
	selectionTypeSchema,
	setRegistrationClosedSchema,
	setRegistrationVisibilitySchema,
	signUpSchema,
	splitOptions,
	submissionIdSchema,
	updateQuestionSchema,
	updateSelectionTypeSchema,
} from "./schema";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

// ─── Settings ──────────────────────────────────────────────────────────────

export async function _createRegistration(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const { eventId } = createRegistrationSchema.parse(input);
	requirePermission(user, "registration.manage");
	const e = await db.event.findFirst({
		where: { id: eventId, deletedAt: null },
		select: {
			id: true,
			name: true,
			registration: { select: { id: true, deletedAt: true } },
		},
	});
	if (!e) throw new NotFoundError("Event", eventId);
	return db.$transaction(async (tx) => {
		let regId: string;
		if (e.registration && !e.registration.deletedAt) {
			return { id: e.registration.id };
		}
		if (e.registration) {
			// Turned off before: bring it back as it was.
			await tx.registration.update({
				where: { id: e.registration.id },
				data: { deletedAt: null },
			});
			regId = e.registration.id;
		} else {
			regId = (
				await tx.registration.create({
					data: { eventId, createdByUserId: user.id },
					select: { id: true },
				})
			).id;
		}
		await audit(
			{
				actorUserId: user.id,
				action: "registration.created",
				entityType: "Registration",
				entityId: regId,
				metadata: { eventId, event: e.name },
			},
			tx,
		);
		return { id: regId };
	});
}

async function loadRegistration(id: string) {
	const r = await db.registration.findFirst({
		where: { id, ...liveRegistration },
		include: { event: { select: infoEventSelect } },
	});
	if (!r) throw new NotFoundError("Registration", id);
	return { ...r, info: regInfo(r) };
}

export async function _updateRegistration(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const f = registrationSettingsSchema.parse(input);
	requirePermission(user, "registration.manage");
	const r = await loadRegistration(f.id);
	const costCents = parseCost(f.cost);
	if (costCents === "invalid") {
		throw new ValidationError("Write the cost like 25 or 12.50.", [
			{ path: ["cost"], message: "Write the cost like 25 or 12.50." },
		]);
	}
	const { timezone } = await getChurchPlace();
	const opensAt = f.opensAt ? fromCampusLocal(f.opensAt, timezone) : null;
	const closesAt = f.closesAt ? fromCampusLocal(f.closesAt, timezone) : null;
	if (opensAt && closesAt && closesAt <= opensAt) {
		throw new ValidationError("Sign-ups must close after they open.", [
			{ path: ["closesAt"], message: "Sign-ups must close after they open." },
		]);
	}
	const promoted = await db.$transaction(async (tx) => {
		await lock(tx, r.id);
		await tx.registration.update({
			where: { id: r.id },
			data: {
				capacity: f.capacity ?? null,
				waitlistEnabled: f.waitlistEnabled,
				opensAt,
				closesAt,
				mode: f.mode,
				costCents,
				instructions: f.instructions ?? null,
			},
		});
		// More spots (or no limit) → move people up from the waitlist.
		const moved = await promoteWaitlist(tx, r.id, f.capacity ?? null);
		await audit(
			{
				actorUserId: user.id,
				action: "registration.updated",
				entityType: "Registration",
				entityId: r.id,
				metadata: {
					capacity: f.capacity ?? null,
					mode: f.mode,
					costCents,
					promoted: moved.length,
				},
			},
			tx,
		);
		return moved;
	});
	await notifyPromoted(r.id, promoted);
}

export async function _setRegistrationClosed(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, isClosed } = setRegistrationClosedSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadRegistration(id);
	await db.$transaction(async (tx) => {
		await tx.registration.update({ where: { id }, data: { isClosed } });
		await audit(
			{
				actorUserId: user.id,
				action: isClosed ? "registration.closed" : "registration.reopened",
				entityType: "Registration",
				entityId: id,
			},
			tx,
		);
	});
}

/**
 * Publish a draft to the members app, or take it back to a draft
 * (docs/07 § 97). Back to a draft only while nobody has signed up —
 * after that, close it instead.
 */
export async function _publishRegistration(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, published } = publishRegistrationSchema.parse(input);
	requirePermission(user, "registration.manage");
	const r = await loadRegistration(id);
	if (published === !r.info.draft) return;
	if (!published) {
		const taken = await db.registrant.count({ where: { registrationId: id } });
		if (taken > 0) {
			throw new ConflictError(
				"People have already signed up. Close sign-ups instead.",
			);
		}
	}
	await db.$transaction(async (tx) => {
		await tx.registration.update({
			where: { id },
			data: { publishedAt: published ? new Date() : null },
		});
		await audit(
			{
				actorUserId: user.id,
				action: published
					? "registration.published"
					: "registration.unpublished",
				entityType: "Registration",
				entityId: id,
				metadata: { name: r.info.name },
			},
			tx,
		);
	});
}

/**
 * Private / Link only / Public in one step (docs/07 § 108). Private is a
 * draft only leaders see (and can test); Link only is published but not
 * listed in the members app; Public is published and listed. Back to
 * Private only while nobody has signed up — leaders remove test sign-ups
 * from the roster first.
 */
export async function _setRegistrationVisibility(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, visibility } = setRegistrationVisibilitySchema.parse(input);
	requirePermission(user, "registration.manage");
	const row = await db.registration.findFirst({
		where: { id, ...liveRegistration },
		select: { publishedAt: true, showInApp: true, name: true },
	});
	if (!row) throw new NotFoundError("Registration", id);
	const before = regVisibility(row);
	if (before === visibility) return;
	if (visibility === "private") {
		const taken = await db.registrant.count({ where: { registrationId: id } });
		if (taken > 0) {
			throw new ConflictError(
				"People have already signed up, so it can't go back to Private. Remove test sign-ups on the roster first, or close sign-ups instead.",
			);
		}
	}
	await db.$transaction(async (tx) => {
		await tx.registration.update({
			where: { id },
			data:
				visibility === "private"
					? { publishedAt: null }
					: {
							publishedAt: row.publishedAt ?? new Date(),
							showInApp: visibility === "public",
						},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.visibility_changed",
				entityType: "Registration",
				entityId: id,
				metadata: { from: before, to: visibility },
			},
			tx,
		);
	});
}

/** Turn sign-ups off for the event. Who signed up is kept. */
export async function _deleteRegistration(
	user: AppUser,
	input: unknown,
): Promise<{ eventId: string | null }> {
	const { id } = deleteRegistrationSchema.parse(input);
	requirePermission(user, "registration.manage");
	const r = await loadRegistration(id);
	await db.$transaction(async (tx) => {
		await tx.registration.update({
			where: { id },
			data: { deletedAt: new Date() },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.deleted",
				entityType: "Registration",
				entityId: id,
				metadata: { name: r.info.name, eventId: r.eventId },
			},
			tx,
		);
	});
	return { eventId: r.eventId };
}

/**
 * Archive (or bring back) a registration (docs/07 § 80). Archiving closes
 * sign-ups and hides it from the lists; everything is kept. Bringing it back
 * leaves it closed — reopen it from Settings.
 */
export async function _archiveRegistration(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, archived } = archiveRegistrationSchema.parse(input);
	requirePermission(user, "registration.manage");
	const r = await loadRegistration(id);
	await db.$transaction(async (tx) => {
		await tx.registration.update({
			where: { id },
			data: archived
				? { archivedAt: new Date(), isClosed: true }
				: { archivedAt: null },
		});
		await audit(
			{
				actorUserId: user.id,
				action: archived ? "registration.archived" : "registration.unarchived",
				entityType: "Registration",
				entityId: id,
				metadata: { name: r.info.name },
			},
			tx,
		);
	});
}

// ─── Questions ─────────────────────────────────────────────────────────────

function optionsFor(kind: string, text: string): string[] {
	if (!hasOptions(kind)) return [];
	const options = splitOptions(text);
	if (options.length < 2) {
		throw new ValidationError("Give at least two choices.", [
			{ path: ["options"], message: "Give at least two choices." },
		]);
	}
	return options;
}

export async function _addQuestion(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = questionSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadRegistration(f.registrationId);
	const options = optionsFor(f.kind, f.options);
	const last = await db.registrationQuestion.aggregate({
		where: { registrationId: f.registrationId },
		_max: { sortOrder: true },
	});
	return db.registrationQuestion.create({
		data: {
			registrationId: f.registrationId,
			label: f.label,
			kind: f.kind,
			options,
			required: f.required,
			scope: f.scope,
			sortOrder: (last._max.sortOrder ?? 0) + 1,
		},
		select: { id: true },
	});
}

async function loadQuestion(id: string) {
	const q = await db.registrationQuestion.findFirst({
		where: { id, isActive: true, registration: { deletedAt: null } },
	});
	if (!q) throw new NotFoundError("Question", id);
	return q;
}

export async function _updateQuestion(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, ...f } = updateQuestionSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadQuestion(id);
	await db.registrationQuestion.update({
		where: { id },
		data: {
			label: f.label,
			kind: f.kind,
			options: optionsFor(f.kind, f.options),
			required: f.required,
		},
	});
}

/** Hide a question. Answers already given are kept. */
export async function _removeQuestion(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id } = questionIdSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadQuestion(id);
	await db.registrationQuestion.update({
		where: { id },
		data: { isActive: false },
	});
}

export async function _moveQuestion(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, direction } = moveQuestionSchema.parse(input);
	requirePermission(user, "registration.manage");
	const q = await loadQuestion(id);
	const list = await db.registrationQuestion.findMany({
		where: { registrationId: q.registrationId, isActive: true },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: { id: true },
	});
	const i = list.findIndex((x) => x.id === id);
	const j = direction === "up" ? i - 1 : i + 1;
	if (j < 0 || j >= list.length) return;
	[list[i], list[j]] = [list[j], list[i]];
	await db.$transaction(
		list.map((x, n) =>
			db.registrationQuestion.update({
				where: { id: x.id },
				data: { sortOrder: n + 1 },
			}),
		),
	);
}

// ─── Selection types (docs/07 § 56) ────────────────────────────────────────

function priceCents(text: string): number | null {
	const c = parseCost(text);
	if (c === "invalid") {
		throw new ValidationError("Write the price like 150 or 75.50.", [
			{ path: ["price"], message: "Write the price like 150 or 75.50." },
		]);
	}
	return c;
}

/** The four limit boxes → numbers, with a friendly error. */
function limitsFrom(f: {
	minAge: string;
	maxAge: string;
	minGrade: string;
	maxGrade: string;
}) {
	const out: Record<string, number | null> = {};
	for (const [k, kind] of [
		["minAge", "age"],
		["maxAge", "age"],
		["minGrade", "grade"],
		["maxGrade", "grade"],
	] as const) {
		const v = parseLimit(f[k], kind);
		if (v === "invalid") {
			const message =
				kind === "age"
					? "Write an age like 12."
					: "Write a grade like K, 1 or 12.";
			throw new ValidationError(message, [{ path: [k], message }]);
		}
		out[k] = v;
	}
	const bad = (a: number | null, b: number | null) =>
		a !== null && b !== null && a > b;
	if (bad(out.minAge, out.maxAge) || bad(out.minGrade, out.maxGrade)) {
		const message = "The lowest has to come before the highest.";
		throw new ValidationError(message, [{ path: ["maxAge"], message }]);
	}
	return out as {
		minAge: number | null;
		maxAge: number | null;
		minGrade: number | null;
		maxGrade: number | null;
	};
}

export async function _addSelectionType(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const f = selectionTypeSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadRegistration(f.registrationId);
	const price = priceCents(f.price);
	const limits = limitsFrom(f);
	const last = await db.registrationSelectionType.aggregate({
		where: { registrationId: f.registrationId },
		_max: { sortOrder: true },
	});
	return db.$transaction(async (tx) => {
		const row = await tx.registrationSelectionType.create({
			data: {
				registrationId: f.registrationId,
				name: f.name,
				description: f.description ?? null,
				priceCents: price,
				capacity: f.capacity ?? null,
				leadersOnly: f.leadersOnly,
				...limits,
				sortOrder: (last._max.sortOrder ?? 0) + 1,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.selection_added",
				entityType: "Registration",
				entityId: f.registrationId,
				metadata: { name: f.name, priceCents: price },
			},
			tx,
		);
		return row;
	});
}

async function loadSelectionType(id: string) {
	const t = await db.registrationSelectionType.findFirst({
		where: { id, isActive: true, registration: { deletedAt: null } },
		include: { registration: { select: { capacity: true } } },
	});
	if (!t) throw new NotFoundError("Selection type", id);
	return t;
}

/** Edit a selection type. More room moves people up from the waitlist. */
export async function _updateSelectionType(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, ...f } = updateSelectionTypeSchema.parse(input);
	requirePermission(user, "registration.manage");
	const t = await loadSelectionType(id);
	const price = priceCents(f.price);
	const limits = limitsFrom(f);
	const promoted = await db.$transaction(async (tx) => {
		await lock(tx, t.registrationId);
		await tx.registrationSelectionType.update({
			where: { id },
			data: {
				name: f.name,
				description: f.description ?? null,
				priceCents: price,
				capacity: f.capacity ?? null,
				leadersOnly: f.leadersOnly,
				...limits,
			},
		});
		const moved = await promoteWaitlist(
			tx,
			t.registrationId,
			t.registration.capacity,
		);
		await audit(
			{
				actorUserId: user.id,
				action: "registration.selection_updated",
				entityType: "Registration",
				entityId: t.registrationId,
				metadata: { id, name: f.name, priceCents: price },
			},
			tx,
		);
		return moved;
	});
	await notifyPromoted(t.registrationId, promoted);
}

/** Hide a selection type. People already in it keep it. */
export async function _removeSelectionType(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id } = selectionTypeIdSchema.parse(input);
	requirePermission(user, "registration.manage");
	const t = await loadSelectionType(id);
	await db.$transaction(async (tx) => {
		await tx.registrationSelectionType.update({
			where: { id },
			data: { isActive: false },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "registration.selection_removed",
				entityType: "Registration",
				entityId: t.registrationId,
				metadata: { id, name: t.name },
			},
			tx,
		);
	});
}

export async function _moveSelectionType(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, direction } = moveSelectionTypeSchema.parse(input);
	requirePermission(user, "registration.manage");
	const t = await loadSelectionType(id);
	const list = await db.registrationSelectionType.findMany({
		where: { registrationId: t.registrationId, isActive: true },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: { id: true },
	});
	const i = list.findIndex((x) => x.id === id);
	const j = direction === "up" ? i - 1 : i + 1;
	if (j < 0 || j >= list.length) return;
	[list[i], list[j]] = [list[j], list[i]];
	await db.$transaction(
		list.map((x, n) =>
			db.registrationSelectionType.update({
				where: { id: x.id },
				data: { sortOrder: n + 1 },
			}),
		),
	);
}

export async function _setConfirmationMessage(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, message } = confirmationMessageSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadRegistration(id);
	await db.registration.update({
		where: { id },
		data: { confirmationMessage: message ?? null },
	});
}

/**
 * Move one person to another selection type (a leader's call, so the type's
 * limit isn't checked). Their price follows the new type.
 */
export async function _changeRegistrantSelection(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const f = changeSelectionSchema.parse(input);
	requirePermission(user, "registration.edit");
	const x = await db.registrant.findFirst({
		where: { id: f.id, registration: { deletedAt: null } },
		select: {
			id: true,
			personId: true,
			registrationId: true,
			selectionTypeId: true,
			registration: { select: { costCents: true, capacity: true } },
		},
	});
	if (!x) throw new NotFoundError("Registrant", f.id);
	const types = await db.registrationSelectionType.findMany({
		where: { registrationId: x.registrationId, isActive: true },
		select: { id: true, name: true, priceCents: true, leadersOnly: true },
	});
	const to = f.selectionTypeId || null;
	if (types.length ? !types.some((t) => t.id === to) : to !== null) {
		throw new ValidationError("That selection isn't available.", [
			{ path: ["selectionTypeId"], message: "That selection isn't available." },
		]);
	}
	if (to === x.selectionTypeId) return;
	const promoted = await db.$transaction(async (tx) => {
		await lock(tx, x.registrationId);
		await tx.registrant.update({
			where: { id: x.id },
			data: {
				selectionTypeId: to,
				priceCents: priceFor(types, to, x.registration.costCents),
			},
		});
		// Their old type may now have room for someone waiting.
		const moved = await promoteWaitlist(
			tx,
			x.registrationId,
			x.registration.capacity,
		);
		await audit(
			{
				actorUserId: user.id,
				action: "registrant.selection_changed",
				entityType: "Registration",
				entityId: x.registrationId,
				metadata: { personId: x.personId, from: x.selectionTypeId, to },
			},
			tx,
		);
		return moved;
	});
	await notifyPromoted(x.registrationId, promoted);
}

// ─── Signing up ────────────────────────────────────────────────────────────

/** Serialize sign-ups for one registration (row lock until commit). */
async function lock(tx: Tx, registrationId: string) {
	await tx.$queryRaw`SELECT id FROM registrations WHERE id = ${registrationId} FOR UPDATE`;
}

async function counts(tx: Tx, registrationId: string) {
	const rows = await tx.registrant.groupBy({
		by: ["status", "selectionTypeId"],
		where: { registrationId, status: { in: ["confirmed", "waitlisted"] } },
		_count: { _all: true },
	});
	let confirmed = 0;
	let waitlisted = 0;
	/** Per selection type ("" = Standard): confirmed and waiting. */
	const bySel: Record<string, { confirmed: number; waiting: number }> = {};
	for (const r of rows) {
		const k = r.selectionTypeId ?? STANDARD;
		bySel[k] ??= { confirmed: 0, waiting: 0 };
		if (r.status === "confirmed") {
			confirmed += r._count._all;
			bySel[k].confirmed += r._count._all;
		} else {
			waitlisted += r._count._all;
			bySel[k].waiting += r._count._all;
		}
	}
	return { confirmed, waitlisted, bySel };
}

/** Each selection type's own limit, with how many are confirmed in it. */
async function selectionLoad(
	tx: Tx,
	registrationId: string,
	bySel: Record<string, { confirmed: number }>,
): Promise<SelectionLoad> {
	const types = await tx.registrationSelectionType.findMany({
		where: { registrationId },
		select: { id: true, capacity: true },
	});
	return Object.fromEntries(
		types.map((t) => [
			t.id,
			{ capacity: t.capacity, confirmed: bySel[t.id]?.confirmed ?? 0 },
		]),
	);
}

type Promoted = {
	personId: string;
	personName: string;
	/** Null for a guest sign-up: we email the guest's own address instead. */
	signerUserId: string | null;
	guestEmail: string | null;
};

/** Move waiting groups into open spots; returns who moved. */
async function promoteWaitlist(
	tx: Tx,
	registrationId: string,
	capacity: number | null,
): Promise<Promoted[]> {
	const waiting = await tx.registrant.findMany({
		where: { registrationId, status: "waitlisted" },
		select: {
			id: true,
			groupId: true,
			queuedAt: true,
			createdAt: true,
			personId: true,
			selectionTypeId: true,
			signedUpByUserId: true,
			submission: { select: { awaitingApprovalSince: true } },
			person: {
				select: {
					firstName: true,
					nickname: true,
					lastName: true,
					email: true,
				},
			},
		},
	});
	if (!waiting.length) return [];
	const groups = new Map<
		string,
		{ size: number; queuedAt: Date; sel: (string | null)[] }
	>();
	for (const w of waiting) {
		const g = groups.get(w.groupId);
		const at = w.queuedAt ?? w.createdAt;
		if (g) {
			g.size++;
			g.sel.push(w.selectionTypeId);
		} else
			groups.set(w.groupId, {
				size: 1,
				queuedAt: at,
				sel: [w.selectionTypeId],
			});
	}
	const { confirmed, bySel } = await counts(tx, registrationId);
	const ids = promotable(
		capacity,
		confirmed,
		[...groups].map(([groupId, g]) => ({
			groupId,
			size: g.size,
			queuedAt: g.queuedAt,
			need: needOf(g.sel),
		})),
		await selectionLoad(tx, registrationId, bySel),
	);
	if (!ids.length) return [];
	await tx.registrant.updateMany({
		where: { registrationId, status: "waitlisted", groupId: { in: ids } },
		data: { status: "confirmed", queuedAt: null },
	});
	// Still waiting for a leader's yes: no tag or email until approved.
	const moved = waiting.filter(
		(w) => ids.includes(w.groupId) && !w.submission?.awaitingApprovalSince,
	);
	await applyConfirmTag(
		tx,
		registrationId,
		moved.map((w) => w.personId),
		null,
	);
	return moved.map((w) => ({
		personId: w.personId,
		personName: `${w.person.nickname || w.person.firstName} ${w.person.lastName}`,
		signerUserId: w.signedUpByUserId,
		guestEmail: w.signedUpByUserId ? null : w.person.email,
	}));
}

type SaveResult = {
	/** The registration (#1042) row, for the staff alert. */
	submissionId?: string;
	confirmed: string[];
	waitlisted: string[];
	/** Sign-up number (#1042) and total owed in cents (docs/07 § 56). */
	number?: number;
	totalCents?: number;
	/** What waiting people would add (docs/07 § 57). */
	pendingCents?: number;
	discountCents?: number;
	/** Waiting for a leader's yes (docs/07 § 114). */
	awaiting?: boolean;
	ticketCode?: string;
};

const questionPick = {
	id: true,
	label: true,
	kind: true,
	options: true,
	required: true,
	scope: true,
} as const;

/** Check the once-per-sign-up answers. */
function checkRegistrationAnswers(
	questions: (Question & { scope: string })[],
	raw: Record<string, string>,
	strict: boolean,
): Record<string, string> {
	const qs = questions.filter((q) => q.scope === "registration");
	const { values, errors } = checkAnswers(qs, ["_"], { _: raw });
	if (errors.length && strict) {
		throw new ValidationError(errors[0].message, [
			{
				path: ["submissionAnswers", errors[0].questionId],
				message: errors[0].message,
			},
		]);
	}
	return values._ ?? {};
}

type SignupExtras = {
	/** personId → selection type id. */
	selections?: Record<string, string | undefined>;
	/** questionId → answer, for once-per-sign-up questions. */
	submissionAnswers?: Record<string, string>;
	/** Who filled it in (the contact). */
	contactPersonId?: string | null;
	/** personId → add-on ids (docs/07 § 57). */
	addOns?: Record<string, string[] | undefined>;
	/** A typed discount code (members and guests). */
	discountCode?: string;
	/** Asked for help paying. */
	scholarshipRequested?: boolean;
	scholarshipNote?: string;
	/** Forms agreed to + typed name (docs/07 § 58). */
	agreement?: AgreementInput;
};

/** Active forms; members and guests must agree to every one. */
async function formsToSign(
	registrationId: string,
	agreement: AgreementInput | undefined,
) {
	const forms = await db.registrationAgreement.findMany({
		where: { registrationId, isActive: true },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: { id: true, title: true, body: true },
	});
	const ok = checkAgreements(forms, agreement);
	if (!ok.ok) {
		throw new ValidationError(ok.error, [
			{ path: ["agreement", ok.path], message: ok.error },
		]);
	}
	return forms;
}

/**
 * Shared by self sign-up and leaders adding people. Groups: one per person
 * (person mode) or everyone together (family mode / leaders adding).
 */
async function saveSignup(
	/** Who signed them up; null for a guest (no account, not audited). */
	actorUserId: string | null,
	registrationId: string,
	personIds: string[],
	rawAnswers: Record<string, Record<string, string>>,
	opts: { byLeader: boolean; force: boolean },
	extras: SignupExtras = {},
): Promise<SaveResult> {
	const r = await loadRegistration(registrationId);
	const people = await db.person.findMany({
		where: { id: { in: personIds }, deletedAt: null },
		select: {
			id: true,
			firstName: true,
			nickname: true,
			lastName: true,
			birthdate: true,
			householdId: true,
		},
	});
	if (people.length !== new Set(personIds).size) {
		throw new NotFoundError("Person", personIds.join(","));
	}
	const questions = await db.registrationQuestion.findMany({
		where: { registrationId, isActive: true },
		orderBy: { sortOrder: "asc" },
		select: questionPick,
	});
	const types = await db.registrationSelectionType.findMany({
		where: { registrationId, isActive: true },
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		select: {
			id: true,
			name: true,
			priceCents: true,
			leadersOnly: true,
			minAge: true,
			maxAge: true,
			minGrade: true,
			maxGrade: true,
		},
	});
	const picked = resolveSelections(types, personIds, extras.selections ?? {}, {
		byLeader: opts.byLeader,
	});
	if (!picked.ok) {
		throw new ValidationError(picked.error, [
			{ path: ["selections"], message: picked.error },
		]);
	}
	const selOf = picked.byPerson;
	// Age / grade limits (docs/07 § 114); leaders may add anyone.
	if (!opts.byLeader && types.length) {
		const { timezone } = await getChurchPlace();
		const day = dayKeyIn(r.info.startsAt ?? new Date(), timezone);
		for (const p of people) {
			const t = types.find((x) => x.id === selOf[p.id]);
			if (!t) continue;
			const problem = limitProblem(
				t,
				p.nickname || p.firstName,
				p.birthdate ? p.birthdate.toISOString().slice(0, 10) : null,
				day,
			);
			if (problem) {
				throw new ValidationError(problem, [
					{ path: ["selections", p.id], message: problem },
				]);
			}
		}
	}
	const awaiting = r.requiresApproval && !opts.byLeader;
	const priceOf = (personId: string) =>
		priceFor(types, selOf[personId] ?? null, r.costCents);
	const submissionValues = checkRegistrationAnswers(
		questions,
		extras.submissionAnswers ?? {},
		!opts.byLeader,
	);
	const addOnList = await db.registrationAddOn.findMany({
		where: { registrationId, isActive: true },
		select: { id: true, name: true, priceCents: true, capacity: true },
	});
	const addOnById = new Map(addOnList.map((a) => [a.id, a]));
	const addOnsOf: Record<string, string[]> = {};
	for (const personId of personIds) {
		const ids = [...new Set(extras.addOns?.[personId] ?? [])];
		if (ids.some((x) => !addOnById.has(x))) {
			throw new ValidationError("That add-on isn't available.", [
				{ path: ["addOns", personId], message: "That add-on isn't available." },
			]);
		}
		addOnsOf[personId] = ids;
	}
	const forms = opts.byLeader
		? []
		: await formsToSign(registrationId, extras.agreement);
	const code = normalizeCode(extras.discountCode ?? "");
	const askHelp = Boolean(extras.scholarshipRequested && r.scholarshipsEnabled);
	const { values, errors } = checkAnswers(
		questions.filter((q) => q.scope === "attendee"),
		personIds,
		rawAnswers,
	);
	if (errors.length && !opts.byLeader) {
		throw new ValidationError(errors[0].message, [
			{
				path: ["answers", errors[0].personId, errors[0].questionId],
				message: errors[0].message,
			},
		]);
	}
	const name = (p: (typeof people)[number]) =>
		`${p.nickname || p.firstName} ${p.lastName}`;
	const byId = new Map(people.map((p) => [p.id, p]));
	const groups: string[][] =
		r.mode === "family" || opts.byLeader
			? [personIds]
			: personIds.map((id) => [id]);

	return db.$transaction(async (tx) => {
		await lock(tx, registrationId);
		const active = await tx.registrant.findMany({
			where: {
				registrationId,
				personId: { in: personIds },
				status: { in: ["confirmed", "waitlisted"] },
			},
			select: { personId: true },
		});
		if (active.length) {
			const who = active
				.map((a) => byId.get(a.personId))
				.filter((p) => p !== undefined)
				.map(name)
				.join(", ");
			throw new ConflictError(
				`${who} ${active.length === 1 ? "is" : "are"} already signed up.`,
			);
		}
		let { confirmed, bySel } = await counts(tx, registrationId);
		const load = await selectionLoad(tx, registrationId, bySel);
		// Add-ons with a limit: waiting people's add-ons hold their place too.
		const wanted = new Map<string, number>();
		for (const ids of Object.values(addOnsOf))
			for (const x of ids) wanted.set(x, (wanted.get(x) ?? 0) + 1);
		const limited = [...wanted.keys()].filter(
			(x) => addOnById.get(x)?.capacity != null,
		);
		if (limited.length) {
			const taken = await tx.registrantAddOn.groupBy({
				by: ["addOnId"],
				where: {
					addOnId: { in: limited },
					registrant: { status: { in: ["confirmed", "waitlisted"] } },
				},
				_count: { _all: true },
			});
			for (const x of limited) {
				const a = addOnById.get(x);
				const used = taken.find((t) => t.addOnId === x)?._count._all ?? 0;
				const left = addOnLeft(a?.capacity ?? null, used);
				if (left !== null && (wanted.get(x) ?? 0) > left) {
					throw new ConflictError(
						left === 0
							? `Sorry — ${a?.name} is sold out.`
							: `Only ${left} ${a?.name} left.`,
					);
				}
			}
		}
		let discount: {
			id: string;
			name: string;
			kind: "amount" | "percent";
			amountCents: number | null;
			percent: number | null;
		} | null = null;
		if (code) discount = await usableCode(tx, registrationId, code, new Date());
		const submission = await tx.registrationSubmission.create({
			data: {
				registrationId,
				contactPersonId: extras.contactPersonId ?? null,
				signedUpByUserId: actorUserId,
				scholarshipRequested: askHelp,
				scholarshipNote: askHelp ? (extras.scholarshipNote ?? null) : null,
				ticketCode: makeTicketCode(randomInt),
				awaitingApprovalSince: awaiting ? new Date() : null,
			},
			select: { id: true, number: true, ticketCode: true },
		});
		if (discount) {
			await tx.registrationAdjustment.create({
				data: {
					submissionId: submission.id,
					kind: "discount",
					label: discount.name,
					discountId: discount.id,
					amountCents: discount.kind === "amount" ? discount.amountCents : null,
					percent: discount.kind === "percent" ? discount.percent : null,
					createdByUserId: opts.byLeader ? actorUserId : null,
				},
			});
		}
		if (forms.length) {
			const signedName = (extras.agreement?.signedName ?? "").trim();
			await tx.registrationAgreementSignature.createMany({
				data: forms.map((f) => ({
					submissionId: submission.id,
					agreementId: f.id,
					title: f.title,
					body: f.body,
					signedName,
				})),
			});
		}
		const submissionRows = Object.entries(submissionValues);
		if (submissionRows.length) {
			await tx.registrationSubmissionAnswer.createMany({
				data: submissionRows.map(([questionId, value]) => ({
					submissionId: submission.id,
					questionId,
					value,
				})),
			});
		}
		const out: SaveResult = {
			submissionId: submission.id,
			confirmed: [],
			waitlisted: [],
			number: submission.number,
			awaiting,
			ticketCode: submission.ticketCode ?? undefined,
		};
		const confirmedIds: string[] = [];
		const placed: LedgerPerson[] = [];
		const now = new Date();
		for (const group of groups) {
			const need = needOf(group.map((id) => selOf[id] ?? null));
			const waiting = Object.keys(need).some(
				(k) => (bySel[k]?.waiting ?? 0) > 0,
			);
			const placement = opts.force
				? "confirmed"
				: placeGroup(
						{
							capacity: r.capacity,
							confirmed,
							waitlistEnabled: r.waitlistEnabled,
							waiting,
							selections: load,
						},
						group.length,
						need,
					);
			if (placement === "full") {
				const fullType = types.find(
					(t) =>
						need[t.id] &&
						load[t.id]?.capacity !== null &&
						(load[t.id]?.confirmed ?? 0) + need[t.id] >
							(load[t.id]?.capacity ?? 0),
				);
				throw new ConflictError(
					fullType
						? `Sorry — ${fullType.name} is full.`
						: group.length > 1 && r.capacity && r.capacity - confirmed > 0
							? `Only ${r.capacity - confirmed} spot${r.capacity - confirmed === 1 ? "" : "s"} left — not enough for everyone picked.`
							: "Sorry — it's full.",
				);
			}
			const groupId = randomUUID();
			for (const personId of group) {
				const p = byId.get(personId);
				if (!p) continue;
				const data = {
					status: placement,
					groupId,
					householdId: p.householdId,
					queuedAt: placement === "waitlisted" ? now : null,
					signedUpByUserId: actorUserId,
					selectionTypeId: selOf[personId] ?? null,
					submissionId: submission.id,
					priceCents: priceOf(personId),
					cancelledAt: null,
				};
				const row = await tx.registrant.upsert({
					where: { registrationId_personId: { registrationId, personId } },
					create: { registrationId, personId, ...data },
					update: data,
					select: { id: true },
				});
				await tx.registrationAnswer.deleteMany({
					where: { registrantId: row.id },
				});
				await tx.registrantAddOn.deleteMany({
					where: { registrantId: row.id },
				});
				if (addOnsOf[personId]?.length) {
					await tx.registrantAddOn.createMany({
						data: addOnsOf[personId].map((addOnId) => ({
							registrantId: row.id,
							addOnId,
							priceCents: addOnById.get(addOnId)?.priceCents ?? null,
						})),
					});
				}
				placed.push({
					status: placement,
					priceCents: priceOf(personId),
					addOns: addOnsOf[personId].map((x) => ({
						priceCents: addOnById.get(x)?.priceCents ?? null,
					})),
				});
				const answers = Object.entries(values[personId] ?? {});
				if (answers.length) {
					await tx.registrationAnswer.createMany({
						data: answers.map(([questionId, value]) => ({
							registrantId: row.id,
							questionId,
							value,
						})),
					});
				}
				out[placement].push(name(p));
				if (placement === "confirmed") confirmedIds.push(personId);
			}
			if (placement === "confirmed") {
				confirmed += group.length;
				for (const [k, n] of Object.entries(need)) {
					bySel[k] ??= { confirmed: 0, waiting: 0 };
					bySel[k].confirmed += n;
					if (load[k]) load[k].confirmed += n;
				}
			} else {
				for (const [k, n] of Object.entries(need)) {
					bySel[k] ??= { confirmed: 0, waiting: 0 };
					bySel[k].waiting += n;
				}
			}
		}
		const money = ledger(
			placed,
			discount
				? [
						{
							kind: "discount",
							amountCents:
								discount.kind === "amount" ? discount.amountCents : null,
							percent: discount.kind === "percent" ? discount.percent : null,
						},
					]
				: [],
		);
		// Waiting for approval: the tag comes with the leader's yes.
		if (!awaiting) {
			await applyConfirmTag(tx, registrationId, confirmedIds, actorUserId);
		}
		out.totalCents = money.totalCents;
		out.pendingCents = money.pendingCents;
		out.discountCents = money.discountCents;
		if (actorUserId) {
			await audit(
				{
					actorUserId,
					action: opts.byLeader ? "registrant.added" : "registrant.signed_up",
					entityType: "Registration",
					entityId: registrationId,
					metadata: {
						personIds,
						number: submission.number,
						confirmed: out.confirmed.length,
						waitlisted: out.waitlisted.length,
						forced: opts.force,
					},
				},
				tx,
			);
		}
		return out;
	});
}

export async function _signUp(
	user: AppUser,
	input: unknown,
): Promise<SaveResult> {
	const f = signUpSchema.parse(input);
	const family = await familyFor(user.personId);
	requirePermission(user, "registration.signup", {
		personIds: f.personIds,
		familyPersonIds: family.map((m) => m.id),
	});
	const r = await loadRegistration(f.registrationId);
	const w = signupWindow(
		{
			isClosed: r.isClosed,
			opensAt: r.opensAt,
			closesAt: r.closesAt,
			eventStartsAt: r.info.startsAt,
			eventApproved: r.info.approved,
			// Leaders may test a Private one (docs/07 § 108).
			draft: r.info.draft && !can(user, "registration.view"),
		},
		new Date(),
	);
	if (!w.open) throw new ConflictError(WINDOW_MESSAGES[w.reason]);
	const result = await saveSignup(
		user.id,
		f.registrationId,
		f.personIds,
		f.answers,
		{ byLeader: false, force: false },
		{
			selections: f.selections,
			submissionAnswers: f.submissionAnswers,
			contactPersonId: user.personId,
			addOns: f.addOns,
			discountCode: f.discountCode,
			scholarshipRequested: f.scholarshipRequested,
			scholarshipNote: f.scholarshipNote,
			agreement: f.agreement,
		},
	);
	await notifySignup(user, f.registrationId, result);
	if (result.submissionId) {
		await alertStaff(f.registrationId, result.submissionId);
	}
	return result;
}

/** A discount code that can still be used, or a friendly error. */
async function usableCode(
	client: Tx | typeof db,
	registrationId: string,
	code: string,
	now: Date,
) {
	const d = await client.registrationDiscount.findFirst({
		where: { registrationId, code },
		include: {
			_count: { select: { adjustments: { where: { removedAt: null } } } },
		},
	});
	const ok = checkCode(
		d ? { ...d, uses: d._count.adjustments } : undefined,
		now,
	);
	if (!ok.ok || !d) {
		const message = ok.ok ? "That discount code isn't valid." : ok.error;
		throw new ValidationError(message, [{ path: ["discountCode"], message }]);
	}
	return d;
}

/** Check a guest's add-ons and code before a record is made for them. */
async function precheckGuestMoney(
	registrationId: string,
	addOnIds: string[],
	rawCode: string,
	now: Date,
) {
	if (addOnIds.length) {
		const n = await db.registrationAddOn.count({
			where: { registrationId, isActive: true, id: { in: addOnIds } },
		});
		if (n !== new Set(addOnIds).size) {
			throw new ValidationError("That add-on isn't available.", [
				{ path: ["addOnIds"], message: "That add-on isn't available." },
			]);
		}
	}
	const code = normalizeCode(rawCode);
	if (!code) return;
	await usableCode(db, registrationId, code, now);
}

/**
 * Guest sign-up (docs/07 § 55): no account. Only for sign-ups on events the
 * public can see, only the guest themselves (an adult), answers checked
 * before any record is made. Their Visitor record is reused when they come
 * back with the same name and email. Not audited (no account to name).
 */
export async function _guestSignUp(
	input: unknown,
	now = new Date(),
): Promise<SaveResult & { email: string }> {
	const f = guestSignUpSchema.parse(input);
	const guest = parseGuest(f.guest);
	const r = await loadRegistration(f.registrationId);
	// Guests: public events, or a registration on its own that lets them in.
	// Never a draft (docs/07 § 97).
	if (
		r.info.draft ||
		(r.eventId ? !(await getPublicEvent(r.eventId)) : !r.guestsAllowed)
	) {
		throw new NotFoundError("Registration", f.registrationId);
	}
	const w = signupWindow(
		{
			isClosed: r.isClosed,
			opensAt: r.opensAt,
			closesAt: r.closesAt,
			eventStartsAt: r.info.startsAt,
			eventApproved: r.info.approved,
			draft: r.info.draft,
		},
		now,
	);
	if (!w.open) throw new ConflictError(WINDOW_MESSAGES[w.reason]);
	// Check the answers first so a typo doesn't leave a stray record behind.
	const questions = await db.registrationQuestion.findMany({
		where: { registrationId: r.id, isActive: true },
		orderBy: { sortOrder: "asc" },
		select: questionPick,
	});
	checkRegistrationAnswers(questions, f.submissionAnswers, true);
	const types = await db.registrationSelectionType.findMany({
		where: { registrationId: r.id, isActive: true },
		select: { id: true, name: true, priceCents: true, leadersOnly: true },
	});
	const pick = resolveSelections(
		types,
		["guest"],
		{ guest: f.selectionTypeId },
		{ byLeader: false },
	);
	if (!pick.ok) {
		throw new ValidationError(pick.error, [
			{ path: ["selections"], message: pick.error },
		]);
	}
	const { errors } = checkAnswers(
		questions.filter((q) => q.scope === "attendee"),
		["guest"],
		f.answers,
	);
	if (errors.length) {
		throw new ValidationError(errors[0].message, [
			{
				path: ["answers", "guest", errors[0].questionId],
				message: errors[0].message,
			},
		]);
	}
	await precheckGuestMoney(r.id, f.addOnIds, f.discountCode, now);
	await formsToSign(r.id, f.agreement);
	const personId = await guestPersonId(guest, now);
	const result = await saveSignup(
		null,
		r.id,
		[personId],
		{ [personId]: f.answers.guest ?? {} },
		{ byLeader: false, force: false },
		{
			selections: { [personId]: f.selectionTypeId },
			submissionAnswers: f.submissionAnswers,
			contactPersonId: personId,
			addOns: { [personId]: f.addOnIds },
			discountCode: f.discountCode,
			scholarshipRequested: f.scholarshipRequested,
			scholarshipNote: f.scholarshipNote,
			agreement: f.agreement,
		},
	);
	if (result.submissionId) await alertStaff(r.id, result.submissionId, now);
	if (emailEnabled()) {
		const e = await emailEvent(r.id);
		if (e) {
			const m = signupEmail(
				{ ...e, link: `${await siteOrigin()}/signup/${r.id}` },
				result.confirmed,
				result.waitlisted,
				{
					number: result.number,
					totalLabel: result.totalCents ? formatCost(result.totalCents) : null,
					awaiting: result.awaiting,
					ticketCode: result.ticketCode,
				},
			);
			after(() => sendEmail({ to: guest.email, ...m }));
		}
	}
	return { ...result, email: guest.email };
}

/** Leaders add anyone (window ignored). Children need people.read_minors. */
export async function _addRegistrants(
	user: AppUser,
	input: unknown,
): Promise<SaveResult> {
	const f = addRegistrantsSchema.parse(input);
	requirePermission(user, "registration.edit");
	if (!can(user, "people.read_minors")) {
		const people = await db.person.findMany({
			where: { id: { in: f.personIds } },
			select: { birthdate: true },
		});
		if (people.some((p) => isProtectedMinor(p.birthdate, new Date()))) {
			throw new ForbiddenError("people.read_minors", "Person");
		}
	}
	return saveSignup(
		user.id,
		f.registrationId,
		f.personIds,
		f.answers,
		{ byLeader: true, force: f.force },
		{
			selections: f.selections,
			submissionAnswers: f.submissionAnswers,
			contactPersonId: f.personIds[0] ?? null,
			addOns: f.addOns,
		},
	);
}

async function loadRegistrant(id: string) {
	const x = await db.registrant.findFirst({
		where: { id, registration: { deletedAt: null } },
		select: {
			id: true,
			personId: true,
			status: true,
			groupId: true,
			registrationId: true,
			registration: { select: { capacity: true } },
		},
	});
	if (!x) throw new NotFoundError("Registrant", id);
	return x;
}

/** Cancel one person (own family, or anyone with registration.edit). */
export async function _cancelRegistrant(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id } = registrantIdSchema.parse(input);
	const x = await loadRegistrant(id);
	if (!can(user, "registration.edit")) {
		const family = await familyFor(user.personId);
		requirePermission(user, "registration.signup", {
			personIds: [x.personId],
			familyPersonIds: family.map((m) => m.id),
		});
	}
	if (x.status === "cancelled") return;
	const promoted = await db.$transaction(async (tx) => {
		await lock(tx, x.registrationId);
		await tx.registrant.update({
			where: { id },
			data: { status: "cancelled", cancelledAt: new Date(), queuedAt: null },
		});
		await releaseConfirmTag(tx, x.registrationId, [x.personId]);
		const moved =
			x.status === "confirmed"
				? await promoteWaitlist(tx, x.registrationId, x.registration.capacity)
				: [];
		await audit(
			{
				actorUserId: user.id,
				action: "registrant.cancelled",
				entityType: "Registration",
				entityId: x.registrationId,
				metadata: {
					personId: x.personId,
					was: x.status,
					promoted: moved.length,
				},
			},
			tx,
		);
		return moved;
	});
	await notifyPromoted(x.registrationId, promoted);
}

/** Move someone's whole group off the waitlist now, even past capacity. */
export async function _confirmRegistrant(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id } = registrantIdSchema.parse(input);
	requirePermission(user, "registration.edit");
	const x = await loadRegistrant(id);
	if (x.status !== "waitlisted") return;
	await db.$transaction(async (tx) => {
		const moving = await tx.registrant.findMany({
			where: { groupId: x.groupId, status: "waitlisted" },
			select: { personId: true },
		});
		const { count } = await tx.registrant.updateMany({
			where: { groupId: x.groupId, status: "waitlisted" },
			data: { status: "confirmed", queuedAt: null },
		});
		await applyConfirmTag(
			tx,
			x.registrationId,
			moving.map((m) => m.personId),
			user.id,
		);
		await audit(
			{
				actorUserId: user.id,
				action: "registrant.confirmed",
				entityType: "Registration",
				entityId: x.registrationId,
				metadata: { personId: x.personId, count },
			},
			tx,
		);
	});
	await notifyPromoted(x.registrationId, [
		...(
			await db.registrant.findMany({
				where: { groupId: x.groupId },
				select: {
					personId: true,
					signedUpByUserId: true,
					person: {
						select: {
							firstName: true,
							nickname: true,
							lastName: true,
							email: true,
						},
					},
				},
			})
		).map((r) => ({
			personId: r.personId,
			personName: `${r.person.nickname || r.person.firstName} ${r.person.lastName}`,
			signerUserId: r.signedUpByUserId,
			guestEmail: r.signedUpByUserId ? null : r.person.email,
		})),
	]);
}

// ─── Emails (sent after the response; off until RESEND_API_KEY is set) ─────

async function emailEvent(registrationId: string): Promise<EmailEvent | null> {
	const r = await db.registration.findUnique({
		where: { id: registrationId },
		include: { event: { select: infoEventSelect } },
	});
	if (!r) return null;
	const info = regInfo(r);
	const { timezone } = await getChurchPlace();
	let when: string | null = null;
	if (info.startsAt) {
		const day = formatInCampusTz(info.startsAt, timezone, "long").replace(
			/ at .*/,
			"",
		);
		when = `${day} · ${describeTiming({ ...info, startsAt: info.startsAt }, timezone)}`;
	}
	return {
		name: info.name,
		when,
		location: info.location,
		costLabel: null,
		instructions: r.instructions,
		confirmationMessage: r.confirmationMessage,
		paymentInstructions: r.paymentInstructions,
		link: `${await siteOrigin()}/my/signups/${registrationId}`,
	};
}

async function notifySignup(
	user: AppUser,
	registrationId: string,
	res: SaveResult,
) {
	if (!user.email || !emailEnabled()) return;
	const e = await emailEvent(registrationId);
	if (!e) return;
	const m = signupEmail(e, res.confirmed, res.waitlisted, {
		number: res.number,
		totalLabel: res.totalCents ? formatCost(res.totalCents) : null,
		awaiting: res.awaiting,
		ticketCode: res.ticketCode,
	});
	after(() => sendEmail({ to: user.email, ...m }));
}

async function notifyPromoted(registrationId: string, moved: Promoted[]) {
	if (!moved.length || !emailEnabled()) return;
	const e = await emailEvent(registrationId);
	if (!e) return;
	const bySigner = new Map<string, string[]>();
	const byGuest = new Map<string, string[]>();
	for (const m of moved) {
		if (m.signerUserId) {
			bySigner.set(m.signerUserId, [
				...(bySigner.get(m.signerUserId) ?? []),
				m.personName,
			]);
		} else if (m.guestEmail) {
			byGuest.set(m.guestEmail, [
				...(byGuest.get(m.guestEmail) ?? []),
				m.personName,
			]);
		}
	}
	for (const [to, names] of byGuest) {
		const m = promotedEmail(e, names);
		after(() => sendEmail({ to, ...m }));
	}
	const signers = await db.user.findMany({
		where: { id: { in: [...bySigner.keys()] }, deletedAt: null },
		select: { id: true, email: true },
	});
	for (const s of signers) {
		if (!s.email) continue;
		const m = promotedEmail(e, bySigner.get(s.id) ?? []);
		after(() => sendEmail({ to: s.email, ...m }));
	}
}

// ─── Form actions ──────────────────────────────────────────────────────────

/** From the event page: turn sign-ups on, then open the settings. */
export async function createRegistrationFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const { id } = await _createRegistration(user, {
		eventId: str(formData, "eventId"),
	});
	revalidatePath("/calendar");
	redirect(`/registrations/${id}/configuration?new=1`);
}

export async function saveRegistrationSettingsFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	try {
		await _updateRegistration(user, {
			id,
			capacity: str(formData, "capacity"),
			waitlistEnabled: formData.get("waitlistEnabled") === "on",
			opensAt: str(formData, "opensAt"),
			closesAt: str(formData, "closesAt"),
			mode: str(formData, "mode") || "person",
			cost: str(formData, "cost"),
			instructions: str(formData, "instructions"),
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidatePath("/registrations");
	redirect(`/registrations/${id}/configuration/settings?saved=1`);
}

export async function setRegistrationClosedFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	await _setRegistrationClosed(user, {
		id,
		isClosed: str(formData, "isClosed") === "true",
	});
	revalidatePath("/registrations");
	revalidatePath("/calendar");
	const back = str(formData, "back");
	redirect(
		back.startsWith(`/registrations/${id}`) ? back : `/registrations/${id}`,
	);
}

export async function publishRegistrationFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	const published = str(formData, "published") === "true";
	let msg = "";
	try {
		await _publishRegistration(user, { id, published });
	} catch (err) {
		if (!(err instanceof ConflictError)) throw err;
		msg = err.message;
	}
	revalidatePath("/registrations");
	revalidatePath("/calendar");
	revalidatePath("/my");
	const base = `/registrations/${id}/configuration/publish`;
	redirect(
		msg
			? `${base}?msg=${encodeURIComponent(msg)}`
			: `${base}?done=${published ? "published" : "draft"}`,
	);
}

export async function setRegistrationVisibilityFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	const visibility = str(formData, "visibility");
	let msg = "";
	try {
		await _setRegistrationVisibility(user, { id, visibility });
	} catch (err) {
		if (!(err instanceof ConflictError)) throw err;
		msg = err.message;
	}
	revalidatePath("/registrations");
	revalidatePath("/calendar");
	revalidatePath("/my");
	const base = `/registrations/${id}/configuration/publish`;
	redirect(
		msg
			? `${base}?msg=${encodeURIComponent(msg)}`
			: `${base}?done=${visibility}`,
	);
}

export async function archiveRegistrationFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	const archived = str(formData, "archived") === "true";
	await _archiveRegistration(user, { id, archived });
	revalidatePath("/registrations");
	revalidatePath("/calendar");
	revalidatePath("/my");
	redirect(
		archived ? "/registrations?status=archived" : `/registrations/${id}`,
	);
}

export async function deleteRegistrationFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const { eventId } = await _deleteRegistration(user, {
		id: str(formData, "id"),
	});
	revalidatePath("/registrations");
	revalidatePath("/calendar");
	revalidatePath("/my");
	redirect(
		eventId ? `/calendar/events/${eventId}` : "/registrations?deleted=1",
	);
}

export async function addQuestionFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	const registrationId = str(formData, "registrationId");
	try {
		await _addQuestion(user, {
			registrationId,
			label: str(formData, "label"),
			kind: str(formData, "kind") || "text",
			options: str(formData, "options"),
			required: formData.get("required") === "on",
			scope: str(formData, "scope") || "attendee",
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidatePath(`/registrations/${registrationId}`, "layout");
	return { attempt: (prev?.attempt ?? 0) + 1 };
}

export async function updateQuestionFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	try {
		await _updateQuestion(user, {
			id: str(formData, "id"),
			label: str(formData, "label"),
			kind: str(formData, "kind") || "text",
			options: str(formData, "options"),
			required: formData.get("required") === "on",
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidatePath("/registrations");
	return { attempt: (prev?.attempt ?? 0) + 1 };
}

export async function removeQuestionFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _removeQuestion(user, { id: str(formData, "id") });
	revalidatePath("/registrations");
}

export async function moveQuestionFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _moveQuestion(user, {
		id: str(formData, "id"),
		direction: str(formData, "direction"),
	});
	revalidatePath("/registrations");
}

function selectionFormFields(formData: FormData) {
	return {
		name: str(formData, "name"),
		description: str(formData, "description"),
		price: str(formData, "price"),
		capacity: str(formData, "capacity"),
		leadersOnly: formData.get("leadersOnly") === "on",
		minAge: str(formData, "minAge"),
		maxAge: str(formData, "maxAge"),
		minGrade: str(formData, "minGrade"),
		maxGrade: str(formData, "maxGrade"),
	};
}

export async function addSelectionTypeFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	const registrationId = str(formData, "registrationId");
	try {
		await _addSelectionType(user, {
			registrationId,
			...selectionFormFields(formData),
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidatePath(`/registrations/${registrationId}`, "layout");
	return { attempt: (prev?.attempt ?? 0) + 1 };
}

export async function updateSelectionTypeFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	try {
		await _updateSelectionType(user, {
			id: str(formData, "id"),
			...selectionFormFields(formData),
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidatePath("/registrations", "layout");
	return { attempt: (prev?.attempt ?? 0) + 1 };
}

export async function removeSelectionTypeFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _removeSelectionType(user, { id: str(formData, "id") });
	revalidatePath("/registrations", "layout");
}

export async function moveSelectionTypeFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _moveSelectionType(user, {
		id: str(formData, "id"),
		direction: str(formData, "direction"),
	});
	revalidatePath("/registrations", "layout");
}

export async function saveConfirmationMessageFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	try {
		await _setConfirmationMessage(user, {
			id,
			message: str(formData, "message"),
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidatePath(`/registrations/${id}`, "layout");
	redirect(`/registrations/${id}/configuration/confirmation?saved=1`);
}

export async function changeRegistrantSelectionFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _changeRegistrantSelection(user, {
		id: str(formData, "id"),
		selectionTypeId: str(formData, "selectionTypeId"),
	});
	revalidatePath("/registrations", "layout");
	const back = str(formData, "back");
	if (back.startsWith("/registrations/")) redirect(back);
}

/** "Pick several" sends one field per tick: keep them all, one per line. */
function put(map: Record<string, string>, k: string, v: string) {
	map[k] = map[k] !== undefined ? `${map[k]}${MULTI_SEP}${v}` : v;
}

/** Selections come in as `sel:<personId>`; once-per-sign-up answers as `r:<questionId>`. */
function readSelections(formData: FormData) {
	const out: Record<string, string> = {};
	const answers: Record<string, string> = {};
	/** Ticked add-ons come in as `addon:<personId>:<addOnId>` (docs/07 § 57). */
	const addOns: Record<string, string[]> = {};
	/** Ticked forms come in as `agree:<agreementId>` (docs/07 § 58). */
	const agreed: string[] = [];
	for (const [k, v] of formData.entries()) {
		if (typeof v !== "string") continue;
		if (k.startsWith("sel:")) out[k.slice(4)] = v;
		else if (k.startsWith("r:")) put(answers, k.slice(2), v);
		else if (k.startsWith("agree:") && v === "on") agreed.push(k.slice(6));
		else if (k.startsWith("addon:")) {
			const [, personId, addOnId] = k.split(":");
			if (personId && addOnId) {
				addOns[personId] = [...(addOns[personId] ?? []), addOnId];
			}
		}
	}
	return {
		selections: out,
		submissionAnswers: answers,
		addOns,
		discountCode: str(formData, "discountCode"),
		scholarshipRequested: formData.get("scholarshipRequested") === "on",
		scholarshipNote: str(formData, "scholarshipNote"),
		agreement: { signedName: str(formData, "signedName"), agreed },
	};
}

const KEPT_FIELD =
	/^(a|r|sel|addon|agree):|^(discountCode|scholarshipNote|scholarshipRequested|signedName)$/;

/** Answers come in as fields named `a:<personId>:<questionId>`. */
function readAnswers(formData: FormData) {
	const answers: Record<string, Record<string, string>> = {};
	for (const [k, v] of formData.entries()) {
		if (typeof v !== "string" || !k.startsWith("a:")) continue;
		const [, personId, questionId] = k.split(":");
		if (!personId || !questionId) continue;
		answers[personId] ??= {};
		put(answers[personId], questionId, v);
	}
	return answers;
}

export type SignupFormState = RegFormState & {
	values?: Record<string, string>;
	personIds?: string[];
	result?: SaveResult;
};

export async function signUpFormAction(
	prev: SignupFormState,
	formData: FormData,
): Promise<SignupFormState> {
	const user = await getCurrentUser();
	const registrationId = str(formData, "registrationId");
	const personIds = formData
		.getAll("personIds")
		.filter((v): v is string => typeof v === "string");
	const values: Record<string, string> = {};
	for (const [k, v] of formData.entries())
		if (typeof v === "string" && KEPT_FIELD.test(k)) put(values, k, v);
	try {
		const result = await _signUp(user, {
			registrationId,
			personIds,
			answers: readAnswers(formData),
			...readSelections(formData),
		});
		revalidatePath(`/registrations/${registrationId}`);
		revalidatePath("/calendar");
		revalidatePath("/my", "layout");
		return { attempt: (prev?.attempt ?? 0) + 1, result };
	} catch (err) {
		return { ...failure(err, prev), values, personIds };
	}
}

export type GuestSignupState = RegFormState & {
	values?: Record<string, string>;
	done?: SaveResult & { email: string };
};

/** Public guest sign-up form (/signup/[id]). */
export async function guestSignUpFormAction(
	prev: GuestSignupState,
	formData: FormData,
): Promise<GuestSignupState> {
	const values: Record<string, string> = {};
	for (const [k, v] of formData.entries())
		if (typeof v === "string" && k !== "website") put(values, k, v);
	// A filled-in hidden field means a bot: pretend it worked, save nothing.
	if (str(formData, "website")) {
		return {
			attempt: (prev?.attempt ?? 0) + 1,
			done: { confirmed: [], waitlisted: [], email: "" },
		};
	}
	const registrationId = str(formData, "registrationId");
	const money = readSelections(formData);
	try {
		const done = await _guestSignUp({
			registrationId,
			guest: {
				firstName: str(formData, "firstName"),
				lastName: str(formData, "lastName"),
				email: str(formData, "email"),
				phone: str(formData, "phone"),
				adult: formData.get("adult") === "on",
			},
			answers: readAnswers(formData),
			selectionTypeId: str(formData, "sel:guest") || undefined,
			submissionAnswers: money.submissionAnswers,
			addOnIds: money.addOns.guest ?? [],
			discountCode: money.discountCode,
			scholarshipRequested: money.scholarshipRequested,
			scholarshipNote: money.scholarshipNote,
			agreement: money.agreement,
		});
		revalidatePath(`/registrations/${registrationId}`);
		return { attempt: (prev?.attempt ?? 0) + 1, done };
	} catch (err) {
		return { ...failure(err, prev), values };
	}
}

export async function addRegistrantsFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	const registrationId = str(formData, "registrationId");
	const personIds = formData
		.getAll("personIds")
		.filter((v): v is string => typeof v === "string");
	try {
		const sel = str(formData, "selectionTypeId");
		await _addRegistrants(user, {
			registrationId,
			personIds,
			answers: {},
			selections: sel
				? Object.fromEntries(personIds.map((id) => [id, sel]))
				: {},
			addOns: Object.fromEntries(
				personIds.map((id) => [
					id,
					formData
						.getAll("addOnIds")
						.filter((v): v is string => typeof v === "string"),
				]),
			),
			force: formData.get("force") === "on",
		});
	} catch (err) {
		return failure(err, prev);
	}
	revalidatePath(`/registrations/${registrationId}`, "layout");
	return { attempt: (prev?.attempt ?? 0) + 1 };
}

export async function cancelRegistrantFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _cancelRegistrant(user, { id: str(formData, "id") });
	revalidatePath("/registrations");
	revalidatePath("/calendar");
	revalidatePath("/my", "layout");
	const back = str(formData, "back");
	if (back.startsWith("/registrations/") || safeMyReturn(back)) redirect(back);
}

export async function confirmRegistrantFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _confirmRegistrant(user, { id: str(formData, "id") });
	revalidatePath("/registrations", "layout");
	const back = str(formData, "back");
	if (back.startsWith("/registrations/")) redirect(back);
}

// ─── Approval (docs/07 § 114) ──────────────────────────────────────────────

async function loadSubmissionForApproval(id: string) {
	const sub = await db.registrationSubmission.findFirst({
		where: { id, registration: { deletedAt: null } },
		select: {
			id: true,
			number: true,
			registrationId: true,
			awaitingApprovalSince: true,
			ticketCode: true,
			signedUpByUserId: true,
			registration: { select: { capacity: true } },
			contactPerson: { select: { email: true } },
			registrants: {
				where: { status: { in: ["confirmed", "waitlisted"] } },
				select: {
					id: true,
					personId: true,
					status: true,
					person: {
						select: { firstName: true, nickname: true, lastName: true },
					},
				},
			},
		},
	});
	if (!sub) throw new NotFoundError("Submission", id);
	return sub;
}

async function signerEmail(sub: {
	signedUpByUserId: string | null;
	contactPerson: { email: string | null } | null;
}): Promise<string | null> {
	if (sub.signedUpByUserId) {
		const u = await db.user.findUnique({
			where: { id: sub.signedUpByUserId },
			select: { email: true },
		});
		if (u?.email) return u.email;
	}
	return sub.contactPerson?.email ?? null;
}

/** Say yes: confirmed people get the tag and the confirmation email. */
export async function _approveSubmission(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id } = submissionIdSchema.parse(input);
	requirePermission(user, "registration.edit");
	const sub = await loadSubmissionForApproval(id);
	if (!sub.awaitingApprovalSince) {
		throw new ConflictError("This registration isn't waiting for approval.");
	}
	const confirmedIds = sub.registrants
		.filter((x) => x.status === "confirmed")
		.map((x) => x.personId);
	await db.$transaction(async (tx) => {
		await lock(tx, sub.registrationId);
		await tx.registrationSubmission.update({
			where: { id },
			data: {
				awaitingApprovalSince: null,
				approvedAt: new Date(),
				approvedByUserId: user.id,
				declinedAt: null,
			},
		});
		await applyConfirmTag(tx, sub.registrationId, confirmedIds, user.id);
		await audit(
			{
				actorUserId: user.id,
				action: "registration.submission_approved",
				entityType: "Registration",
				entityId: sub.registrationId,
				metadata: { submissionId: id, number: sub.number },
			},
			tx,
		);
	});
	const to = await signerEmail(sub);
	if (to && emailEnabled()) {
		const e = await emailEvent(sub.registrationId);
		if (e) {
			const names = sub.registrants
				.filter((x) => x.status === "confirmed")
				.map(
					(x) =>
						`${x.person.nickname || x.person.firstName} ${x.person.lastName}`,
				);
			const m = approvedEmail(e, names, sub.ticketCode);
			after(() => sendEmail({ to, ...m }));
		}
	}
}

/** Say no: everyone on it is cancelled and their spots open up. */
export async function _declineSubmission(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const f = declineSubmissionSchema.parse(input);
	requirePermission(user, "registration.edit");
	const sub = await loadSubmissionForApproval(f.id);
	if (!sub.awaitingApprovalSince) {
		throw new ConflictError("This registration isn't waiting for approval.");
	}
	const promoted = await db.$transaction(async (tx) => {
		await lock(tx, sub.registrationId);
		const now = new Date();
		await tx.registrationSubmission.update({
			where: { id: f.id },
			data: { awaitingApprovalSince: null, declinedAt: now },
		});
		await tx.registrant.updateMany({
			where: { id: { in: sub.registrants.map((x) => x.id) } },
			data: { status: "cancelled", cancelledAt: now, queuedAt: null },
		});
		const moved = sub.registrants.some((x) => x.status === "confirmed")
			? await promoteWaitlist(tx, sub.registrationId, sub.registration.capacity)
			: [];
		await audit(
			{
				actorUserId: user.id,
				action: "registration.submission_declined",
				entityType: "Registration",
				entityId: sub.registrationId,
				metadata: {
					submissionId: f.id,
					number: sub.number,
					promoted: moved.length,
				},
			},
			tx,
		);
		return moved;
	});
	await notifyPromoted(sub.registrationId, promoted);
	const to = await signerEmail(sub);
	if (to && emailEnabled()) {
		const e = await emailEvent(sub.registrationId);
		if (e) {
			const m = declinedEmail(e, f.note);
			after(() => sendEmail({ to, ...m }));
		}
	}
}

/** Turn "a leader approves each registration" on or off. */
export async function _setRequiresApproval(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const f = requiresApprovalSchema.parse(input);
	requirePermission(user, "registration.manage");
	await loadRegistration(f.id);
	await db.registration.update({
		where: { id: f.id },
		data: { requiresApproval: f.on },
	});
}

export async function approveSubmissionFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _approveSubmission(user, { id: str(formData, "id") });
	revalidatePath(`/registrations/${str(formData, "registrationId")}`, "layout");
}

export async function declineSubmissionFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _declineSubmission(user, {
		id: str(formData, "id"),
		note: str(formData, "note"),
	});
	revalidatePath(`/registrations/${str(formData, "registrationId")}`, "layout");
}

export async function setRequiresApprovalFormAction(
	prev: RegFormState,
	formData: FormData,
): Promise<RegFormState> {
	const user = await getCurrentUser();
	const id = str(formData, "id");
	try {
		await _setRequiresApproval(user, { id, on: formData.get("on") === "on" });
	} catch (err) {
		return failure(err, prev);
	}
	revalidatePath(`/registrations/${id}`, "layout");
	return { attempt: (prev?.attempt ?? 0) + 1 };
}
