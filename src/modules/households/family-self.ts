// Family self-service (docs/07 § 119): people build their own household
// without the office.
//   • Everyone with a record gets a household (made on first need).
//   • A household grown-up texts a spouse / another adult an invite link;
//     they open it, sign in and tap "Join this family". Adults can't be
//     added by name — the other person has to say yes.
//   • A joiner with no record: if the household already has an unlinked
//     grown-up with the same name (e.g. imported from Planning Center), the
//     account is tied to that record instead of making a duplicate.
//   • Optional "Family changes need staff OK" (off by default): joins and
//     new children wait in /people/family-requests for admin + staff.

import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { minorBirthdateCutoff } from "@/lib/date/minors";
import { db } from "@/lib/db";
import { toDbDate } from "@/modules/people/profile-data";
import { myRecordSchema } from "@/modules/people/self-record-schema";
import { fireLater } from "@/modules/workflows/triggers";
import {
	FAMILY_CODE_RE,
	householdNameFor,
	INVITE_DAYS,
	inviteState,
	joinRole,
	leavingPlan,
	MAX_OPEN_INVITES,
	newFamilyCode,
} from "./family-rules";
import { ADULT_HOUSEHOLD_ROLES, addChildSchema } from "./schema";

type Tx = Prisma.TransactionClient;
const DAY = 86_400_000;

const adultMsg =
	"This is for grown-ups. Children are added by a parent from their family.";

// ─── Settings ───────────────────────────────────────────────────────────────

export async function getFamilyApproval(): Promise<boolean> {
	const row = await db.familySettings.findUnique({ where: { id: 1 } });
	return row?.requireApproval ?? false;
}

/** Staff and leaders who manage households skip the queue. */
async function needsApproval(user: AppUser): Promise<boolean> {
	if (can(user, "household.manage")) return false;
	return getFamilyApproval();
}

export async function _setFamilyApproval(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { on } = z.object({ on: z.boolean() }).parse(input);
	requirePermission(user, "household.requests");
	await db.familySettings.upsert({
		where: { id: 1 },
		create: { id: 1, requireApproval: on },
		update: { requireApproval: on },
	});
	await audit({
		actorUserId: user.id,
		action: "family.approval_set",
		entityType: "FamilySettings",
		entityId: "1",
		metadata: { on },
	});
}

// ─── My household ───────────────────────────────────────────────────────────

async function myPerson(user: AppUser) {
	if (!user.personId) throw new ForbiddenError("household.start");
	const me = await db.person.findFirst({
		where: { id: user.personId, deletedAt: null },
		select: {
			id: true,
			lastName: true,
			birthdate: true,
			campusId: true,
			householdId: true,
			household: { select: { deletedAt: true } },
		},
	});
	if (!me) throw new NotFoundError("Person", user.personId);
	return me;
}

function isMinor(birthdate: Date | null, now = new Date()): boolean {
	return birthdate !== null && birthdate > minorBirthdateCutoff(now);
}

/** Make a household with this person as head (inside a transaction). */
export async function startHouseholdFor(
	tx: Tx,
	person: { id: string; lastName: string; campusId: string },
	actorUserId: string,
): Promise<string> {
	const h = await tx.household.create({
		data: {
			name: householdNameFor(person.lastName),
			campusId: person.campusId,
			primaryPersonId: person.id,
		},
		select: { id: true },
	});
	await tx.person.update({
		where: { id: person.id },
		data: { householdId: h.id },
	});
	await tx.householdMember.create({
		data: { householdId: h.id, personId: person.id, role: "head" },
	});
	await audit(
		{
			actorUserId,
			action: "household.self_started",
			entityType: "Household",
			entityId: h.id,
			metadata: { personId: person.id },
		},
		tx,
	);
	return h.id;
}

/** Your household's id, making one (you as head) if you have none yet. */
export async function _ensureMyHousehold(user: AppUser): Promise<string> {
	const me = await myPerson(user);
	if (me.householdId && !me.household?.deletedAt) return me.householdId;
	requirePermission(user, "household.start");
	if (isMinor(me.birthdate)) throw new ValidationError(adultMsg);
	return db.$transaction((tx) => startHouseholdFor(tx, me, user.id));
}

