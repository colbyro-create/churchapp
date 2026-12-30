// Serve team leaders and options (docs/07 § 63).
//
// Permissions:
//   • _addTeamLeader, _removeTeamLeader → team.manage
//   • _saveTeamOptions → team.manage, or a leader of that team (§ 95)
//   • _leadAssign, _leadUnassign → team.lead (a leader of that team, or
//     anyone with Services edit). Team leaders schedule only people on that
//     position's roster, adults only — children are never shown to them.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { assignSpot } from "@/modules/service-planning/assignments/core";
import { addToRoster } from "./roster-add";
import { requireTeamAccess } from "./team-access";

const id = z.string().min(1);

const leaderSchema = z.object({ teamId: id, personId: id });
const teamOptionsSchema = z.object({
	id,
	autoConfirm: z.boolean(),
	replyTo: z.enum(["schedulers", "leaders"]),
	notifyOnAccept: z.boolean(),
	gapAlertDays: z.number().int().min(1).max(14).nullable(),
	viewerAccess: z.enum(["full_plan", "team_only"]),
});
const leadAssignSchema = z.object({
	planId: id,
	teamPositionId: id,
	personId: id,
});
const leadUnassignSchema = z.object({ id });
const leadRosterSchema = z.object({ positionId: id, personId: id });

// ─── Leaders + options (team.manage) ───────────────────────────────────────

export async function _addTeamLeader(user: AppUser, input: unknown) {
	requirePermission(user, "team.manage");
	const v = leaderSchema.parse(input);
	const [team, person] = await Promise.all([
		db.ministry.findUnique({ where: { id: v.teamId }, select: { id: true } }),
		db.person.findFirst({
			where: { id: v.personId, deletedAt: null },
			select: { id: true, birthdate: true },
		}),
	]);
	if (!team) throw new NotFoundError("Ministry", v.teamId);
	if (!person) throw new NotFoundError("Person", v.personId);
	if (isProtectedMinor(person.birthdate, new Date())) {
		throw new ValidationError("Team leaders must be adults.");
	}
	await db.teamLeader.upsert({
		where: {
			ministryId_personId: { ministryId: v.teamId, personId: v.personId },
		},
		update: {},
		create: { ministryId: v.teamId, personId: v.personId },
	});
	await audit({
		actorUserId: user.id,
		action: "team.leader_added",
		entityType: "Ministry",
		entityId: v.teamId,
		metadata: { personId: v.personId },
	});
	return v;
}

export async function _removeTeamLeader(user: AppUser, input: unknown) {
	requirePermission(user, "team.manage");
	const v = leaderSchema.parse(input);
	const gone = await db.teamLeader.deleteMany({
		where: { ministryId: v.teamId, personId: v.personId },
	});
	if (gone.count) {
		await audit({
			actorUserId: user.id,
			action: "team.leader_removed",
			entityType: "Ministry",
			entityId: v.teamId,
			metadata: { personId: v.personId },
		});
	}
	return v;
}

export async function _saveTeamOptions(user: AppUser, input: unknown) {
	const { id: teamId, ...data } = teamOptionsSchema.parse(input);
	await requireTeamAccess(user, "team.manage", teamId);
	const found = await db.ministry.findUnique({
		where: { id: teamId },
		select: { id: true },
	});
	if (!found) throw new NotFoundError("Ministry", teamId);
	await db.ministry.update({ where: { id: teamId }, data });
	return { id: teamId };
}

// ─── Team leaders schedule their team (team.lead) ──────────────────────────

/** The position's team and its leaders, for the team.lead check. */
async function positionTeam(positionId: string) {
	const position = await db.teamPosition.findFirst({
		where: { id: positionId, isActive: true },
		select: {
			id: true,
			defaultMinistry: {
				select: {
					id: true,
					isActive: true,
					leaders: { select: { personId: true } },
				},
			},
		},
	});
	const team = position?.defaultMinistry;
	if (!position || !team?.isActive) {
		throw new NotFoundError("TeamPosition", positionId);
	}
	return { position, team };
}

