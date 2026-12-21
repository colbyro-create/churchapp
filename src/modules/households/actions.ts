// Household writes (docs/07 § 4). Every action needs `household.manage`
// (admin, staff, planner, leader with People:edit). Children (18 and under)
// can only be added, moved or removed by roles that can see them
// (`people.read_minors`); for everyone else they behave as if missing.
//
// `people.household_id` is kept in sync with `household_members` as the
// person's main household. For now a person belongs to one household.

"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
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
import { minorBirthdateCutoff } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { moveIntoHousehold } from "./family-self";
import {
	addHouseholdMemberSchema,
	createHouseholdSchema,
	removeHouseholdMemberSchema,
	renameHouseholdSchema,
	setHouseholdRoleSchema,
} from "./schema";

type Tx = Prisma.TransactionClient;
type Opts = { today?: Date };

/** Load a live person the user may manage; children need read_minors. */
async function loadPerson(
	tx: Tx,
	user: AppUser,
	personId: string,
	today: Date,
) {
	const person = await tx.person.findFirst({
		where: { id: personId, deletedAt: null },
		select: {
			id: true,
			lastName: true,
			birthdate: true,
			campusId: true,
			householdId: true,
		},
	});
	if (!person) throw new NotFoundError("Person", personId);
	const isMinor =
		person.birthdate !== null && person.birthdate > minorBirthdateCutoff(today);
	if (isMinor && !can(user, "people.read_minors")) {
		throw new NotFoundError("Person", personId);
	}
	return person;
}

async function loadHousehold(tx: Tx, householdId: string) {
	const household = await tx.household.findFirst({
		where: { id: householdId, deletedAt: null },
		select: { id: true, name: true, primaryPersonId: true },
	});
	if (!household) throw new NotFoundError("Household", householdId);
	return household;
}

/** Start a household around one person, who becomes its head. */
export async function _createHousehold(
	user: AppUser,
	input: unknown,
	{ today = new Date() }: Opts = {},
): Promise<{ id: string }> {
	requirePermission(user, "household.manage");
	const parsed = createHouseholdSchema.parse(input);
	return db.$transaction(async (tx) => {
		const person = await loadPerson(tx, user, parsed.personId, today);
		if (person.householdId) {
			throw new ConflictError("This person is already in a household.");
		}
		const household = await tx.household.create({
			data: {
				name: `${person.lastName} Household`,
				campusId: person.campusId,
				primaryPersonId: person.id,
			},
			select: { id: true },
		});
		await tx.householdMember.create({
			data: { householdId: household.id, personId: person.id, role: "head" },
		});
		await tx.person.update({
			where: { id: person.id },
			data: { householdId: household.id },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "household.created",
				entityType: "Household",
				entityId: household.id,
				metadata: { personId: person.id },
			},
			tx,
		);
		return household;
	});
}

export async function _renameHousehold(
	user: AppUser,
	input: unknown,
): Promise<void> {
	requirePermission(user, "household.manage");
	const parsed = renameHouseholdSchema.parse(input);
	await db.$transaction(async (tx) => {
		await loadHousehold(tx, parsed.householdId);
		await tx.household.update({
			where: { id: parsed.householdId },
			data: { name: parsed.name },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "household.renamed",
				entityType: "Household",
				entityId: parsed.householdId,
			},
			tx,
		);
	});
}

export async function _addHouseholdMember(
	user: AppUser,
	input: unknown,
	{ today = new Date() }: Opts = {},
): Promise<void> {
	requirePermission(user, "household.manage");
	const parsed = addHouseholdMemberSchema.parse(input);
	await db.$transaction(async (tx) => {
		await loadHousehold(tx, parsed.householdId);
		const person = await loadPerson(tx, user, parsed.personId, today);
		if (person.householdId === parsed.householdId) {
			throw new ConflictError("Already in this household.");
		}
		if (person.householdId) {
			// In another household (docs/07 § 121): move them here. Their
			// children come too only if no grown-up is left behind; an emptied
			// household is closed.
			await moveIntoHousehold(
				tx,
				person.id,
				parsed.householdId,
				parsed.role,
				user.id,
			);
			if (parsed.role === "head")
				await tx.household.update({
					where: { id: parsed.householdId },
					data: { primaryPersonId: person.id },
				});
			return;
		}
		await tx.householdMember.create({
			data: {
				householdId: parsed.householdId,
				personId: person.id,
				role: parsed.role,
			},
		});
		await tx.person.update({
			where: { id: person.id },
			data: { householdId: parsed.householdId },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "household.member_added",
				entityType: "Household",
				entityId: parsed.householdId,
				metadata: { personId: person.id, role: parsed.role },
			},
			tx,
		);
	});
}

export async function _setHouseholdRole(
	user: AppUser,
	input: unknown,
	{ today = new Date() }: Opts = {},
): Promise<void> {
	requirePermission(user, "household.manage");
	const parsed = setHouseholdRoleSchema.parse(input);
	await db.$transaction(async (tx) => {
		const household = await loadHousehold(tx, parsed.householdId);
		await loadPerson(tx, user, parsed.personId, today);
		const updated = await tx.householdMember.updateMany({
			where: { householdId: parsed.householdId, personId: parsed.personId },
			data: { role: parsed.role },
		});
		if (updated.count === 0)
			throw new NotFoundError("HouseholdMember", parsed.personId);
		// The head is the household's primary contact.
		if (parsed.role === "head") {
			await tx.household.update({
				where: { id: household.id },
				data: { primaryPersonId: parsed.personId },
			});
		}
		await audit(
			{
				actorUserId: user.id,
				action: "household.role_changed",
				entityType: "Household",
				entityId: parsed.householdId,
				metadata: { personId: parsed.personId, role: parsed.role },
			},
			tx,
		);
	});
}

