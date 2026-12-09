// Custom field writes (docs/07 § 24).
// - fields.manage (admin, staff): define, rename, archive fields.
// - Answers: People editors ("full" access) can set every field; the person
//   themselves and parents of a child ("own"/"family") only member-editable
//   fields. Children follow the normal protection via resolveProfileEditAccess.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { resolveProfileEditAccess } from "@/modules/people/edit-access";
import {
	createFieldSchema,
	setFieldActiveSchema,
	setFieldValuesSchema,
	updateFieldSchema,
} from "./schema";
import { normalizeFieldValue, parseOptions, readOptions } from "./values";

async function assertNameFree(name: string, exceptId?: string) {
	const clash = await db.customField.findFirst({
		where: {
			name: { equals: name, mode: "insensitive" },
			...(exceptId ? { NOT: { id: exceptId } } : {}),
		},
		select: { id: true },
	});
	if (clash) {
		throw new ConflictError(`There's already a field called "${name}".`);
	}
}

export async function _createField(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const parsed = createFieldSchema.parse(input);
	requirePermission(user, "fields.manage");
	await assertNameFree(parsed.name);
	const last = await db.customField.aggregate({ _max: { sortOrder: true } });
	return db.$transaction(async (tx) => {
		const field = await tx.customField.create({
			data: {
				name: parsed.name,
				fieldType: parsed.fieldType,
				options: parsed.fieldType === "choice" ? parsed.options : undefined,
				memberEditable: parsed.memberEditable,
				sortOrder: (last._max.sortOrder ?? 0) + 1,
			},
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "custom_field.created",
				entityType: "CustomField",
				entityId: field.id,
				metadata: { name: parsed.name, type: parsed.fieldType },
			},
			tx,
		);
		return field;
	});
}