export async function _leadAssign(
	user: AppUser,
	input: unknown,
	/** Members app: send now. Leader app matrix: wait for the mail button. */
	opts: { sendNow: boolean } = { sendNow: true },
) {
	const v = leadAssignSchema.parse(input);
	const { team } = await positionTeam(v.teamPositionId);
	requirePermission(user, "team.lead", {
		leaderPersonIds: team.leaders.map((l) => l.personId),
	});
	const [plan, onRoster] = await Promise.all([
		db.servicePlan.findFirst({
			where: {
				id: v.planId,
				deletedAt: null,
				event: { deletedAt: null, startsAt: { gte: new Date() } },
			},
			select: { id: true },
		}),
		db.positionVolunteer.findFirst({
			where: {
				teamPositionId: v.teamPositionId,
				personId: v.personId,
				person: { deletedAt: null },
			},
			select: { person: { select: { birthdate: true } } },
		}),
	]);
	if (!plan) throw new NotFoundError("ServicePlan", v.planId);
	// Only people on that position's roster, and only adults.
	if (!onRoster || isProtectedMinor(onRoster.person.birthdate, new Date())) {
		throw new ValidationError("Pick someone on this position's roster.");
	}
	return assignSpot(user.id, v, false, opts);
}

export async function _leadUnassign(user: AppUser, input: unknown) {
	const v = leadUnassignSchema.parse(input);
	const row = await db.servicePlanAssignment.findUnique({
		where: { id: v.id },
		select: {
			id: true,
			planId: true,
			personId: true,
			teamPositionId: true,
			person: { select: { birthdate: true } },
		},
	});
	if (!row) throw new NotFoundError("ServicePlanAssignment", v.id);
	const { team } = await positionTeam(row.teamPositionId);
	requirePermission(user, "team.lead", {
		leaderPersonIds: team.leaders.map((l) => l.personId),
	});
	// Children's spots are changed by staff only.
	if (isProtectedMinor(row.person.birthdate, new Date())) {
		throw new ValidationError("Ask a staff member to change this spot.");
	}
	await db.servicePlanAssignment.delete({ where: { id: row.id } });
	await audit({
		actorUserId: user.id,
		action: "serviceplan.assignment_deleted",
		entityType: "ServicePlanAssignment",
		entityId: row.id,
		metadata: {
			planId: row.planId,
			teamPositionId: row.teamPositionId,
			personId: row.personId,
			via: "team_leader",
		},
	});
	return { id: row.id };
}

// ─── Team leaders manage their roster (docs/07 § 88) ───────────────────────

async function leadPosition(user: AppUser, positionId: string) {
	const { team } = await positionTeam(positionId);
	requirePermission(user, "team.lead", {
		leaderPersonIds: team.leaders.map((l) => l.personId),
	});
	return team;
}

/** Add an adult to a position on a team you lead. */
export async function _leadAddVolunteer(user: AppUser, input: unknown) {
	const v = leadRosterSchema.parse(input);
	const team = await leadPosition(user, v.positionId);
	const person = await db.person.findFirst({
		where: { id: v.personId, deletedAt: null, mergedIntoId: null },
		select: { id: true, birthdate: true },
	});
	// Children are added by staff only (and never shown to leaders).
	if (!person || isProtectedMinor(person.birthdate, new Date())) {
		throw new NotFoundError("Person", v.personId);
	}
	await addToRoster(v.positionId, person.id);
	await audit({
		actorUserId: user.id,
		action: "team.volunteer_added",
		entityType: "Ministry",
		entityId: team.id,
		metadata: {
			positionId: v.positionId,
			personId: person.id,
			via: "team_leader",
		},
	});
	return v;
}

