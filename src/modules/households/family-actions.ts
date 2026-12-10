// Family self-service (docs/07 § 4, "member self-edit of family"):
// a household's grown-ups (head, spouse, adult) can update their children's
// personal details and add a child. Permission `household.family_edit`,
// resource = the household's adult members. Removing people, changing roles
// and church-side fields (status, join date) stay with church staff.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit/log";
import { NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { safeMyReturn } from "@/lib/congregation";
import { db } from "@/lib/db";
import { ownProfileData, toDbDate } from "@/modules/people/profile-data";
import { updateOwnProfileSchema } from "@/modules/people/schema";
import { ADULT_HOUSEHOLD_ROLES, addChildSchema } from "./schema";

async function familyOf(householdId: string) {
	const household = await db.household.findFirst({
		where: { id: householdId, deletedAt: null },
		select: {
			id: true,
			campusId: true,
			memberships: {
				where: { person: { deletedAt: null } },
				select: { personId: true, role: true },
			},
		},
	});
	if (!household) throw new NotFoundError("Household", householdId);
	return {
		...household,
		resource: {
			householdId: household.id,
			adultPersonIds: household.memberships
				.filter((m) => ADULT_HOUSEHOLD_ROLES.includes(m.role))
				.map((m) => m.personId),
		},
	};
}

/** A household grown-up edits a CHILD of that household (personal fields only). */
export async function _updateFamilyMember(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const parsed = updateOwnProfileSchema.parse(input);
	const person = await db.person.findFirst({
		where: { id: parsed.id, deletedAt: null },
		select: { id: true, householdId: true },
	});
	if (!person?.householdId) throw new NotFoundError("Person", parsed.id);

	const family = await familyOf(person.householdId);
	requirePermission(user, "household.family_edit", family.resource);
	const isChild = family.memberships.some(
		(m) => m.personId === person.id && m.role === "child",
	);
	if (!isChild) throw new NotFoundError("Person", parsed.id);

	return db.$transaction(async (tx) => {
		const { id: _id, ...fields } = parsed;
		const row = await tx.person.update({
			where: { id: person.id },
			data: ownProfileData(fields),
			select: { id: true },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "person.updated",
				entityType: "Person",
				entityId: row.id,
				metadata: { scope: "family", householdId: family.id },
			},
			tx,
		);
		return row;
	});
}

/** A household grown-up adds a child to their own household. */
export async function _addChildToHousehold(
	user: AppUser,
	input: unknown,
): Promise<{ id: string }> {
	const parsed = addChildSchema.parse(input);
	const family = await familyOf(parsed.householdId);
	requirePermission(user, "household.family_edit", family.resource);

	return db.$transaction(async (tx) => {
		const child = await tx.person.create({
			data: {
				firstName: parsed.firstName,
				lastName: parsed.lastName,
				birthdate: toDbDate(parsed.birthdate),
				gender: parsed.gender ?? null,
				campusId: family.campusId,
				householdId: family.id,
			},
			select: { id: true },
		});
		await tx.householdMember.create({
			data: { householdId: family.id, personId: child.id, role: "child" },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "person.created",
				entityType: "Person",
				entityId: child.id,
				metadata: { scope: "family", householdId: family.id },
			},
			tx,
		);
		return child;
	});
}

// ─── Form wrappers ──────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string | null {
	const v = formData.get(name);
	return typeof v === "string" && v.length > 0 ? v : null;
}

export async function updateFamilyMemberFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const opt = (n: string) => str(formData, n);
	const id = opt("id") ?? "";
	await _updateFamilyMember(user, {
		id,
		firstName: opt("firstName") ?? "",
		middleName: opt("middleName"),
		nickname: opt("nickname"),
		lastName: opt("lastName") ?? "",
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
	});
	revalidatePath(`/people/${id}`);
	revalidatePath("/my", "layout");
	redirect(safeMyReturn(formData.get("returnTo")) ?? `/people/${id}`);
}

export async function addChildFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	const { id } = await _addChildToHousehold(user, {
		householdId: str(formData, "householdId") ?? "",
		firstName: str(formData, "firstName") ?? "",
		lastName: str(formData, "lastName") ?? "",
		birthdate: str(formData, "birthdate"),
		gender: str(formData, "gender"),
	});
	revalidatePath("/my", "layout");
	redirect(safeMyReturn(formData.get("returnTo")) ?? `/people/${id}`);
}
