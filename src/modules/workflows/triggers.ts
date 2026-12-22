// Workflow automations (docs/07 § 124): "start this workflow when …".
// Hooks call `fireLater(event)` after their change is saved; the work runs
// after the response so sign-ups and check-ins never wait on it.

import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { later } from "@/modules/groups/automations";
import { addCard, applyEffects, type Effects } from "./engine";
import {
	describeTrigger,
	familyContact,
	type TriggerEvent,
	triggerMatches,
} from "./trigger-rules";

/** Run the matching automations once the response has gone. */
export function fireLater(event: TriggerEvent): void {
	if ("personIds" in event && event.personIds.length === 0) return;
	if (event.kind === "first_checkin" && event.childIds.length === 0) return;
	later(() => fireTriggers(event));
}

/** Who this moment is about (first check-in → one grown-up per family). */
async function peopleFor(event: TriggerEvent, now: Date): Promise<string[]> {
	if (event.kind !== "first_checkin") {
		// Re-check the change really saved (a rolled-back save fires nothing).
		const saved: Prisma.PersonWhereInput =
			event.kind === "tag_added"
				? { tags: { some: { tagId: event.tagId } } }
				: event.kind === "group_joined"
					? {
							groupMemberships: {
								some: { groupId: event.groupId, status: "active" },
							},
						}
					: event.kind === "team_joined"
						? {
								servePositions: {
									some: {
										teamPosition: { defaultMinistryId: event.ministryId },
									},
								},
							}
						: {};
		const rows = await db.person.findMany({
			where: {
				id: { in: [...new Set(event.personIds)] },
				deletedAt: null,
				...saved,
			},
			select: { id: true },
		});
		return rows.map((r) => r.id);
	}
	// Only a child's very first confirmed check-in counts.
	const counts = await db.checkin.groupBy({
		by: ["personId"],
		where: { personId: { in: event.childIds }, pending: false },
		_count: { _all: true },
	});
	const firstTimers = counts.filter((c) => c._count._all === 1);
	if (firstTimers.length === 0) return [];
	const household = await db.household.findFirst({
		where: { id: event.householdId, deletedAt: null },
		select: {
			primaryPersonId: true,
			memberships: {
				where: { person: { deletedAt: null } },
				select: {
					personId: true,
					role: true,
					person: { select: { birthdate: true } },
				},
			},
		},
	});
	if (!household) return [];
	const contact = familyContact(
		household.memberships.map((m) => ({
			personId: m.personId,
			role: m.role,
			isMinor: isProtectedMinor(m.person.birthdate, now),
		})),
		household.primaryPersonId,
	);
	return contact ? [contact] : [];
}

/**
 * Add the people this moment is about to every workflow whose automation
 * matches. Someone is only ever added once by an automation: if they've
 * been on that workflow before (finished or removed), they're left alone.
 * Returns how many cards were made.
 */
export async function fireTriggers(
	event: TriggerEvent,
	now = new Date(),
): Promise<number> {
	const triggers = await db.workflowTrigger.findMany({
		where: { kind: event.kind, workflow: { deletedAt: null } },
		select: {
			id: true,
			workflowId: true,
			kind: true,
			tagId: true,
			groupId: true,
			ministryId: true,
			tag: { select: { name: true } },
			group: { select: { name: true } },
			ministry: { select: { name: true } },
		},
		orderBy: { createdAt: "asc" },
	});
	const matching = triggers.filter((t) => triggerMatches(t, event));
	if (matching.length === 0) return 0;
	const people = await peopleFor(event, now);
	if (people.length === 0) return 0;

	let made = 0;
	const effects: Effects[] = [];
	const done = new Set<string>(); // workflow|person — two automations, one card
	for (const t of matching) {
		const before = await db.workflowCard.findMany({
			where: { workflowId: t.workflowId, personId: { in: people } },
			select: { personId: true },
		});
		const had = new Set(before.map((c) => c.personId));
		const note = `Automation: ${describeTrigger(t, {
			tag: t.tag?.name,
			group: t.group?.name,
			team: t.ministry?.name,
		})}`;
		for (const personId of people) {
			const key = `${t.workflowId}|${personId}`;
			if (had.has(personId) || done.has(key)) continue;
			done.add(key);
			try {
				const r = await addCard({
					workflowId: t.workflowId,
					personId,
					byUserId: null,
					sourceTriggerId: t.id,
					note,
					now,
				});
				if (r.created) made++;
				if (r.effects) effects.push(r.effects);
			} catch (err) {
				// A workflow with no steps, or one deleted meanwhile: skip it.
				console.error("[workflows] automation skipped", err);
			}
		}
	}
	applyEffects(effects);
	return made;
}
