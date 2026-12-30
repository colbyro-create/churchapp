// Teams, rosters and blockouts (docs/07 § 47).
//
// Permissions (docs/04):
//   • teams + positions (add, rename, archive) → team.manage
//   • roster (who can serve a position)         → serviceplan.assign
//   • blockouts                                → blockout.edit (own; admin + staff anyone)
// Schedulers never see or add children unless they have people.read_minors.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import {
	ConflictError,
	NotFoundError,
	ValidationError,
} from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { formatInCampusTz } from "@/lib/date/campus-tz";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { churchTodayKey } from "@/modules/groups/queries";
import {
	_assignPerson,
	_respondToAssignment,
	_unassignPerson,
} from "@/modules/service-planning/assignments/actions";
import { openCount } from "@/modules/service-planning/plan-rules";
import { slugify } from "@/modules/sharing/ics";
import { candidateFacts, replacementChoices, teamMode } from "./coverage";
import { checkPicks } from "./fill";
import { fillFactsFor } from "./matrix";
import {
	claimedLater,
	declineAlertLater,
	declineSnapshot,
	scheduledLater,
} from "./notify";
import { addToRoster } from "./roster-add";
import { blockoutProblem, claimAllowed, shortName } from "./rules";
import {
	addBlockoutDaysSchema,
	addBlockoutSchema,
	addPositionSchema,
	claimSpotSchema,
	createTeamSchema,
	editsPlansSchema,
	fillSchema,
	frequencySchema,
	removeBlockoutSchema,
	renamePositionSchema,
	renameTeamSchema,
	replacementSchema,
	setActiveSchema,
	teamSettingsSchema,
	volunteerSchema,
} from "./schema";
import { requirePositionAccess, requireTeamAccess } from "./team-access";

const dayDate = (key: string) => new Date(`${key}T00:00:00Z`);

async function uniqueSlug(
	base: string,
	taken: (slug: string) => Promise<boolean>,
): Promise<string> {
	const root = slugify(base) || "team";
	if (!(await taken(root))) return root;
	for (let i = 2; i < 50; i++) {
		if (!(await taken(`${root}-${i}`))) return `${root}-${i}`;
	}
	return `${root}-${Date.now().toString(36)}`;
}

/** A person the scheduler is allowed to see (children only with read_minors). */
async function visiblePerson(user: AppUser, personId: string) {
	const p = await db.person.findFirst({
		where: { id: personId, deletedAt: null },
		select: { id: true, birthdate: true },
	});
	if (
		!p ||
		(isProtectedMinor(p.birthdate, new Date()) &&
			!can(user, "people.read_minors"))
	) {
		throw new NotFoundError("Person", personId);
	}
	return p;
}

// ─── Teams ─────────────────────────────────────────────────────────────────

export async function _createTeam(user: AppUser, input: unknown) {
	requirePermission(user, "team.manage");
	const { name } = createTeamSchema.parse(input);
	const slug = await uniqueSlug(name, async (s) =>
		Boolean(await db.ministry.findUnique({ where: { slug: s } })),
	);
	return db.ministry.create({
		data: { name, slug },
		select: { id: true },
	});
}

export async function _renameTeam(user: AppUser, input: unknown) {
	requirePermission(user, "team.manage");
	const { id, name } = renameTeamSchema.parse(input);
	const r = await db.ministry.updateMany({ where: { id }, data: { name } });
	if (r.count === 0) throw new NotFoundError("Team", id);
	return { id };
}

export async function _setTeamActive(user: AppUser, input: unknown) {
	requirePermission(user, "team.manage");
	const { id, active } = setActiveSchema.parse(input);
	const r = await db.ministry.updateMany({
		where: { id },
		data: { isActive: active },
	});
	if (r.count === 0) throw new NotFoundError("Team", id);
	await audit({
		actorUserId: user.id,
		action: active ? "team.restored" : "team.archived",
		entityType: "Ministry",
		entityId: id,
	});
	return { id };
}

