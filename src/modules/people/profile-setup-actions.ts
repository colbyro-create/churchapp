"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { _setUpMyProfile } from "./profile-setup";

/** /my/start form (docs/07 § 118). Goes back where you came from. */
export async function setUpMyProfileFormAction(
	formData: FormData,
): Promise<void> {
	const back = safeNextPath(formData.get("back"), "/my/welcome");
	const user = await getCurrentUser();
	let error: string | null = null;
	try {
		await _setUpMyProfile(user, {
			firstName: formData.get("firstName"),
			lastName: formData.get("lastName"),
			phone: formData.get("phone"),
			adult: formData.get("adult"),
		});
	} catch (err) {
		const r = toActionError(err);
		error = r.error.issues?.[0]?.message ?? r.error.message;
	}
	if (error) {
		redirect(
			`/my/start?back=${encodeURIComponent(back)}&msg=${encodeURIComponent(error)}`,
		);
	}
	revalidatePath("/", "layout");
	redirect(back);
}