/** Take an adult off a position on a team you lead (future spots stay). */
export async function _leadRemoveVolunteer(user: AppUser, input: unknown) {
	const v = leadRosterSchema.parse(input);
	const team = await leadPosition(user, v.positionId);
	const row = await db.positionVolunteer.findUnique({
		where: {
			teamPositionId_personId: {
				teamPositionId: v.positionId,
				personId: v.personId,
			},
		},
		select: { person: { select: { birthdate: true } } },
	});
	if (!row) throw new NotFoundError("Volunteer", v.personId);
	if (isProtectedMinor(row.person.birthdate, new Date())) {
		throw new ValidationError("Ask a staff member to change this.");
	}
	await db.positionVolunteer.delete({
		where: {
			teamPositionId_personId: {
				teamPositionId: v.positionId,
				personId: v.personId,
			},
		},
	});
	await audit({
		actorUserId: user.id,
		action: "team.volunteer_removed",
		entityType: "Ministry",
		entityId: team.id,
		metadata: {
			positionId: v.positionId,
			personId: v.personId,
			via: "team_leader",
		},
	});
	return v;
}

// ─── Form actions ──────────────────────────────────────────────────────────

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

/** Back to a page in this app only. */
function back(formData: FormData, fallback: string): string {
	const b = str(formData, "back");
	return /^\/(my\/serving|services)(\/[\w-]+)*(\?[\w=&-]*)?$/.test(b)
		? b
		: fallback;
}

async function run(
	formData: FormData,
	fallback: string,
	fn: (user: AppUser) => Promise<unknown>,
	done?: string,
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
	const sep = to.includes("?") ? "&" : "?";
	if (msg) redirect(`${to}${sep}msg=${encodeURIComponent(msg)}`);
	redirect(done ? `${to}${sep}done=${encodeURIComponent(done)}` : to);
}

export async function addTeamLeaderFormAction(formData: FormData) {
	return run(
		formData,
		"/services/teams",
		(user) =>
			_addTeamLeader(user, {
				teamId: str(formData, "teamId"),
				personId: str(formData, "personId"),
			}),
		"Leader added.",
	);
}

export async function removeTeamLeaderFormAction(formData: FormData) {
	return run(formData, "/services/teams", (user) =>
		_removeTeamLeader(user, {
			teamId: str(formData, "teamId"),
			personId: str(formData, "personId"),
		}),
	);
}

export async function saveTeamOptionsFormAction(formData: FormData) {
	const days = str(formData, "gapAlertDays");
	return run(
		formData,
		"/services/teams",
		(user) =>
			_saveTeamOptions(user, {
				id: str(formData, "id"),
				autoConfirm: str(formData, "autoConfirm") === "1",
				replyTo: str(formData, "replyTo"),
				notifyOnAccept: formData.get("notifyOnAccept") === "on",
				gapAlertDays: days ? Number(days) : null,
				viewerAccess: str(formData, "viewerAccess"),
			}),
		"Saved.",
	);
}

export async function leadAssignFormAction(formData: FormData) {
	return run(
		formData,
		"/my/serving/team",
		(user) =>
			// Waits for the mail button, like the leader app (docs/07 § 153).
			_leadAssign(
				user,
				{
					planId: str(formData, "planId"),
					teamPositionId: str(formData, "teamPositionId"),
					personId: str(formData, "personId"),
				},
				{ sendNow: false },
			),
		"Added. Tap Send when you're ready to let them know.",
	);
}

export async function leadUnassignFormAction(formData: FormData) {
	return run(formData, "/my/serving/team", (user) =>
		_leadUnassign(user, { id: str(formData, "id") }),
	);
}

export async function leadAddVolunteerFormAction(formData: FormData) {
	return run(
		formData,
		"/my/serving/team",
		(u) =>
			_leadAddVolunteer(u, {
				positionId: str(formData, "positionId"),
				personId: str(formData, "personId"),
			}),
		"Added to the team.",
	);
}

export async function leadRemoveVolunteerFormAction(formData: FormData) {
	return run(
		formData,
		"/my/serving/team",
		(u) =>
			_leadRemoveVolunteer(u, {
				positionId: str(formData, "positionId"),
				personId: str(formData, "personId"),
			}),
		"Removed from that position.",
	);
}
