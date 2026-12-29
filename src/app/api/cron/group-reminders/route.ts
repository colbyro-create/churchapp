// Vercel Cron → daily group reminders (docs/07 § 39), serving reminders
// two days ahead (docs/07 § 47), serve-team gap alerts (docs/07 § 63), registration reminders (docs/07 § 58) workflow email steps (docs/07 § 65) and church emails — birthdays, anniversaries, unfinished list emails (docs/07 § 67) — and the Monday staff email (§ 102). Vercel sends
// "Authorization: Bearer $CRON_SECRET"; anything else is refused, and the
// job is off entirely until CRON_SECRET is set.

import { timingSafeEqual } from "node:crypto";
import { siteOrigin } from "@/lib/site-origin";
import {
	runGreetings,
	runPendingListEmails,
} from "@/modules/church-email/send";
import { runGroupReminders } from "@/modules/groups/reminders";
import { runGroupSessions } from "@/modules/groups/sessions";
import { syncSermons } from "@/modules/media/sync";
import { runDueMessages } from "@/modules/messages/deliver";
import { runRegistrationReminders } from "@/modules/registrations/automations";
import { runGapAlerts, runServingReminders } from "@/modules/scheduling/notify";
import { runStaffDigest } from "@/modules/staff-digest/send";
import { runWorkflowEmails } from "@/modules/workflows/engine";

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
	// One daily job (Vercel's free plan allows few crons): groups + serving.
	const groups = await runGroupReminders();
	const serving = await runServingReminders();
	const registrations = await runRegistrationReminders();
	// Serve teams with open spots soon (docs/07 § 63).
	const gaps = await runGapAlerts();
	// Workflow email steps that are due (docs/07 § 65).
	const origin = await siteOrigin();
	const workflows = await runWorkflowEmails({ origin });
	// Birthday / anniversary greetings + list emails a deploy cut short (§ 67).
	const greetings = await runGreetings({ origin });
	const listEmails = await runPendingListEmails({ origin });
	// Scheduled church messages nobody's visit has sent yet (docs/07 § 115).
	const messages = await runDueMessages({ origin });
	// Monday-morning staff email (docs/07 § 102).
	const digest = await runStaffDigest({ origin });
	// Group sessions: "keep your spot", reminders, past members (§ 141).
	const sessions = await runGroupSessions(origin).catch((err) => {
		console.error("[cron] group sessions failed", err);
		return null;
	});
	// New sermons from YouTube, in case nobody opened the app (§ 116).
	const sermons = await syncSermons().catch(() => ({ ok: false, added: 0 }));
	return Response.json({
		...groups,
		serving: serving.reminders,
		registrations: registrations.reminders,
		gapAlerts: gaps.gapAlerts,
		workflowEmails: workflows,
		greetings,
		listEmails,
		messages,
		...digest,
		sermons,
		sessions,
	});
}
