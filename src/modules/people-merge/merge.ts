// Merging two records into one (docs/07 § 46). Everything attached to the
// other record moves to the kept one: household, notes, tags, custom
// fields, serving (spots, team positions, blockouts, how often, requests to join), allergy/medical notes (both kept), prayer requests, sign-ups, groups, group RSVPs and attendance, and the
// sign-in account. Where both have the same thing (both in one group, both
// signed up for one event), the kept record's stays — unless the other's is
// clearly better (active over asking, leader over member, signed up over
// cancelled). The other record is then soft-deleted with merged_into_id, so
// its old details remain as history.

import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { audit } from "@/lib/audit/log";
import { ConflictError, NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
	type Choices,
	MERGE_FIELDS,
	type MergeRecord,
	mergedValues,
} from "./plan";

type Tx = Prisma.TransactionClient;

const recordSelect = {
	id: true,
	userId: true,
	pcoId: true,
	householdId: true,
	deletedAt: true,
	firstName: true,
	middleName: true,
	nickname: true,
	lastName: true,
	email: true,
	phone: true,
	birthdate: true,
	gender: true,
	maritalStatus: true,
	anniversary: true,
	joinDate: true,
	membershipStatusId: true,
	addressLine1: true,
	addressLine2: true,
	city: true,
	state: true,
	postalCode: true,
	photoR2Key: true,
} as const;

export type MergeResult = { moved: Record<string, number> };

const side = z.enum(["keep", "other"]).optional();
export const mergeSchema = z
	.object({
		keepId: z.string().min(1, "Choose two records."),
		otherId: z.string().min(1, "Choose two records."),
		choices: z
			.object(Object.fromEntries(MERGE_FIELDS.map((f) => [f, side])))
			.partial()
			.default({}),
	})
	.refine((v) => v.keepId !== v.otherId, {
		message: "Choose two different records.",
		path: ["otherId"],
	});

export const dismissSchema = z
	.object({ aId: z.string().min(1), bId: z.string().min(1) })
	.refine((v) => v.aId !== v.bId, { message: "Choose two records." });