export async function _updateField(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const parsed = updateFieldSchema.parse(input);
	requirePermission(user, "fields.manage");
	const field = await db.customField.findUnique({
		where: { id: parsed.fieldId },
		select: { id: true, fieldType: true },
	});
	if (!field) throw new NotFoundError("CustomField", parsed.fieldId);
	if (field.fieldType === "choice" && parsed.options.length < 2) {
		throw new ValidationError("A choice field needs at least two choices.");
	}
	await assertNameFree(parsed.name, field.id);
	await db.$transaction(async (tx) => {
		await tx.customField.update({
			where: { id: field.id },
			data: {
				name: parsed.name,
				memberEditable: parsed.memberEditable,
				...(field.fieldType === "choice" ? { options: parsed.options } : {}),
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: "custom_field.updated",
				entityType: "CustomField",
				entityId: field.id,
			},
			tx,
		);
	});
}

export async function _setFieldActive(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { fieldId, isActive } = setFieldActiveSchema.parse(input);
	requirePermission(user, "fields.manage");
	const field = await db.customField.findUnique({ where: { id: fieldId } });
	if (!field) throw new NotFoundError("CustomField", fieldId);
	await db.$transaction(async (tx) => {
		await tx.customField.update({ where: { id: fieldId }, data: { isActive } });
		await audit(
			{
				actorUserId: user.id,
				action: isActive ? "custom_field.restored" : "custom_field.archived",
				entityType: "CustomField",
				entityId: fieldId,
			},
			tx,
		);
	});
}

/** Field-level problems keyed by field id (for showing next to inputs). */
export type FieldErrors = Record<string, string>;

export async function _setFieldValues(
	user: AppUser,
	input: unknown,
): Promise<{ changed: number; errors: FieldErrors }> {
	const parsed = setFieldValuesSchema.parse(input);
	const access = await resolveProfileEditAccess(user, parsed.personId);
	if (access === null) {
		// Can't edit — but don't reveal whether the person exists.
		throw new NotFoundError("Person", parsed.personId);
	}
	const ids = Object.keys(parsed.values);
	const fields = await db.customField.findMany({
		where: { id: { in: ids }, isActive: true },
		select: { id: true, fieldType: true, options: true, memberEditable: true },
	});
	if (fields.length !== ids.length) {
		throw new NotFoundError("CustomField", ids.join(","));
	}
	if (access !== "full" && fields.some((f) => !f.memberEditable)) {
		throw new ForbiddenError("Only staff can change that field.");
	}

	const errors: FieldErrors = {};
	const writes: { fieldId: string; value: string | null }[] = [];
	for (const f of fields) {
		const r = normalizeFieldValue(
			{ fieldType: f.fieldType, options: readOptions(f.options) },
			parsed.values[f.id] ?? "",
		);
		if (r.ok) writes.push({ fieldId: f.id, value: r.value });
		else errors[f.id] = r.message;
	}
	if (Object.keys(errors).length > 0) return { changed: 0, errors };

	const current = new Map(
		(
			await db.customFieldValue.findMany({
				where: { personId: parsed.personId, fieldId: { in: ids } },
				select: { fieldId: true, value: true },
			})
		).map((v) => [v.fieldId, v.value]),
	);
	const changes = writes.filter(
		(w) => (current.get(w.fieldId) ?? null) !== w.value,
	);
	if (changes.length === 0) return { changed: 0, errors };

	await db.$transaction(async (tx) => {
		for (const w of changes) {
			if (w.value === null) {
				await tx.customFieldValue.deleteMany({
					where: { personId: parsed.personId, fieldId: w.fieldId },
				});
			} else {
				await tx.customFieldValue.upsert({
					where: {
						personId_fieldId: { personId: parsed.personId, fieldId: w.fieldId },
					},
					create: {
						personId: parsed.personId,
						fieldId: w.fieldId,
						value: w.value,
						updatedByUserId: user.id,
					},
					update: { value: w.value, updatedByUserId: user.id },
				});
			}
		}
		await audit(
			{
				actorUserId: user.id,
				action: "person.custom_fields_updated",
				entityType: "Person",
				entityId: parsed.personId,
				// Field ids only — answers stay out of the audit log.
				metadata: { fieldIds: changes.map((c) => c.fieldId), scope: access },
			},
			tx,
		);
	});
	return { changed: changes.length, errors };
}

// ── Form wrappers ────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

export async function createFieldFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	await _createField(user, {
		name: str(formData, "name"),
		fieldType: str(formData, "fieldType"),
		options: parseOptions(str(formData, "options")),
		memberEditable: str(formData, "memberEditable") === "on",
	});
	revalidatePath("/people/fields");
	redirect("/people/fields");
}

export async function updateFieldFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	await _updateField(user, {
		fieldId: str(formData, "fieldId"),
		name: str(formData, "name"),
		options: parseOptions(str(formData, "options")),
		memberEditable: str(formData, "memberEditable") === "on",
	});
	revalidatePath("/people/fields");
	redirect("/people/fields");
}

export async function setFieldActiveFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _setFieldActive(user, {
		fieldId: str(formData, "fieldId"),
		isActive: str(formData, "isActive") === "true",
	});
	revalidatePath("/people/fields");
	redirect("/people/fields");
}

export type SetValuesState = {
	errors: FieldErrors;
	/** What was typed, so the form can show it again. */
	values: Record<string, string>;
	attempt: number;
} | null;

/** useActionState-compatible: returns errors, or redirects when saved. */
export async function setFieldValuesFormAction(
	_prev: SetValuesState,
	formData: FormData,
): Promise<SetValuesState> {
	const user = await getCurrentUser();
	const personId = str(formData, "personId");
	const values: Record<string, string> = {};
	for (const [k, v] of formData.entries()) {
		if (k.startsWith("field:") && typeof v === "string") {
			values[k.slice("field:".length)] = v;
		}
	}
	const { errors } = await _setFieldValues(user, { personId, values });
	if (Object.keys(errors).length > 0) {
		return { errors, values, attempt: (_prev?.attempt ?? 0) + 1 };
	}
	revalidatePath(`/people/${personId}`);
	redirect(`/people/${personId}#more`);
}
