// Landing point for the links Supabase emails (magic link, invite, password
// reset, email confirmation). Exchanges the one-time token for a session
// cookie, then sends the person on to where they were going.

import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const OTP_TYPES: ReadonlySet<string> = new Set([
	"magiclink",
	"signup",
	"invite",
	"recovery",
	"email_change",
	"email",
]);

export async function GET(req: NextRequest) {
	const url = req.nextUrl;
	const next = safeNextPath(url.searchParams.get("next"));
	const tokenHash = url.searchParams.get("token_hash");
	const type = url.searchParams.get("type");
	const code = url.searchParams.get("code");

	const supabase = await createSupabaseServerClient();
	let ok = false;
	if (tokenHash && type && OTP_TYPES.has(type)) {
		const { error } = await supabase.auth.verifyOtp({
			token_hash: tokenHash,
			type: type as EmailOtpType,
		});
		ok = !error;
	} else if (code) {
		const { error } = await supabase.auth.exchangeCodeForSession(code);
		ok = !error;
	}

	const dest = new URL(ok ? next : "/sign-in?error=link", url.origin);
	return NextResponse.redirect(dest);
}
