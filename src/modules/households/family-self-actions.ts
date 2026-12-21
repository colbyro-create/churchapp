"use server";
// Form actions for family self-service (docs/07 § 119).

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { safeMyReturn } from "@/lib/congregation";
import {
	_addMyChild,
	_cancelFamilyInvite,
	_createFamilyInvite,
	_decideFamilyRequest,
	_joinFamily,
	_joinFamilyAsNew,
	_setFamilyApproval,
} from "./family-self";

function s(formData: FormData, name: string): string | null {
	const v = formData.get(name);
	return typeof v === "string" && v.length > 0 ? v : null;
}

function message(err: unknown): string {
	const r = toActionError(err);
	return r.error.issues?.[0]?.message ?? r.error.message;
}

export async function createFamilyInviteFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	let to = "/my/family/invite";
	try {
		const inv = await _createFamilyInvite(user, { role: s(formData, "role") });
		to = `/my/family/invite?id=${inv.id}`;
	} catch (err) {
		to = `/my/family/invite?msg=${encodeURIComponent(message(err))}`;
	}
	revalidatePath("/my/family");
	redirect(to);
}

export async function cancelFamilyInviteFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _cancelFamilyInvite(user, { inviteId: s(formData, "inviteId") });
	revalidatePath("/my/family");
	redirect("/my/family");
}

export async function joinFamilyFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	const code = s(formData, "code") ?? "";
	const base = `/my/family/join/${encodeURIComponent(code)}`;
	let to = "/my/family?joined=1";
	try {
		const r = user.personId
			? await _joinFamily(user, { code })
			: await _joinFamilyAsNew(user, {
					code,
					firstName: s(formData, "firstName") ?? "",
					lastName: s(formData, "lastName") ?? "",
					phone: s(formData, "phone") ?? "",
					adult: s(formData, "adult") ?? undefined,
				});
		if (r.status === "waiting") to = "/my/family?waiting=1";
	} catch (err) {
		to = `${base}?msg=${encodeURIComponent(message(err))}`;
	}
	revalidatePath("/", "layout");
	redirect(to);
}

export async function addMyChildFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	const back = safeMyReturn(formData.get("returnTo")) ?? "/my/family";
	let to = back;
	try {
		const r = await _addMyChild(user, {
			householdId: s(formData, "householdId") ?? "",
			firstName: s(formData, "firstName") ?? "",
			lastName: s(formData, "lastName") ?? "",
			birthdate: s(formData, "birthdate"),
			gender: s(formData, "gender"),
		});
		if (r.status === "waiting") to = "/my/family?waiting=1";
	} catch (err) {
		to = `/my/family/add-child?back=${encodeURIComponent(back)}&msg=${encodeURIComponent(message(err))}`;
	}
	revalidatePath("/my", "layout");
	redirect(to);
}

export async function decideFamilyRequestFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	let msg = "";
	try {
		await _decideFamilyRequest(user, {
			id: s(formData, "id"),
			approve: s(formData, "decision") === "approve",
		});
	} catch (err) {
		msg = message(err);
	}
	revalidatePath("/people/family-requests");
	revalidatePath("/", "layout");
	redirect(
		msg
			? `/people/family-requests?msg=${encodeURIComponent(msg)}`
			: "/people/family-requests",
	);
}

export async function setFamilyApprovalFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	await _setFamilyApproval(user, { on: s(formData, "on") === "on" });
	revalidatePath("/people/family-requests");
	redirect("/people/family-requests?saved=1");
}