/** Move rows from one person to another where no clash is possible. */
async function moveAll(tx: Tx, from: string, to: string) {
	const notes = await tx.personNote.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	// Both on the same spot: keep the kept record's row (docs/07 § 59).
	const keptSpots = await tx.servicePlanAssignment.findMany({
		where: { personId: to },
		select: { planId: true, teamPositionId: true },
	});
	if (keptSpots.length) {
		await tx.servicePlanAssignment.deleteMany({
			where: {
				personId: from,
				OR: keptSpots.map((k) => ({
					planId: k.planId,
					teamPositionId: k.teamPositionId,
				})),
			},
		});
	}
	const serving = await tx.servicePlanAssignment.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	await tx.household.updateMany({
		where: { primaryPersonId: from },
		data: { primaryPersonId: to },
	});
	await tx.blockout.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	// Family invites + requests (docs/07 § 119).
	await tx.householdInvite.updateMany({
		where: { acceptedByPersonId: from },
		data: { acceptedByPersonId: to },
	});
	await tx.householdInvite.updateMany({
		where: { invitedPersonId: from },
		data: { invitedPersonId: to },
	});
	await tx.householdRequest.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	// Requests to join a serve team (docs/07 § 61).
	await tx.serveRequest.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	// Forms they sent (docs/07 § 64).
	await tx.formSubmission.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	// Workflow cards (docs/07 § 65): both on the same workflow → keep the
	// kept record's card; the other one is marked removed (history kept).
	const keptCards = await tx.workflowCard.findMany({
		where: { personId: to, status: "active" },
		select: { workflowId: true },
	});
	await tx.workflowCard.updateMany({
		where: {
			personId: from,
			status: "active",
			workflowId: { in: keptCards.map((c) => c.workflowId) },
		},
		data: { status: "removed", dueAt: null, completedAt: new Date() },
	});
	await tx.workflowCard.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	// Team leaders (docs/07 § 63): leading the same team twice → keep one.
	const keptLeads = await tx.teamLeader.findMany({
		where: { personId: to },
		select: { ministryId: true },
	});
	await tx.teamLeader.deleteMany({
		where: {
			personId: from,
			ministryId: { in: keptLeads.map((l) => l.ministryId) },
		},
	});
	await tx.teamLeader.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	// How often they want to serve (docs/07 § 60): the kept record's wins.
	const pref = await tx.servingPreference.findUnique({
		where: { personId: to },
		select: { personId: true },
	});
	if (pref)
		await tx.servingPreference.deleteMany({ where: { personId: from } });
	else
		await tx.servingPreference.updateMany({
			where: { personId: from },
			data: { personId: to },
		});
	// Allergies + medical notes (docs/07 § 73): never lose one — when both
	// records have notes, both texts are kept.
	const [medTo, medFrom] = await Promise.all([
		tx.personMedical.findUnique({ where: { personId: to } }),
		tx.personMedical.findUnique({ where: { personId: from } }),
	]);
	if (medFrom && medTo) {
		const both = (x: string | null, y: string | null) => {
			const parts = [x, y]
				.map((v) => v?.trim())
				.filter((v): v is string => !!v);
			return [...new Set(parts)].join("; ") || null;
		};
		await tx.personMedical.update({
			where: { personId: to },
			data: {
				allergies: both(medTo.allergies, medFrom.allergies),
				medicalNotes: both(medTo.medicalNotes, medFrom.medicalNotes),
			},
		});
		await tx.personMedical.delete({ where: { personId: from } });
	} else if (medFrom) {
		await tx.personMedical.update({
			where: { personId: from },
			data: { personId: to },
		});
	}
	await tx.prayerRequest.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	// Church emails (docs/07 § 67): greetings already sent this year on the
	// kept record win; list email history moves over. Turned-off emails stay
	// off if either record had turned them off.
	const keptGreetings = await tx.greetingSend.findMany({
		where: { personId: to },
		select: { kind: true, year: true },
	});
	for (const g of keptGreetings) {
		await tx.greetingSend.deleteMany({
			where: { personId: from, kind: g.kind, year: g.year },
		});
	}
	await tx.greetingSend.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	await tx.listEmailRecipient.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	// Church messages (docs/07 § 115): one row per message; the kept
	// record's wins when both got the same message.
	const keptMessages = await tx.churchMessageRecipient.findMany({
		where: { personId: to },
		select: { messageId: true },
	});
	await tx.churchMessageRecipient.deleteMany({
		where: {
			personId: from,
			messageId: { in: keptMessages.map((m) => m.messageId) },
		},
	});
	await tx.churchMessageRecipient.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	// Kids check-in (docs/07 § 69): one check-in per session; the kept
	// record's wins when both were checked in to the same session.
	const keptSessions = await tx.checkin.findMany({
		where: { personId: to },
		select: { sessionId: true },
	});
	await tx.checkin.deleteMany({
		where: {
			personId: from,
			sessionId: { in: keptSessions.map((c) => c.sessionId) },
		},
	});
	await tx.checkin.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	const optOut = await tx.person.findUnique({
		where: { id: from },
		select: { emailOptOutAt: true },
	});
	if (optOut?.emailOptOutAt) {
		await tx.person.updateMany({
			where: { id: to, emailOptOutAt: null },
			data: { emailOptOutAt: optOut.emailOptOutAt },
		});
	}
	// Sign-ups they filled in as the contact (docs/07 § 56).
	await tx.registrationSubmission.updateMany({
		where: { contactPersonId: from },
		data: { contactPersonId: to },
	});
	// Serve-team positions: keep one row per position.
	const kept = new Set(
		(
			await tx.positionVolunteer.findMany({
				where: { personId: to },
				select: { teamPositionId: true },
			})
		).map((r) => r.teamPositionId),
	);
	await tx.positionVolunteer.deleteMany({
		where: { personId: from, teamPositionId: { in: [...kept] } },
	});
	await tx.positionVolunteer.updateMany({
		where: { personId: from },
		data: { personId: to },
	});
	return { notes: notes.count, serving: serving.count };
}

async function moveTags(tx: Tx, from: string, to: string) {
	const have = new Set(
		(
			await tx.personTag.findMany({
				where: { personId: to },
				select: { tagId: true },
			})
		).map((t) => t.tagId),
	);
	const theirs = await tx.personTag.findMany({ where: { personId: from } });
	const fresh = theirs.filter((t) => !have.has(t.tagId));
	if (fresh.length) {
		await tx.personTag.createMany({
			data: fresh.map((t) => ({ ...t, personId: to })),
		});
	}
	await tx.personTag.deleteMany({ where: { personId: from } });
	return fresh.length;
}