async function familyResource(householdId: string) {
	const rows = await db.householdMember.findMany({
		where: { householdId, person: { deletedAt: null } },
		select: { personId: true, role: true },
	});
	return {
		roles: rows,
		resource: {
			householdId,
			adultPersonIds: rows
				.filter((m) => ADULT_HOUSEHOLD_ROLES.includes(m.role))
				.map((m) => m.personId),
		},
	};
}

// ─── Invites ────────────────────────────────────────────────────────────────

const inviteSchema = z.object({ role: z.enum(["spouse", "adult"]) });

export async function _createFamilyInvite(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<{ id: string; code: string }> {
	const { role } = inviteSchema.parse(input);
	const householdId = await _ensureMyHousehold(user);
	const { resource } = await familyResource(householdId);
	requirePermission(user, "household.family_edit", resource);
	const open = await db.householdInvite.count({
		where: {
			householdId,
			acceptedAt: null,
			revokedAt: null,
			expiresAt: { gt: now },
		},
	});
	if (open >= MAX_OPEN_INVITES)
		throw new ConflictError(
			"You have lots of open invites. Cancel one before making another.",
		);
	const row = await db.householdInvite.create({
		data: {
			householdId,
			role,
			code: newFamilyCode((n) => randomBytes(n)),
			createdByUserId: user.id,
			expiresAt: new Date(now.getTime() + INVITE_DAYS * DAY),
		},
		select: { id: true, code: true },
	});
	await audit({
		actorUserId: user.id,
		action: "household.invite_created",
		entityType: "Household",
		entityId: householdId,
		metadata: { inviteId: row.id, role },
	});
	return row;
}

export async function _cancelFamilyInvite(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { inviteId } = z.object({ inviteId: z.string().min(1) }).parse(input);
	const invite = await db.householdInvite.findUnique({
		where: { id: inviteId },
		select: { id: true, householdId: true, acceptedAt: true },
	});
	if (!invite) throw new NotFoundError("Invite", inviteId);
	const { resource } = await familyResource(invite.householdId);
	requirePermission(user, "household.family_edit", resource);
	if (invite.acceptedAt) return;
	await db.householdInvite.update({
		where: { id: invite.id },
		data: { revokedAt: new Date() },
	});
}

export type FamilyInviteView = {
	state: ReturnType<typeof inviteState>;
	householdId: string;
	householdName: string;
	invitedBy: string;
	role: "spouse" | "adult";
};

/** What the join page shows. Names only the household and who invited. */
export async function getFamilyInvite(
	code: string,
	now = new Date(),
): Promise<FamilyInviteView | null> {
	if (!FAMILY_CODE_RE.test(code)) return null;
	const inv = await db.householdInvite.findUnique({
		where: { code },
		select: {
			householdId: true,
			role: true,
			createdByUserId: true,
			acceptedAt: true,
			revokedAt: true,
			expiresAt: true,
			household: { select: { name: true, deletedAt: true } },
		},
	});
	if (!inv || inv.household.deletedAt) return null;
	const by = await db.user.findUnique({
		where: { id: inv.createdByUserId },
		select: { firstName: true, lastName: true },
	});
	return {
		state: inviteState(inv, now),
		householdId: inv.householdId,
		householdName: inv.household.name,
		invitedBy:
			[by?.firstName, by?.lastName].filter(Boolean).join(" ") ||
			"Someone in this family",
		role: inv.role === "spouse" ? "spouse" : "adult",
	};
}

// ─── Joining ────────────────────────────────────────────────────────────────

/**
 * Put a person into a household: out of any old one (children follow when
 * no grown-up is left; an emptied household is closed), in with `role`.
 */
export async function moveIntoHousehold(
	tx: Tx,
	personId: string,
	targetId: string,
	role: "spouse" | "adult" | "head" | "other" | "child",
	actorUserId: string,
): Promise<void> {
	const person = await tx.person.findUniqueOrThrow({
		where: { id: personId },
		select: { householdId: true },
	});
	const oldId = person.householdId;
	if (oldId === targetId) {
		const has = await tx.householdMember.findFirst({
			where: { householdId: targetId, personId },
		});
		if (has) return;
	}
	const moving = [personId];
	if (oldId && oldId !== targetId) {
		const members = await tx.householdMember.findMany({
			where: { householdId: oldId, person: { deletedAt: null } },
			select: { personId: true, role: true },
		});
		const plan = leavingPlan(personId, members);
		moving.push(...plan.childrenMoving);
		if (plan.emptied) {
			await tx.household.update({
				where: { id: oldId },
				data: { deletedAt: new Date(), primaryPersonId: null },
			});
		} else {
			const stay = members.find(
				(m) =>
					!moving.includes(m.personId) &&
					ADULT_HOUSEHOLD_ROLES.includes(m.role),
			);
			await tx.household.updateMany({
				where: { id: oldId, primaryPersonId: personId },
				data: { primaryPersonId: stay?.personId ?? null },
			});
		}
	}
	await tx.householdMember.deleteMany({ where: { personId: { in: moving } } });
	await tx.person.updateMany({
		where: { id: { in: moving } },
		data: { householdId: targetId },
	});
	await tx.householdMember.createMany({
		data: moving.map((id) => ({
			householdId: targetId,
			personId: id,
			role: id === personId ? role : ("child" as const),
		})),
	});
	await audit(
		{
			actorUserId,
			action: "household.joined",
			entityType: "Household",
			entityId: targetId,
			metadata: { personId, role, from: oldId, children: moving.length - 1 },
		},
		tx,
	);
}

export type JoinResult = { status: "joined" | "waiting" | "already" };

async function openInvite(tx: Tx, code: string, now: Date) {
	if (!FAMILY_CODE_RE.test(code)) throw new NotFoundError("Invite");
	// Lock the invite so two taps can't both use it.
	const rows = await tx.$queryRaw<{ id: string }[]>`
		SELECT id FROM household_invites WHERE code = ${code} FOR UPDATE`;
	if (!rows[0]) throw new NotFoundError("Invite");
	const inv = await tx.householdInvite.findUniqueOrThrow({
		where: { id: rows[0].id },
		include: { household: { select: { deletedAt: true } } },
	});
	if (inv.household.deletedAt) throw new NotFoundError("Invite");
	const state = inviteState(inv, now);
	if (state !== "open")
		throw new ConflictError(
			state === "used"
				? "This invite has already been used. Ask for a new one."
				: state === "expired"
					? "This invite has run out. Ask for a new one."
					: "This invite was cancelled.",
		);
	return inv;
}

async function joinWith(
	tx: Tx,
	user: AppUser,
	personId: string,
	code: string,
	now: Date,
	approval: boolean,
): Promise<JoinResult> {
	const inv = await openInvite(tx, code, now);
	// A request sent to someone by name: only they may accept it.
	if (inv.invitedPersonId && inv.invitedPersonId !== personId)
		throw new NotFoundError("Invite");
	const person = await tx.person.findUniqueOrThrow({
		where: { id: personId },
		select: { householdId: true, birthdate: true },
	});
	if (isMinor(person.birthdate, now)) throw new ValidationError(adultMsg);
	const alreadyIn =
		person.householdId === inv.householdId &&
		(await tx.householdMember.count({
			where: { householdId: inv.householdId, personId },
		})) > 0;
	if (alreadyIn) return { status: "already" };
	const roles = (
		await tx.householdMember.findMany({
			where: { householdId: inv.householdId },
			select: { role: true },
		})
	).map((r) => r.role);
	const role = joinRole(inv.role === "spouse" ? "spouse" : "adult", roles);
	await tx.householdInvite.update({
		where: { id: inv.id },
		data: { acceptedAt: now, acceptedByPersonId: personId },
	});
	if (approval) {
		const pending = await tx.householdRequest.findFirst({
			where: { personId, householdId: inv.householdId, decidedAt: null },
		});
		if (!pending)
			await tx.householdRequest.create({
				data: {
					householdId: inv.householdId,
					kind: "join",
					personId,
					role,
					requestedByUserId: user.id,
				},
			});
		return { status: "waiting" };
	}
	await moveIntoHousehold(
		tx,
		personId,
		inv.householdId,
		role === "spouse" ? "spouse" : "adult",
		user.id,
	);
	return { status: "joined" };
}

export async function _joinFamily(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<JoinResult> {
	const { code } = z.object({ code: z.string().trim() }).parse(input);
	requirePermission(user, "household.join");
	const personId = user.personId as string;
	const approval = await needsApproval(user);
	return db.$transaction((tx) =>
		joinWith(tx, user, personId, code, now, approval),
	);
}

export const joinAsNewSchema = myRecordSchema.extend({
	code: z.string().trim(),
	adult: z.literal("on", { message: adultMsg }),
});

/**
 * No record yet: tie the account to an unlinked grown-up of that household
 * with the same name, or make a Visitor record and join with it.
 */
export async function _joinFamilyAsNew(
	user: AppUser,
	input: unknown,
	now = new Date(),
): Promise<JoinResult & { personId: string }> {
	const f = joinAsNewSchema.parse(input);
	requirePermission(user, "people.create_self");
	const approval = await needsApproval(user);
	let freshId: string | null = null;
	const out = await db.$transaction(
		async (tx): Promise<JoinResult & { personId: string }> => {
			if (await tx.person.findFirst({ where: { userId: user.id } }))
				throw new ConflictError("Your account already has a record.");
			const inv = await openInvite(tx, f.code, now);
			if (inv.invitedPersonId) throw new NotFoundError("Invite");
			const match = await tx.person.findFirst({
				where: {
					householdId: inv.householdId,
					deletedAt: null,
					userId: null,
					firstName: { equals: f.firstName, mode: "insensitive" },
					lastName: { equals: f.lastName, mode: "insensitive" },
					householdMemberships: {
						some: {
							householdId: inv.householdId,
							role: { in: [...ADULT_HOUSEHOLD_ROLES] },
						},
					},
				},
				select: { id: true, email: true, phone: true, birthdate: true },
			});
			if (match && !isMinor(match.birthdate, now)) {
				await tx.person.update({
					where: { id: match.id },
					data: {
						userId: user.id,
						email: match.email ?? (user.email || null),
						phone: match.phone ?? f.phone ?? null,
					},
				});
				await tx.householdInvite.update({
					where: { id: inv.id },
					data: { acceptedAt: now, acceptedByPersonId: match.id },
				});
				await audit(
					{
						actorUserId: user.id,
						action: "person.claimed",
						entityType: "Person",
						entityId: match.id,
						metadata: { via: "family-invite" },
					},
					tx,
				);
				return { status: "joined", personId: match.id };
			}
			const campusId = (
				await tx.household.findUniqueOrThrow({
					where: { id: inv.householdId },
					select: { campusId: true },
				})
			).campusId;
			const visitor = await tx.membershipStatus.findFirst({
				where: { name: "Visitor", isActive: true },
				select: { id: true },
			});
			const p = await tx.person.create({
				data: {
					userId: user.id,
					campusId,
					firstName: f.firstName,
					lastName: f.lastName,
					email: user.email || null,
					phone: f.phone ?? null,
					membershipStatusId: visitor?.id ?? null,
				},
				select: { id: true, lastName: true, campusId: true },
			});
			await audit(
				{
					actorUserId: user.id,
					action: "person.self_created",
					entityType: "Person",
					entityId: p.id,
					metadata: { via: "family-invite" },
				},
				tx,
			);
			const res = await joinWith(tx, user, p.id, f.code, now, approval);
			freshId = p.id;
			return { ...res, personId: p.id };
		},
	);
	// "Someone new signs up" automations (docs/07 § 124).
	if (freshId) fireLater({ kind: "new_profile", personIds: [freshId] });
	return out;
}

// ─── Children (with the optional staff OK) ─────────────────────────────────

/**
 * Members' "Add a child": makes a household first if you have none, and
 * waits for staff when "Family changes need staff OK" is on.
 */
export async function _addMyChild(
	user: AppUser,
	input: unknown,
): Promise<{ status: "added" | "waiting"; id: string }> {
	const raw = (input ?? {}) as Record<string, unknown>;
	const householdId =
		typeof raw.householdId === "string" && raw.householdId
			? raw.householdId
			: await _ensureMyHousehold(user);
	const parsed = addChildSchema.parse({ ...raw, householdId });
	const { resource } = await familyResource(parsed.householdId);
	requirePermission(user, "household.family_edit", resource);
	if (await needsApproval(user)) {
		const r = await db.householdRequest.create({
			data: {
				householdId: parsed.householdId,
				kind: "child",
				role: "child",
				childData: {
					firstName: parsed.firstName,
					lastName: parsed.lastName,
					birthdate: parsed.birthdate ?? null,
					gender: parsed.gender ?? null,
				},
				requestedByUserId: user.id,
			},
			select: { id: true },
		});
		return { status: "waiting", id: r.id };
	}
	const child = await createChild(db, parsed, user.id, "family");
	return { status: "added", id: child };
}

const childDataSchema = addChildSchema.omit({ householdId: true });

async function createChild(
	client: Tx | typeof db,
	c: z.infer<typeof addChildSchema>,
	actorUserId: string,
	scope: string,
): Promise<string> {
	const run = async (tx: Tx) => {
		const h = await tx.household.findFirstOrThrow({
			where: { id: c.householdId, deletedAt: null },
			select: { campusId: true },
		});
		const child = await tx.person.create({
			data: {
				firstName: c.firstName,
				lastName: c.lastName,
				birthdate: toDbDate(c.birthdate ?? null),
				gender: c.gender ?? null,
				campusId: h.campusId,
				householdId: c.householdId,
			},
			select: { id: true },
		});
		await tx.householdMember.create({
			data: { householdId: c.householdId, personId: child.id, role: "child" },
		});
		await audit(
			{
				actorUserId,
				action: "person.created",
				entityType: "Person",
				entityId: child.id,
				metadata: { scope, householdId: c.householdId },
			},
			tx,
		);
		return child.id;
	};
	return "$transaction" in client ? client.$transaction(run) : run(client);
}

// ─── Staff: the waiting list ────────────────────────────────────────────────

export async function _decideFamilyRequest(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { id, approve } = z
		.object({ id: z.string().min(1), approve: z.boolean() })
		.parse(input);
	requirePermission(user, "household.requests");
	await db.$transaction(async (tx) => {
		const rows = await tx.$queryRaw<{ id: string }[]>`
			SELECT id FROM household_requests WHERE id = ${id} AND decided_at IS NULL FOR UPDATE`;
		if (!rows[0]) throw new NotFoundError("Request", id);
		const r = await tx.householdRequest.findUniqueOrThrow({
			where: { id },
			include: { household: { select: { deletedAt: true } } },
		});
		if (approve) {
			if (r.household.deletedAt)
				throw new ConflictError("That family no longer exists.");
			if (r.kind === "join" && r.personId) {
				await moveIntoHousehold(
					tx,
					r.personId,
					r.householdId,
					r.role === "spouse" ? "spouse" : "adult",
					user.id,
				);
			} else if (r.kind === "child") {
				const data = childDataSchema.parse(r.childData);
				await createChild(
					tx,
					{ ...data, householdId: r.householdId },
					user.id,
					"family-request",
				);
			}
		}
		await tx.householdRequest.update({
			where: { id },
			data: {
				decidedAt: new Date(),
				decidedByUserId: user.id,
				outcome: approve ? "approved" : "declined",
			},
		});
		await audit(
			{
				actorUserId: user.id,
				action: approve ? "family.request_approved" : "family.request_declined",
				entityType: "HouseholdRequest",
				entityId: id,
				metadata: { kind: r.kind, householdId: r.householdId },
			},
			tx,
		);
	});
}
