// People writes.
//
// Pattern matches src/modules/campuses/actions.ts: `_verbNoun(user, input)`
// internal helpers + `verbNounFormAction(formData)` server action wrappers.
//
// Permission mapping (see docs/04):
//   • `_createPerson`       → people.create (admin, planner)
//   • `_updatePerson`       → people.update (admin, planner; member on own)
//   • `_softDeletePerson`   → people.delete (admin only)
//
// `_updatePerson` loads the target Person FIRST so the resource-scoped check
// (member ↔ own Person via `isOwnPerson`) has the Person's userId available.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	type CreatePersonInput,
	createPersonSchema,
	type SoftDeletePersonInput,
	softDeletePersonSchema,
	type UpdatePersonInput,
	updatePersonSchema,
} from "./schema";

// ─── Internal helpers ───────────────────────────────────────────────────────

function toDbBirthdate(value: string | null | undefined): Date | null {
	// Empty string from forms should be treated as null.
	if (!value) return null;
	return new Date(`${value}T00:00:00Z`);
}

function nullIfEmpty(value: string | null | undefined): string | null {
	return value && value.length > 0 ? value : null;
}

export async function _createPerson(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	requirePermission(user, "people.create");
	const parsed: CreatePersonInput = createPersonSchema.parse(input);

	return db.$transaction(async (tx) => {
		const campus = await tx.campus.findUnique({
			where: { id: parsed.campusId },
			select: { id: true, isActive: true },
		});
		if (!campus) {
			throw new ValidationError("Campus not found", [
				{ path: ["campusId"], message: "Campus not found" },
			]);
		}

		const row = await tx.person.create({
			data: {
				firstName: parsed.firstName,
				lastName: parsed.lastName,
				email: nullIfEmpty(parsed.email),
				phone: nullIfEmpty(parsed.phone),
				campusId: parsed.campusId,
				birthdate: toDbBirthdate(parsed.birthdate),
			},
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "person.created",
				entityType: "Person",
				entityId: row.id,
				metadata: {
					firstName: parsed.firstName,
					lastName: parsed.lastName,
					campusId: parsed.campusId,
				},
			},
			tx,
		);

		return row;
	});
}

export async function _updatePerson(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const parsed: UpdatePersonInput = updatePersonSchema.parse(input);

	// Load the target first so resource-scoped permission (member ↔ own) can
	// evaluate `userId`. Also serves as the NotFound check.
	const existing = await db.person.findFirst({
		where: { id: parsed.id, deletedAt: null },
		select: { id: true, userId: true },
	});
	if (!existing) throw new NotFoundError("Person", parsed.id);

	requirePermission(user, "people.update", existing);

	return db.$transaction(async (tx) => {
		const campus = await tx.campus.findUnique({
			where: { id: parsed.campusId },
			select: { id: true },
		});
		if (!campus) {
			throw new ValidationError("Campus not found", [
				{ path: ["campusId"], message: "Campus not found" },
			]);
		}

		const row = await tx.person.update({
			where: { id: parsed.id },
			data: {
				firstName: parsed.firstName,
				lastName: parsed.lastName,
				email: nullIfEmpty(parsed.email),
				phone: nullIfEmpty(parsed.phone),
				campusId: parsed.campusId,
				birthdate: toDbBirthdate(parsed.birthdate),
			},
			select: { id: true },
		});

		await audit(
			{
				actorUserId: user.id,
				action: "person.updated",
				entityType: "Person",
				entityId: row.id,
				metadata: {
					firstName: parsed.firstName,
					lastName: parsed.lastName,
					campusId: parsed.campusId,
				},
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

export async function createPersonFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const { id } = await _createPerson(user, {
		firstName: stringField(formData, "firstName"),
		lastName: stringField(formData, "lastName"),
		email: optionalStringField(formData, "email"),
		phone: optionalStringField(formData, "phone"),
		campusId: stringField(formData, "campusId"),
		birthdate: optionalStringField(formData, "birthdate"),
	});
	revalidatePath("/people");
	redirect(`/people/${id}`);
}

export async function updatePersonFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const id = stringField(formData, "id");
	await _updatePerson(user, {
		id,
		firstName: stringField(formData, "firstName"),
		lastName: stringField(formData, "lastName"),
		email: optionalStringField(formData, "email"),
		phone: optionalStringField(formData, "phone"),
		campusId: stringField(formData, "campusId"),
		birthdate: optionalStringField(formData, "birthdate"),
	});
	revalidatePath("/people");
	revalidatePath(`/people/${id}`);
	redirect(`/people/${id}`);
}

export async function softDeletePersonFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _softDeletePerson(user, { id: stringField(formData, "id") });
	revalidatePath("/people");
	redirect("/people");
}