async function moveCustomValues(tx: Tx, from: string, to: string) {
	const have = new Set(
		(
			await tx.customFieldValue.findMany({
				where: { personId: to },
				select: { fieldId: true },
			})
		).map((v) => v.fieldId),
	);
	const theirs = await tx.customFieldValue.findMany({
		where: { personId: from },
	});
	const fresh = theirs.filter((v) => !have.has(v.fieldId));
	if (fresh.length) {
		await tx.customFieldValue.createMany({
			data: fresh.map((v) => ({ ...v, personId: to })),
		});
	}
	await tx.customFieldValue.deleteMany({ where: { personId: from } });
	return fresh.length;
}

async function moveHouseholds(tx: Tx, from: string, to: string) {
	const have = new Set(
		(
			await tx.householdMember.findMany({
				where: { personId: to },
				select: { householdId: true },
			})
		).map((h) => h.householdId),
	);
	let moved = 0;
	for (const m of await tx.householdMember.findMany({
		where: { personId: from },
	})) {
		if (have.has(m.householdId)) {
			await tx.householdMember.delete({ where: { id: m.id } });
		} else {
			await tx.householdMember.update({
				where: { id: m.id },
				data: { personId: to },
			});
			moved += 1;
		}
	}
	return moved;
}

const groupRank = (m: { status: string; role: string }) =>
	(m.status === "active" ? 2 : 0) + (m.role === "leader" ? 1 : 0);

async function moveGroups(tx: Tx, from: string, to: string) {
	const mine = new Map(
		(await tx.groupMember.findMany({ where: { personId: to } })).map((m) => [
			m.groupId,
			m,
		]),
	);
	let moved = 0;
	for (const m of await tx.groupMember.findMany({
		where: { personId: from },
	})) {
		const kept = mine.get(m.groupId);
		if (!kept) {
			await tx.groupMember.update({
				where: { id: m.id },
				data: { personId: to },
			});
			moved += 1;
			continue;
		}
		if (groupRank(m) > groupRank(kept)) {
			await tx.groupMember.update({
				where: { id: kept.id },
				data: {
					status: m.status === "active" ? "active" : kept.status,
					role: m.role === "leader" ? "leader" : kept.role,
					joinedAt: kept.joinedAt ?? m.joinedAt,
				},
			});
		}
		await tx.groupMember.delete({ where: { id: m.id } });
	}
	await moveSessionRows(tx, from, to);
	// Tags a group gave the other record now belong with the kept one.
	return moved;
}

/** Group sessions (docs/07 § 141): kept spots and past memberships. */
async function moveSessionRows(tx: Tx, from: string, to: string) {
	for (const sp of await tx.groupSessionSpot.findMany({
		where: { personId: from },
	})) {
		await tx.groupSessionSpot.upsert({
			where: {
				groupId_sessionId_personId: {
					groupId: sp.groupId,
					sessionId: sp.sessionId,
					personId: to,
				},
			},
			create: { ...sp, personId: to },
			update: {},
		});
	}
	await tx.groupSessionSpot.deleteMany({ where: { personId: from } });
	const activeGroups = new Set(
		(
			await tx.groupMember.findMany({
				where: { personId: to, status: "active" },
				select: { groupId: true },
			})
		).map((m) => m.groupId),
	);
	for (const p of await tx.groupPastMember.findMany({
		where: { personId: from },
	})) {
		const mine = await tx.groupPastMember.findUnique({
			where: { groupId_personId: { groupId: p.groupId, personId: to } },
		});
		if (!mine && !activeGroups.has(p.groupId)) {
			await tx.groupPastMember.update({
				where: { id: p.id },
				data: { personId: to },
			});
		} else {
			await tx.groupPastMember.delete({ where: { id: p.id } });
		}
	}
	await tx.groupPastMember.deleteMany({
		where: { personId: to, groupId: { in: [...activeGroups] } },
	});
}

async function moveRegistrants(tx: Tx, from: string, to: string) {
	const mine = new Map(
		(await tx.registrant.findMany({ where: { personId: to } })).map((r) => [
			r.registrationId,
			r,
		]),
	);
	let moved = 0;
	for (const r of await tx.registrant.findMany({ where: { personId: from } })) {
		const kept = mine.get(r.registrationId);
		if (kept && !(kept.status === "cancelled" && r.status !== "cancelled")) {
			await tx.registrant.delete({ where: { id: r.id } });
			continue;
		}
		if (kept) await tx.registrant.delete({ where: { id: kept.id } });
		await tx.registrant.update({ where: { id: r.id }, data: { personId: to } });
		moved += 1;
	}
	return moved;
}