export async function _saveTeamSettings(user: AppUser, input: unknown) {
	const { id, declineMode, signupsOn, acceptsRequests, showInApp } =
		teamSettingsSchema.parse(input);
	await requireTeamAccess(user, "team.manage", id);
	const r = await db.ministry.updateMany({
		where: { id },
		data: {
			declineMode,
			signupsOn,
			...(acceptsRequests === undefined ? {} : { acceptsRequests }),
			...(showInApp === undefined ? {} : { showInApp }),
		},
	});
	if (r.count === 0) throw new NotFoundError("Team", id);
	await audit({
		actorUserId: user.id,
		action: "team.settings_changed",
		entityType: "Ministry",
		entityId: id,
		metadata: { declineMode, signupsOn, acceptsRequests, showInApp },
	});
	return { id };
}

/** Staff only: let this team's leaders edit the order of service (§ 95). */
export async function _setTeamEditsPlans(user: AppUser, input: unknown) {
	requirePermission(user, "team.manage");
	const { id, on } = editsPlansSchema.parse(input);
	const r = await db.ministry.updateMany({
		where: { id },
		data: { editsPlans: on },
	});
	if (r.count === 0) throw new NotFoundError("Team", id);
	await audit({
		actorUserId: user.id,
		action: "team.settings_changed",
		entityType: "Ministry",
		entityId: id,
		metadata: { editsPlans: on },
	});
	return { id };
}

// ─── Positions ─────────────────────────────────────────────────────────────

export async function _addPosition(user: AppUser, input: unknown) {
	const { teamId, name } = addPositionSchema.parse(input);
	await requireTeamAccess(user, "team.manage", teamId);
	const team = await db.ministry.findFirst({
		where: { id: teamId, isActive: true },
		select: { id: true, slug: true },
	});
	if (!team) throw new NotFoundError("Team", teamId);
	const clash = await db.teamPosition.findFirst({
		where: {
			defaultMinistryId: teamId,
			isActive: true,
			name: { equals: name, mode: "insensitive" },
		},
		select: { id: true },
	});
	if (clash) {
		throw new ValidationError("This team already has that position.", [
			{ path: ["name"], message: "This team already has that position." },
		]);
	}
	const slug = await uniqueSlug(`${team.slug} ${name}`, async (s) =>
		Boolean(await db.teamPosition.findUnique({ where: { slug: s } })),
	);
	return db.teamPosition.create({
		data: { name, slug, defaultMinistryId: teamId },
		select: { id: true },
	});
}

export async function _renamePosition(user: AppUser, input: unknown) {
	const { id, name } = renamePositionSchema.parse(input);
	await requirePositionAccess(user, "team.manage", id);
	const r = await db.teamPosition.updateMany({ where: { id }, data: { name } });
	if (r.count === 0) throw new NotFoundError("Position", id);
	return { id };
}

export async function _setPositionActive(user: AppUser, input: unknown) {
	const { id, active } = setActiveSchema.parse(input);
	await requirePositionAccess(user, "team.manage", id);
	const r = await db.teamPosition.updateMany({
		where: { id },
		data: { isActive: active },
	});
	if (r.count === 0) throw new NotFoundError("Position", id);
	await audit({
		actorUserId: user.id,
		action: active ? "team.position_restored" : "team.position_archived",
		entityType: "TeamPosition",
		entityId: id,
	});
	return { id };
}

// ─── Roster ────────────────────────────────────────────────────────────────

export async function _addVolunteer(user: AppUser, input: unknown) {
	const { positionId, personId } = volunteerSchema.parse(input);
	await requirePositionAccess(user, "serviceplan.assign", positionId);
	const position = await db.teamPosition.findFirst({
		where: { id: positionId, isActive: true },
		select: { id: true },
	});
	if (!position) throw new NotFoundError("Position", positionId);
	await visiblePerson(user, personId);
	await addToRoster(positionId, personId);
	return { positionId, personId };
}

