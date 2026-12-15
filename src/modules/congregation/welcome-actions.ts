"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { _finishWelcome } from "./welcome";

/** "Finish" or "Not now" on the welcome steps (docs/07 § 104). */
export async function finishWelcomeFormAction(): Promise<void> {
	const user = await getCurrentUser();
	await _finishWelcome(user);
	revalidatePath("/my");
	redirect("/my");
}
