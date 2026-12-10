// Vercel Cron → daily group reminders (docs/07 § 39). Vercel sends
// "Authorization: Bearer $CRON_SECRET"; anything else is refused, and the
// job is off entirely until CRON_SECRET is set.
import { timingSafeEqual } from "node:crypto";
import { runGroupReminders } from "@/modules/groups/reminders";

export const dynamic = "force-dynamic";

function authorized(header: string | null): boolean {
	const secret = process.env.CRON_SECRET?.trim();
	if (!secret || !header) return false;
	const a = Buffer.from(header);
	const b = Buffer.from(`Bearer ${secret}`);
	return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request) {
	if (!authorized(request.headers.get("authorization"))) {
		return new Response("Unauthorized", { status: 401 });
	}
	const result = await runGroupReminders();
	return Response.json(result);
}