export async function _removeVolunteer(user: AppUser, input: unknown) {
	const { positionId, personId } = volunteerSchema.parse(input);
	await requirePositionAccess(user, "serviceplan.assign", positionId);
	await visiblePerson(user, personId);
	await db.positionVolunteer.deleteMany({
		where: { teamPositionId: positionId, personId },
	});
	return { positionId, personId };
}

/** How often someone wants to serve (docs/07 § 60). Schedulers set it here;
 * volunteers set their own in the members app. */
export async function _setServingFrequency(user: AppUser, input: unknown) {
	const v = frequencySchema.parse(input);
	if (!can(user, "serviceplan.assign")) {
		// Team leaders: only people on a team they lead (docs/07 § 95).
		const onTeam = await db.positionVolunteer.findFirst({
			where: {
				personId: v.personId,
				teamPosition: { defaultMinistryId: { in: user.ledTeamIds ?? [] } },
			},
			select: { teamPosition: { select: { defaultMinistryId: true } } },
		});
		await requireTeamAccess(
			user,
			"serviceplan.assign",
			onTeam?.teamPosition.defaultMinistryId,
		);
	}
	await visiblePerson(user, v.personId);
	await db.servingPreference.upsert({
		where: { personId: v.personId },
		update: { maxPerMonth: v.maxPerMonth },
		create: { personId: v.personId, maxPerMonth: v.maxPerMonth },
	});
	return { personId: v.personId, maxPerMonth: v.maxPerMonth };
}

// ─── Fill open spots (docs/07 § 60) ────────────────────────────────────────

/**
 * Schedules the picks the leader kept from the "Fill open spots" preview.
 * Every pick is checked again (still open, on the roster, an adult, not
 * blocked out, free that day, under their monthly limit); the rest are
 * skipped. Each person gets the usual "you're scheduled" email + push.
 */
export async function _fillOpenSpots(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.assign");
	const v = fillSchema.parse(input);
	const planIds = [...new Set(v.planIds)].sort();
	const picks = v.picks.filter((p) => planIds.includes(p.planId));
	const ids = await db.$transaction(
		async (tx) => {
			await tx.$queryRaw`SELECT id FROM service_plans WHERE id = ANY(${planIds}) ORDER BY id FOR UPDATE`;
			const ok = checkPicks(await fillFactsFor(planIds), picks);
			// Teams that start spots as Confirmed (docs/07 § 63).
			const confirmed = new Set(
				(
					await tx.teamPosition.findMany({
						where: {
							id: { in: [...new Set(ok.map((p) => p.positionId))] },
							defaultMinistry: { autoConfirm: true },
						},
						select: { id: true },
					})
				).map((p) => p.id),
			);
			const out: string[] = [];
			for (const p of ok) {
				const row = await tx.servicePlanAssignment.create({
					data: {
						planId: p.planId,
						teamPositionId: p.positionId,
						personId: p.personId,
						status: confirmed.has(p.positionId) ? "confirmed" : "unconfirmed",
					},
					select: { id: true },
				});
				out.push(row.id);
				await audit(
					{
						actorUserId: user.id,
						action: "serviceplan.assignment_created",
						entityType: "ServicePlanAssignment",
						entityId: row.id,
						metadata: {
							planId: p.planId,
							teamPositionId: p.positionId,
							personId: p.personId,
							via: "fill",
						},
					},
					tx,
				);
			}
			return out;
		},
		{ timeout: 30000 },
	);
	// Nothing is sent yet: schedulers send with the mail button (§ 146).
	return { created: ids.length, skipped: picks.length - ids.length };
}

// ─── Blockouts ─────────────────────────────────────────────────────────────

