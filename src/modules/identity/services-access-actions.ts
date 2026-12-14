// Hand-set Services access for one account (docs/07 § 96).
//
// Permissions:
//   • _setServicesAccess → user.role_change (admin only), audited
//   • the team buttons on the same page reuse the scheduling actions
//     (_addTeamLeader / _removeTeamLeader → team.manage,
//      _addVolunteer / _removeVolunteer → serviceplan.assign)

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
import { _addVolunteer, _removeVolunteer } from "@/modules/scheduling/actions";
import {
	_addTeamLeader,
	_removeTeamLeader,
} from "@/modules/scheduling/team-actions";

const id = z.string().min(1);
const setAccessSchema = z.object({
	userId: id,
	level: z.enum(["auto", "none", "member", "full"]),
});

export async function _setServicesAccess(user: AppUser, input: unknown) {
	requirePermission(user, "user.role_change");
	const v = setAccessSchema.parse(input);
	const target = await db.user.findFirst({
		where: { id: v.userId, deletedAt: null },
		select: { id: true, email: true, role: true, servicesAccess: true },
	});
	if (!target) throw new NotFoundError("User", v.userId);
	if (target.role === "admin" && v.level !== "auto") {
		throw new ValidationError("Admins always have everything.");
	}
	if (target.servicesAccess === v.level)
		return { id: target.id, changed: false };
	await db.user.update({
		where: { id: target.id },
		data: { servicesAccess: v.level },
	});
	await audit({
		actorUserId: user.id,
		action: "user.services_access_changed",
		entityType: "User",
		entityId: target.id,
		metadata: {
			email: target.email,
			from: target.servicesAccess,
			to: v.level,
		},
	});
	return { id: target.id, changed: true };
}

// ─── Form actions ──────────────────────────────────────────────────────────

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

async function run(
	formData: FormData,
	fn: (u: AppUser) => Promise<unknown>,
	done: string,
): Promise<never> {
	const user = await getCurrentUser();
	const userId = str(formData, "userId");
	const to = `/admin/users/${encodeURIComponent(userId)}/services`;
	let msg: string | null = null;
	try {
		await fn(user);
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	revalidatePath("/admin/users");
	revalidatePath("/services", "layout");
	redirect(
		msg
			? `${to}?msg=${encodeURIComponent(msg)}`
			: `${to}?done=${encodeURIComponent(done)}`,
	);
}

export async function setServicesAccessFormAction(formData: FormData) {
	return run(
		formData,
		(u) =>
			_setServicesAccess(u, {
				userId: str(formData, "userId"),
				level: str(formData, "level"),
			}),
		"Saved.",
	);
}

export async function addLeaderForUserFormAction(formData: FormData) {
	return run(
		formData,
		(u) =>
			_addTeamLeader(u, {
				teamId: str(formData, "teamId"),
				personId: str(formData, "personId"),
			}),
		"Added as a team leader.",
	);
}

export async function removeLeaderForUserFormAction(formData: FormData) {
	return run(
		formData,
		(u) =>
			_removeTeamLeader(u, {
				teamId: str(formData, "teamId"),
				personId: str(formData, "personId"),
			}),
		"Removed as a team leader.",
	);
}

export async function addPositionForUserFormAction(formData: FormData) {
	return run(
		formData,
		(u) =>
			_addVolunteer(u, {
				positionId: str(formData, "positionId"),
				personId: str(formData, "personId"),
			}),
		"Added to the team.",
	);
}

export async function removePositionForUserFormAction(formData: FormData) {
	return run(
		formData,
		(u) =>
			_removeVolunteer(u, {
				positionId: str(formData, "positionId"),
				personId: str(formData, "personId"),
			}),
		"Taken off that position.",
	);
}
