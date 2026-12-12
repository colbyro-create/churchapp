// Allergies + medical notes (docs/07 § 73).
//
// Permissions (docs/04): medical.edit — admin + staff; grown-ups in the
// person's household. Every change is audited without the note text.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { audit } from "@/lib/audit/log";
import { NotFoundError } from "@/lib/auth/errors";
import type { AppUser } from "@/lib/auth/get-current-user";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requirePermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { medicalResource } from "./queries";
import { safeReturnTo, saveMedicalSchema } from "./schema";

export async function _saveMedical(
	user: AppUser,
	input: { personId: string; allergies: string; medicalNotes: string },
): Promise<void> {
	const v = saveMedicalSchema.parse(input);
	const r = await medicalResource(v.personId);
	if (!r) throw new NotFoundError("That person isn't here.");
	requirePermission(user, "medical.edit", r);
	await db.$transaction(async (tx) => {
		if (v.allergies === null && v.medicalNotes === null) {
			await tx.personMedical.deleteMany({ where: { personId: v.personId } });
		} else {
			await tx.personMedical.upsert({
				where: { personId: v.personId },
				create: {
					personId: v.personId,
					allergies: v.allergies,
					medicalNotes: v.medicalNotes,
					updatedByUserId: user.id,
				},
				update: {
					allergies: v.allergies,
					medicalNotes: v.medicalNotes,
					updatedByUserId: user.id,
				},
			});
		}
		await audit(
			{
				actorUserId: user.id,
				action: "medical.updated",
				entityType: "PersonMedical",
				entityId: v.personId,
				metadata: {
					hasAllergies: v.allergies !== null,
					hasNotes: v.medicalNotes !== null,
				},
			},
			tx,
		);
	});
}

function str(formData: FormData, name: string): string {
	const v = formData.get(name);
	return typeof v === "string" ? v : "";
}

export async function saveMedicalFormAction(formData: FormData) {
	const user = await getCurrentUser();
	const back = safeReturnTo(formData.get("returnTo"), "/");
	let msg: string | null = null;
	try {
		await _saveMedical(user, {
			personId: str(formData, "personId"),
			allergies: str(formData, "allergies"),
			medicalNotes: str(formData, "medicalNotes"),
		});
	} catch (err) {
		const e = toActionError(err);
		if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
		msg = e.error.issues?.[0]?.message ?? e.error.message;
	}
	const [path = "/", hash] = back.split("#");
	revalidatePath(path.split("?")[0] ?? "/");
	const sep = path.includes("?") ? "&" : "?";
	const q = msg
		? `msg=${encodeURIComponent(msg)}`
		: `done=${encodeURIComponent("Allergies & medical notes saved.")}`;
	redirect(`${path}${sep}${q}${hash ? `#${hash}` : ""}`);
}
