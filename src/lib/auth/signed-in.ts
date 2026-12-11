// Is someone signed in? For public pages that only want to route a
// signed-in visitor to the members-app version (guest sign-up and join
// pages, docs/07 § 55). Not an authorization check: the page it sends them
// to calls getCurrentUser() and checks permissions as usual.

import "server-only";
import { cookies } from "next/headers";
import { isSupabaseAuthEnabled } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function isSignedIn(): Promise<boolean> {
	if (process.env.NODE_ENV !== "production") {
		try {
			if ((await cookies()).get("dev-auth-as")?.value) return true;
		} catch {
			// no request context
		}
	}
	if (!isSupabaseAuthEnabled()) return false;
	try {
		const supabase = await createSupabaseServerClient();
		const { data } = await supabase.auth.getUser();
		return Boolean(data.user);
	} catch {
		return false;
	}
}
