// People writes.
//
// Pattern matches src/modules/campuses/actions.ts: `_verbNoun(user, input)`
// internal helpers + `verbNounFormAction(formData)` server action wrappers.
//
// Permission mapping (see docs/04):
//   • `_createPerson`       → people.create
//   • `_updatePerson`       → people.update (full edit, or own profile only)
//   • `_softDeletePerson`   → people.delete (admin only)
//
// `_updatePerson` loads the target Person FIRST so the resource-scoped check
// (member ↔ own Person via `isOwnPerson`) has the Person's userId available.

"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { audit } from "@/lib/audit/log";
import {
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { safeMyReturn } from "@/lib/congregation";
import { minorBirthdateCutoff } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { ownProfileData, toDbDate } from "./profile-data";
import {
	type CreatePersonInput,
	createPersonSchema,
	type SoftDeletePersonInput,
	softDeletePersonSchema,
	type UpdateOwnProfileInput,
	type UpdatePersonInput,
	updateOwnProfileSchema,
	updatePersonSchema,
} from "./schema";

// ─── Internal helpers ───────────────────────────────────────────────────────

async function assertCampus(tx: Prisma.TransactionClient, campusId: string) {
	const campus = await tx.campus.findUnique({
		where: { id: campusId },
		select: { id: true },
	});
	if (!campus) {
		throw new ValidationError("Campus not found", [
			{ path: ["campusId"], message: "Campus not found" },
		]);
	}
}

async function assertStatus(
	tx: Prisma.TransactionClient,
	statusId: string | null | undefined,
) {
	if (!statusId) return;
	const st = await tx.membershipStatus.findUnique({
		where: { id: statusId },
		select: { id: true },
	});
	if (!st) {
		throw new ValidationError("Status not found", [
			{ path: ["membershipStatusId"], message: "Status not found" },
		]);
	}
}

export async function _createPerson(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "people.create");
	const parsed: CreatePersonInput = createPersonSchema.parse(input);

	return db.$transaction(async (tx) => {
		await assertCampus(tx, parsed.campusId);
		await assertStatus(tx, parsed.membershipStatusId);

		const row = await tx.person.create({
			data: {
				...ownProfileData(parsed),
				campusId: parsed.campusId,
				membershipStatusId: parsed.membershipStatusId ?? null,
				joinDate: toDbDate(parsed.joinDate),
			},
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "person.created",
				entityType: "Person",
				entityId: row.id,
				metadata: { campusId: parsed.campusId },
			},
			tx,
		);

		return row;
	});
}

/**
 * Edit a person. Two shapes, decided by the caller's access:
 *   • People edit access (admin, staff, planner, leader with People:edit) →
 *     every field, including status, join date and location.
 *   • Only their own profile (members, volunteers, leaders without People
 *     access) → personal fields only; church-side fields are ignored.
 * Children (18 and under) can only be edited by roles that can see them.
 */
export async function _updatePerson(
	user: AppUser,
	input: unknown,
	{
		today = new Date(),
		ownOnly = false,
	}: { today?: Date; ownOnly?: boolean } = {},
): Promise<{ id: string }> {
	// Zod first (fields everyone may send); church-side fields are checked
	// below once we know the caller may set them.
	const own: UpdateOwnProfileInput = updateOwnProfileSchema.parse(input);
	const id = own.id;

	// Load the target first so resource-scoped permission (member ↔ own) can
	// evaluate `userId`. Also serves as the NotFound check.
	const existing = await db.person.findFirst({
		where: { id, deletedAt: null },
		select: { id: true, userId: true, birthdate: true },
	});
	if (!existing) throw new NotFoundError("Person", id);

	requirePermission(user, "people.update", existing);

	const isMinor =
		existing.birthdate !== null &&
		existing.birthdate > minorBirthdateCutoff(today);
	const isSelf = existing.userId !== null && existing.userId === user.id;
	if (isMinor && !isSelf && !can(user, "people.read_minors")) {
		// Same answer as a missing record: don't confirm the child exists.
		throw new NotFoundError("Person", id);
	}

	// `ownOnly`: the members-app "Edit my info" form, which never sends
	// church-side fields (campus, status, join date). Staff saving their own
	// info there take the own-profile path too, so the missing fields don't
	// fail the full-edit checks.
	if (ownOnly && !isSelf) throw new NotFoundError("Person", id);
	const fullAccess = !ownOnly && can(user, "people.update");

	if (!fullAccess) {
		const parsed = own;
		return db.$transaction(async (tx) => {
			const row = await tx.person.update({
				where: { id },
				data: ownProfileData(parsed),
				select: { id: true },
			});
			await audit(
				{
					actorUserId: user.id,
					action: "person.updated",
					entityType: "Person",
					entityId: row.id,
					metadata: { scope: "own_profile" },
				},
				tx,
			);
			return row;
		});
	}

	const parsed: UpdatePersonInput = updatePersonSchema.parse(input);
	return db.$transaction(async (tx) => {
		await assertCampus(tx, parsed.campusId);
		await assertStatus(tx, parsed.membershipStatusId);

		const row = await tx.person.update({
			where: { id },
			data: {
				...ownProfileData(parsed),
				campusId: parsed.campusId,
				membershipStatusId: parsed.membershipStatusId ?? null,
				joinDate: toDbDate(parsed.joinDate),
			},
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "person.updated",
				entityType: "Person",
				entityId: row.id,
				metadata: { campusId: parsed.campusId },
			},
			tx,
		);

		return row;
	});
}