export async function _addBlockout(user: AppUser, input: unknown) {
	const parsed = addBlockoutSchema.parse(input);
	const personId = parsed.personId ?? user.personId;
	if (!personId) {
		throw new ValidationError(
			"Your account isn't linked to a church record yet.",
		);
	}
	requirePermission(user, "blockout.edit", { personId });
	if (personId !== user.personId) await visiblePerson(user, personId);
	const problem = blockoutProblem(parsed, await churchTodayKey());
	if (problem) {
		throw new ValidationError(problem, [
			{ path: ["endsOn"], message: problem },
		]);
	}
	return db.blockout.create({
		data: {
			personId,
			startsOn: dayDate(parsed.startsOn),
			endsOn: dayDate(parsed.endsOn),
			note: parsed.note,
		},
		select: { id: true },
	});
}

export async function _removeBlockout(user: AppUser, input: unknown) {
	const { id } = removeBlockoutSchema.parse(input);
	const b = await db.blockout.findUnique({
		where: { id },
		select: { id: true, personId: true },
	});
	if (!b) throw new NotFoundError("Blockout", id);
	requirePermission(user, "blockout.edit", { personId: b.personId });
	await db.blockout.delete({ where: { id } });
	return { id };
}

// ─── Covering a spot (docs/07 § 48) ────────────────────────────────────────

/**
 * "I can't make it" on a replacement team: hand the spot to a teammate who
 * is free (they're asked to accept), or decline without picking anyone.
 */
export async function _declineWithReplacement(user: AppUser, input: unknown) {
	const { assignmentId, replacementPersonId } = replacementSchema.parse(input);
	const a = await db.servicePlanAssignment.findUnique({
		where: { id: assignmentId },
		select: { id: true, personId: true, status: true },
	});
	if (!a) throw new NotFoundError("ServicePlanAssignment", assignmentId);
	requirePermission(user, "assignment.respond", { personId: a.personId });
	if (!replacementPersonId) {
		await _respondToAssignment(user, { assignmentId, response: "declined" });
		return { replaced: false };
	}
	if (a.status === "declined") {
		throw new ValidationError("You've already said you can't make it.");
	}
	const options = await replacementChoices(assignmentId, a.personId);
	const pick = options?.choices.find((c) => c.personId === replacementPersonId);
	if (!options || options.mode !== "replacement" || !pick) {
		throw new ValidationError("That person can't cover this spot.", [
			{ path: ["replacementPersonId"], message: "Pick someone from the list." },
		]);
	}
	const snap = await declineSnapshot(assignmentId);
	const moved = await db.servicePlanAssignment.updateMany({
		where: { id: a.id, personId: a.personId, status: { not: "declined" } },
		data: {
			personId: replacementPersonId,
			status: "unconfirmed",
			respondedAt: null,
			notes: null,
			reminderSentAt: null,
		},
	});
	if (moved.count === 0) throw new ConflictError("This spot just changed.");
	await audit({
		actorUserId: user.id,
		action: "serviceplan.assignment_replacement_chosen",
		entityType: "ServicePlanAssignment",
		entityId: a.id,
		metadata: { from: a.personId, to: replacementPersonId },
	});
	scheduledLater(a.id);
	if (snap)
		declineAlertLater(snap, { kind: "replacement", coverName: pick.name });
	return { replaced: true };
}

/**
 * Take an open spot yourself: you're on that position's roster, the team
 * allows it (sign-up sheets, or "open to the team" after a decline), and
 * you're free that day. The first person to tap gets it.
 */