/** Remove someone; an emptied household is soft-deleted. */
export async function _removeHouseholdMember(
	user: AppUser,
	input: unknown,
	{ today = new Date() }: Opts = {},
): Promise<{ householdDeleted: boolean }> {
	requirePermission(user, "household.manage");
	const parsed = removeHouseholdMemberSchema.parse(input);
	return db.$transaction(async (tx) => {
		const household = await loadHousehold(tx, parsed.householdId);
		await loadPerson(tx, user, parsed.personId, today);
		const removed = await tx.householdMember.deleteMany({
			where: { householdId: parsed.householdId, personId: parsed.personId },
		});
		if (removed.count === 0)
			throw new NotFoundError("HouseholdMember", parsed.personId);
		await tx.person.updateMany({
			where: { id: parsed.personId, householdId: parsed.householdId },
			data: { householdId: null },
		});

		const remaining = await tx.householdMember.findMany({
			where: { householdId: household.id, person: { deletedAt: null } },
			select: { personId: true, role: true },
		});
		let householdDeleted = false;
		if (remaining.length === 0) {
			await tx.household.update({
				where: { id: household.id },
				data: { deletedAt: new Date(), primaryPersonId: null },
			});
			householdDeleted = true;
		} else if (household.primaryPersonId === parsed.personId) {
			const next =
				remaining.find((m) => m.role === "head") ??
				remaining.find((m) => m.role === "spouse") ??
				remaining.find((m) => m.role === "adult") ??
				remaining[0];
			await tx.household.update({
				where: { id: household.id },
				data: { primaryPersonId: next?.personId ?? null },
			});
		}
		await audit(
			{
				actorUserId: user.id,
				action: "household.member_removed",
				entityType: "Household",
				entityId: household.id,
				metadata: { personId: parsed.personId, householdDeleted },
			},
			tx,
		);
		return { householdDeleted };
	});
}

// ─── Form wrappers ──────────────────────────────────────────────────────────
// Expected problems (already in a household, bad input) come back to the
// manage page as ?error=… instead of an error screen.

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

function friendly(err: unknown): string | null {
	if (err instanceof ConflictError) return err.message;
	if (err instanceof ValidationError || err instanceof ZodError) {
		return "Please check the form and try again.";
	}
	if (err instanceof NotFoundError)
		return "That person or household wasn't found.";
	if (err instanceof ForbiddenError) return "You don't have access to do that.";
	return null;
}

async function run(
	householdId: string,
	work: (user: AppUser) => Promise<unknown>,
	after?: string,
): Promise<never> {
	const user = await getCurrentUser();
	let error: string | null = null;
	try {
		await work(user);
	} catch (err) {
		error = friendly(err);
		if (error === null) throw err;
	}
	revalidatePath(`/households/${householdId}`);
	revalidatePath("/people");
	redirect(
		error
			? `/households/${householdId}?error=${encodeURIComponent(error)}`
			: (after ?? `/households/${householdId}`),
	);
}

export async function createHouseholdFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const personId = str(formData, "personId");
	const { id } = await _createHousehold(user, { personId });
	revalidatePath(`/people/${personId}`);
	redirect(`/households/${id}`);
}

export async function renameHouseholdFormAction(
	formData: FormData,
): Promise<void> {
	const householdId = str(formData, "householdId");
	await run(householdId, (u) =>
		_renameHousehold(u, { householdId, name: str(formData, "name") }),
	);
}

export async function addHouseholdMemberFormAction(
	formData: FormData,
): Promise<void> {
	const householdId = str(formData, "householdId");
	await run(householdId, (u) =>
		_addHouseholdMember(u, {
			householdId,
			personId: str(formData, "personId"),
			role: str(formData, "role"),
		}),
	);
}

export async function setHouseholdRoleFormAction(
	formData: FormData,
): Promise<void> {
	const householdId = str(formData, "householdId");
	await run(householdId, (u) =>
		_setHouseholdRole(u, {
			householdId,
			personId: str(formData, "personId"),
			role: str(formData, "role"),
		}),
	);
}

export async function removeHouseholdMemberFormAction(
	formData: FormData,
): Promise<void> {
	const householdId = str(formData, "householdId");
	const personId = str(formData, "personId");
	const user = await getCurrentUser();
	let error: string | null = null;
	let deleted = false;
	try {
		deleted = (await _removeHouseholdMember(user, { householdId, personId }))
			.householdDeleted;
	} catch (err) {
		error = friendly(err);
		if (error === null) throw err;
	}
	revalidatePath(`/people/${personId}`);
	revalidatePath("/people");
	if (error)
		redirect(`/households/${householdId}?error=${encodeURIComponent(error)}`);
	redirect(deleted ? `/people/${personId}` : `/households/${householdId}`);
}