async function moveByEvent(
	tx: Tx,
	model: "groupEventRsvp" | "groupEventAttendance",
	from: string,
	to: string,
) {
	// Both tables: one row per (event, person).
	const t = tx[model] as unknown as {
		findMany(a: unknown): Promise<{ id: string; eventId: string }[]>;
		delete(a: unknown): Promise<unknown>;
		update(a: unknown): Promise<unknown>;
	};
	const have = new Set(
		(
			await t.findMany({
				where: { personId: to },
				select: { id: true, eventId: true },
			})
		).map((r) => r.eventId),
	);
	let moved = 0;
	for (const r of await t.findMany({
		where: { personId: from },
		select: { id: true, eventId: true },
	})) {
		if (have.has(r.eventId)) await t.delete({ where: { id: r.id } });
		else {
			await t.update({ where: { id: r.id }, data: { personId: to } });
			moved += 1;
		}
	}
	return moved;
}

export async function _mergePeople(
	user: AppUser,
	input: unknown,
): Promise<MergeResult> {
	const parsed = mergeSchema.parse(input);
	const { keepId, otherId } = parsed;
	const choices = parsed.choices as Partial<Choices>;
	requirePermission(user, "people.merge");
	requirePermission(user, "people.read_minors");
	const [keep, other] = await Promise.all([
		db.person.findUnique({ where: { id: keepId }, select: recordSelect }),
		db.person.findUnique({ where: { id: otherId }, select: recordSelect }),
	]);
	if (!keep || keep.deletedAt) throw new NotFoundError("Person", keepId);
	if (!other || other.deletedAt) throw new NotFoundError("Person", otherId);
	if (keep.userId && other.userId) {
		throw new ConflictError(
			"Both records have their own sign-in account, so they can't be merged. Remove one account under Account settings → Users first.",
		);
	}

	return db.$transaction(async (tx) => {
		const values = mergedValues(
			keep as MergeRecord,
			other as MergeRecord,
			choices,
		);
		// Unique columns: clear them on the other record before moving them.
		await tx.person.update({
			where: { id: otherId },
			data: { userId: null, pcoId: null },
		});
		await tx.person.update({
			where: { id: keepId },
			data: {
				...(values as Prisma.PersonUncheckedUpdateInput),
				...(keep.userId ? {} : { userId: other.userId }),
				...(keep.pcoId ? {} : { pcoId: other.pcoId }),
				...(keep.householdId ? {} : { householdId: other.householdId }),
			},
		});
		const basic = await moveAll(tx, otherId, keepId);
		const moved = {
			...basic,
			households: await moveHouseholds(tx, otherId, keepId),
			tags: await moveTags(tx, otherId, keepId),
			fields: await moveCustomValues(tx, otherId, keepId),
			groups: await moveGroups(tx, otherId, keepId),
			signups: await moveRegistrants(tx, otherId, keepId),
			rsvps: await moveByEvent(tx, "groupEventRsvp", otherId, keepId),
			attendance: await moveByEvent(
				tx,
				"groupEventAttendance",
				otherId,
				keepId,
			),
		};
		await tx.personDuplicateDismissal.deleteMany({
			where: { OR: [{ personAId: otherId }, { personBId: otherId }] },
		});
		await tx.person.update({
			where: { id: otherId },
			data: { deletedAt: new Date(), mergedIntoId: keepId },
		});
		await audit(
			{
				actorUserId: user.id,
				action: "person.merged",
				entityType: "Person",
				entityId: keepId,
				metadata: {
					mergedId: otherId,
					tookFromOther: MERGE_FIELDS.filter((f) => choices[f] === "other"),
					movedAccount: !keep.userId && !!other.userId,
					droppedPcoId: keep.pcoId && other.pcoId ? other.pcoId : null,
					moved,
				},
			},
			tx,
		);
		return { moved };
	});
}

/** "These two aren't the same person": stop suggesting the pair. */
export async function _dismissDuplicate(
	user: AppUser,
	input: unknown,
): Promise<void> {
	const { aId: a, bId: b } = dismissSchema.parse(input);
	requirePermission(user, "people.merge");
	const [personAId, personBId] = a < b ? [a, b] : [b, a];
	const found = await db.person.count({
		where: { id: { in: [personAId, personBId] }, deletedAt: null },
	});
	if (found !== 2) throw new NotFoundError("Person", `${a}|${b}`);
	await db.personDuplicateDismissal.upsert({
		where: { personAId_personBId: { personAId, personBId } },
		create: { personAId, personBId, dismissedByUserId: user.id },
		update: {},
	});
}
