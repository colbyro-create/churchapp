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
import { NotFoundError, ValidationError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can, requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { isProtectedMinor } from "@/modules/dashboard/dates";
import { churchTodayKey } from "@/modules/groups/queries";
import { slugify } from "@/modules/sharing/ics";
import { blockoutProblem } from "./rules";
import {
	addBlockoutSchema,
	addPositionSchema,
	createTeamSchema,
	removeBlockoutSchema,
	renamePositionSchema,
	renameTeamSchema,
	setActiveSchema,
	volunteerSchema,
} from "./schema";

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

// ─── Positions ─────────────────────────────────────────────────────────────

export async function _addPosition(user: AppUser, input: unknown) {
	requirePermission(user, "team.manage");
	const { teamId, name } = addPositionSchema.parse(input);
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
	requirePermission(user, "team.manage");
	const { id, name } = renamePositionSchema.parse(input);
	const r = await db.teamPosition.updateMany({ where: { id }, data: { name } });
	if (r.count === 0) throw new NotFoundError("Position", id);
	return { id };
}

export async function _setPositionActive(user: AppUser, input: unknown) {
	requirePermission(user, "team.manage");
	const { id, active } = setActiveSchema.parse(input);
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
	requirePermission(user, "serviceplan.assign");
	const { positionId, personId } = volunteerSchema.parse(input);
	const position = await db.teamPosition.findFirst({
		where: { id: positionId, isActive: true },
		select: { id: true },
	});
	if (!position) throw new NotFoundError("Position", positionId);
	await visiblePerson(user, personId);
	await db.positionVolunteer.upsert({
		where: {
			teamPositionId_personId: { teamPositionId: positionId, personId },
		},
		update: {},
		create: { teamPositionId: positionId, personId },
	});
	return { positionId, personId };
}

export async function _removeVolunteer(user: AppUser, input: unknown) {
	requirePermission(user, "serviceplan.assign");
	const { positionId, personId } = volunteerSchema.parse(input);
	await visiblePerson(user, personId);
	await db.positionVolunteer.deleteMany({
		where: { teamPositionId: positionId, personId },
	});
	return { positionId, personId };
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
	return run(formData, `/services/teams/${teamId}`, (u) =>
		_addPosition(u, { teamId, name: str(formData, "name") }),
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

export async function removeBlockoutFormAction(formData: FormData) {
	return run(formData, "/my/serving/blockouts", (u) =>
		_removeBlockout(u, { id: str(formData, "id") }),
	);
}