export async function _softDeletePerson(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "people.delete");
	const parsed: SoftDeletePersonInput = softDeletePersonSchema.parse(input);

	return db.$transaction(async (tx) => {
		const existing = await tx.person.findFirst({
			where: { id: parsed.id, deletedAt: null },
			select: { id: true },
		});
		if (!existing) throw new NotFoundError("Person", parsed.id);

		const row = await tx.person.update({
			where: { id: parsed.id },
			data: { deletedAt: new Date() },
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "person.deleted",
				entityType: "Person",
				entityId: row.id,
			},
			tx,
		);

		return row;
	});
}

// ─── Server action wrappers ─────────────────────────────────────────────────

function stringField(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

function optionalStringField(formData: FormData, name: string): string | null {
	const v = formData.get(name);
	return typeof v === "string" && v.length > 0 ? v : null;
}

/** Read every person field from a form; blanks become null. */
function personFormInput(formData: FormData) {
	const opt = (name: string) => optionalStringField(formData, name);
	return {
		firstName: stringField(formData, "firstName"),
		middleName: opt("middleName"),
		nickname: opt("nickname"),
		lastName: stringField(formData, "lastName"),
		email: opt("email"),
		phone: opt("phone"),
		birthdate: opt("birthdate"),
		gender: opt("gender"),
		maritalStatus: opt("maritalStatus"),
		anniversary: opt("anniversary"),
		addressLine1: opt("addressLine1"),
		addressLine2: opt("addressLine2"),
		city: opt("city"),
		state: opt("state"),
		postalCode: opt("postalCode"),
		campusId: stringField(formData, "campusId"),
		membershipStatusId: opt("membershipStatusId"),
		joinDate: opt("joinDate"),
	};
}

export async function createPersonFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const { id } = await _createPerson(user, personFormInput(formData));
	revalidatePath("/people");
	redirect(`/people/${id}`);
}

export async function updatePersonFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const id = stringField(formData, "id");
	await _updatePerson(user, { id, ...personFormInput(formData) });
	revalidatePath("/people");
	revalidatePath(`/people/${id}`);
	revalidatePath("/my", "layout");
	redirect(safeMyReturn(formData.get("returnTo")) ?? `/people/${id}`);
}

/**
 * Members app: save "Edit my info" (your own record only). Problems come back
 * to the form as ?error=… instead of an error screen.
 */
export async function updateMyInfoFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const id = stringField(formData, "id");
	const back = safeMyReturn(formData.get("errorTo")) ?? "/my/profile/edit";
	let error: string | null = null;
	try {
		await _updatePerson(
			user,
			{ id, ...personFormInput(formData) },
			{ ownOnly: true },
		);
	} catch (err) {
		error =
			err instanceof ZodError || err instanceof ValidationError
				? "check"
				: err instanceof NotFoundError || err instanceof ForbiddenError
					? "access"
					: "unknown";
		if (error === "unknown") console.error("updateMyInfo failed", err);
	}
	if (error) {
		const sep = back.includes("?") ? "&" : "?";
		redirect(`${back}${sep}error=${error}`);
	}
	revalidatePath("/people");
	revalidatePath(`/people/${id}`);
	revalidatePath("/my", "layout");
	redirect(safeMyReturn(formData.get("returnTo")) ?? "/my/profile?saved=1");
}

export async function softDeletePersonFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _softDeletePerson(user, { id: stringField(formData, "id") });
	revalidatePath("/people");
	redirect("/people");
}