export async function _claimOpenSpot(user: AppUser, input: unknown) {
	requirePermission(user, "assignment.claim");
	const { planId, positionId } = claimSpotSchema.parse(input);
	const personId = user.personId;
	if (!personId) throw new ValidationError("Your account isn't linked yet.");
	const now = new Date();
	const [plan, position, me, onRoster] = await Promise.all([
		db.servicePlan.findFirst({
			where: {
				id: planId,
				deletedAt: null,
				event: { deletedAt: null, startsAt: { gte: now } },
			},
			select: {
				id: true,
				title: true,
				event: {
					select: { startsAt: true, campus: { select: { timezone: true } } },
				},
			},
		}),
		db.teamPosition.findFirst({
			where: { id: positionId, isActive: true },
			select: {
				name: true,
				defaultMinistryId: true,
				defaultMinistry: {
					select: { declineMode: true, signupsOn: true, isActive: true },
				},
			},
		}),
		db.person.findFirst({
			where: { id: personId, deletedAt: null },
			select: {
				id: true,
				firstName: true,
				nickname: true,
				lastName: true,
				birthdate: true,
			},
		}),
		db.positionVolunteer.findUnique({
			where: {
				teamPositionId_personId: { teamPositionId: positionId, personId },
			},
			select: { id: true },
		}),
	]);
	if (!plan || !position || !me) throw new NotFoundError("Spot", positionId);
	const team = position.defaultMinistry;
	if (!onRoster || !team?.isActive || isProtectedMinor(me.birthdate, now)) {
		throw new ValidationError("This spot isn't open to you.");
	}
	const [facts] = await candidateFacts(
		{
			planId,
			startsAt: plan.event.startsAt,
			timezone: plan.event.campus.timezone,
		},
		[me],
		positionId,
		now,
	);
	if (facts?.blockedOut)
		throw new ValidationError("You're blocked out that day.");
	if (facts?.servingThatDay) {
		throw new ValidationError("You're already serving that day.");
	}
	const data = {
		status: "confirmed" as const,
		respondedAt: now,
		notes: null,
		reminderSentAt: null,
		// They took it themselves: nothing to send (docs/07 § 146).
		notifiedAt: now,
	};
	// Lock the plan so two people can't both take the last spot.
	const id = await db.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM service_plans WHERE id = ${planId} FOR UPDATE`;
		const [rows, need] = await Promise.all([
			tx.servicePlanAssignment.findMany({
				where: { planId, teamPositionId: positionId },
				select: { id: true, personId: true, status: true },
			}),
			tx.servicePlanNeed.findUnique({
				where: {
					planId_teamPositionId: { planId, teamPositionId: positionId },
				},
				select: { needed: true },
			}),
		]);
		const mine = rows.find((r) => r.personId === personId);
		if (mine && mine.status !== "declined") {
			throw new ValidationError("You're already serving in this spot.");
		}
		const open = openCount(
			need?.needed ?? 1,
			rows.map((r) => r.status),
		);
		const allowed = claimAllowed({
			signupsOn: team.signupsOn,
			declineMode: teamMode(position),
			open,
			anyDeclined: rows.some((r) => r.status === "declined"),
		});
		if (!allowed) {
			if (open === 0) throw new ConflictError("Someone just took this spot.");
			throw new ValidationError("This spot isn't open to you.");
		}
		if (mine) {
			await tx.servicePlanAssignment.update({ where: { id: mine.id }, data });
			return mine.id;
		}
		return (
			await tx.servicePlanAssignment.create({
				data: { ...data, planId, teamPositionId: positionId, personId },
				select: { id: true },
			})
		).id;
	});
	await audit({
		actorUserId: user.id,
		action: "serviceplan.assignment_claimed",
		entityType: "ServicePlanAssignment",
		entityId: id,
		metadata: { planId, teamPositionId: positionId, personId },
	});
	claimedLater({
		teamId: position.defaultMinistryId,
		personId,
		personName: shortName(me.firstName, me.nickname, me.lastName),
		planId,
		planTitle: plan.title,
		positionName: position.name,
		when: formatInCampusTz(
			plan.event.startsAt,
			plan.event.campus.timezone,
			"long",
		),
	});
	return { id };
}

// ─── Form actions ──────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

/** Send people back to a page in this app only. */
function back(formData: FormData, fallback: string): string {
	const b = str(formData, "back");
	return /^\/(my\/serving|services)(\/[\w-]+)*(\?[\w=&-]*)?$/.test(b)
		? b
		: fallback;
}

/** On a friendly error, go back with ?msg=… instead of crashing. */
async function run(
	formData: FormData,
	fallback: string,
	fn: (user: AppUser) => Promise<unknown>,
): Promise<never> {
	const user = await getCurrentUser();
	const to = back(formData, fallback);
	let msg: string | null = null;
	try {
		await fn(user);
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/services", "layout");
	revalidatePath("/my/serving", "layout");
	redirect(
		msg
			? `${to}${to.includes("?") ? "&" : "?"}msg=${encodeURIComponent(msg)}`
			: to,
	);
}

export async function createTeamFormAction(formData: FormData) {
	const user = await getCurrentUser();
	let id: string | null = null;
	let msg: string | null = null;
	try {
		id = (await _createTeam(user, { name: str(formData, "name") })).id;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/services", "layout");
	redirect(
		id
			? `/services/teams/${id}`
			: `/services/teams?msg=${encodeURIComponent(msg ?? "")}`,
	);
}

export async function renameTeamFormAction(formData: FormData) {
	const id = str(formData, "id");
	return run(formData, `/services/teams/${id}`, (u) =>
		_renameTeam(u, { id, name: str(formData, "name") }),
	);
}

export async function setTeamActiveFormAction(formData: FormData) {
	return run(formData, "/services/teams", (u) =>
		_setTeamActive(u, {
			id: str(formData, "id"),
			active: str(formData, "active") === "1",
		}),
	);
}

export async function addPositionFormAction(formData: FormData) {
	const teamId = str(formData, "teamId");
	const user = await getCurrentUser();
	let id: string | null = null;
	let msg: string | null = null;
	try {
		id = (await _addPosition(user, { teamId, name: str(formData, "name") })).id;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/services", "layout");
	revalidatePath("/my/serving", "layout");
	// Open the new position so people can be added straight away.
	if (id) redirect(`/services/teams/${teamId}?view=${id}`);
	const to = back(formData, `/services/teams/${teamId}`);
	redirect(
		`${to}${to.includes("?") ? "&" : "?"}msg=${encodeURIComponent(msg ?? "")}`,
	);
}

export async function renamePositionFormAction(formData: FormData) {
	return run(formData, "/services/teams", (u) =>
		_renamePosition(u, {
			id: str(formData, "id"),
			name: str(formData, "name"),
		}),
	);
}

export async function setPositionActiveFormAction(formData: FormData) {
	return run(formData, "/services/teams", (u) =>
		_setPositionActive(u, {
			id: str(formData, "id"),
			active: str(formData, "active") === "1",
		}),
	);
}

export async function addVolunteerFormAction(formData: FormData) {
	return run(formData, "/services/teams", (u) =>
		_addVolunteer(u, {
			positionId: str(formData, "positionId"),
			personId: str(formData, "personId"),
		}),
	);
}

export async function setServingFrequencyFormAction(formData: FormData) {
	const raw = str(formData, "maxPerMonth");
	return run(formData, "/services/teams", (u) =>
		_setServingFrequency(u, {
			personId: str(formData, "personId"),
			maxPerMonth: raw ? Number(raw) : null,
		}),
	);
}

/** Schedule someone from a matrix box, then come back to the matrix. */
export async function matrixAssignFormAction(formData: FormData) {
	return run(formData, "/services/schedule", (u) =>
		_assignPerson(u, {
			planId: str(formData, "planId"),
			teamPositionId: str(formData, "positionId"),
			personId: str(formData, "personId"),
		}),
	);
}

/** Take someone off from a matrix box. */
export async function matrixUnassignFormAction(formData: FormData) {
	return run(formData, "/services/schedule", (u) =>
		_unassignPerson(u, { id: str(formData, "id") }),
	);
}

export async function fillOpenSpotsFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const to = back(formData, "/services/schedule");
	const picks = formData
		.getAll("pick")
		.filter((x): x is string => typeof x === "string")
		.map((x) => {
			const [planId = "", positionId = "", personId = ""] = x.split(":");
			return { planId, positionId, personId };
		});
	const planIds = formData
		.getAll("plan")
		.filter((x): x is string => typeof x === "string");
	let msg: string;
	let key = "msg";
	try {
		const r = await _fillOpenSpots(user, { planIds, picks });
		if (r.created > 0) key = "done";
		msg =
			r.created === 0
				? "Nobody was scheduled — those spots changed. Try again."
				: `Scheduled ${r.created} ${r.created === 1 ? "person" : "people"}.${r.skipped ? ` ${r.skipped} skipped because things changed.` : ""}`;
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/services", "layout");
	revalidatePath("/my/serving", "layout");
	redirect(
		`${to}${to.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`,
	);
}

export async function removeVolunteerFormAction(formData: FormData) {
	return run(formData, "/services/teams", (u) =>
		_removeVolunteer(u, {
			positionId: str(formData, "positionId"),
			personId: str(formData, "personId"),
		}),
	);
}

export async function addBlockoutFormAction(formData: FormData) {
	return run(formData, "/my/serving/blockouts", (u) =>
		_addBlockout(u, {
			startsOn: str(formData, "startsOn"),
			endsOn: str(formData, "endsOn") || str(formData, "startsOn"),
			note: str(formData, "note"),
		}),
	);
}

/** Tap the Sundays you can't serve (docs/07 § 150): one blockout per day. */
export async function _addBlockoutDays(user: AppUser, input: unknown) {
	const v = addBlockoutDaysSchema.parse(input);
	const days = [...new Set(v.days)].sort();
	const mine = user.personId
		? await db.blockout.findMany({
				where: { personId: user.personId },
				select: { startsOn: true, endsOn: true },
			})
		: [];
	let added = 0;
	for (const day of days) {
		const d = dayDate(day);
		if (mine.some((b) => b.startsOn <= d && d <= b.endsOn)) continue;
		await _addBlockout(user, {
			startsOn: day,
			endsOn: day,
			note: v.note ?? undefined,
		});
		added += 1;
	}
	return { added };
}

export async function addBlockoutDaysFormAction(formData: FormData) {
	const days = formData
		.getAll("day")
		.filter((x): x is string => typeof x === "string");
	return run(formData, "/my/serving/blockouts", (u) =>
		_addBlockoutDays(u, { days, note: str(formData, "note") }),
	);
}

export async function removeBlockoutFormAction(formData: FormData) {
	return run(formData, "/my/serving/blockouts", (u) =>
		_removeBlockout(u, { id: str(formData, "id") }),
	);
}

export async function saveTeamSettingsFormAction(formData: FormData) {
	const id = str(formData, "id");
	return run(formData, `/services/teams/${id}`, (u) =>
		_saveTeamSettings(u, {
			id,
			declineMode: str(formData, "declineMode"),
			signupsOn: formData.get("signupsOn") === "on",
			acceptsRequests: formData.has("acceptsRequestsShown")
				? formData.get("acceptsRequests") === "on"
				: undefined,
			showInApp: formData.has("acceptsRequestsShown")
				? formData.get("showInApp") === "public"
				: undefined,
		}),
	);
}

export async function setTeamEditsPlansFormAction(formData: FormData) {
	const id = str(formData, "id");
	return run(formData, `/services/teams/${id}?tab=settings`, (u) =>
		_setTeamEditsPlans(u, { id, on: formData.get("on") === "on" }),
	);
}

export async function declineWithReplacementFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const assignmentId = str(formData, "assignmentId");
	let msg: string | null = null;
	try {
		await _declineWithReplacement(user, {
			assignmentId,
			replacementPersonId: str(formData, "replacementPersonId") || undefined,
		});
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/my", "layout");
	revalidatePath("/services", "layout");
	// Done: the spot isn't theirs anymore, so go back to Serving.
	redirect(
		msg
			? `/my/serving/${encodeURIComponent(assignmentId)}/decline?msg=${encodeURIComponent(msg)}`
			: "/my/serving",
	);
}

export async function claimOpenSpotFormAction(formData: FormData) {
	return run(formData, "/my/serving", (u) =>
		_claimOpenSpot(u, {
			planId: str(formData, "planId"),
			positionId: str(formData, "positionId"),
		}),
	);
}
