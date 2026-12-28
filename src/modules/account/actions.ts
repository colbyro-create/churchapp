"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isSupabaseAuthEnabled } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { _deleteMyAccount, removeSignIn } from "./delete";

/** "Delete my account" on /my/profile/delete (docs/07 § 140). */
export async function deleteMyAccountFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	let result: Awaited<ReturnType<typeof _deleteMyAccount>>;
	try {
		result = await _deleteMyAccount(user, {
			confirm: String(formData.get("confirm") ?? ""),
			removeRecord: formData.get("removeRecord") === "on",
		});
	} catch (err) {
		const message =
			err instanceof Error && err.name === "ValidationError"
				? err.message
				: "Something went wrong. Please try again.";
		redirect(`/my/profile/delete?error=${encodeURIComponent(message)}`);
	}
	if (isSupabaseAuthEnabled()) {
		const supabase = await createSupabaseServerClient();
		await supabase.auth.signOut().catch(() => undefined);
	}
	await removeSignIn(user.id, result.authUserId);
	redirect("/account-deleted");
}
