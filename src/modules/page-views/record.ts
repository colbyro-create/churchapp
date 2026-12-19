// Count one view (docs/07 § 110): +1 for that page today, and mark the
// account as having opened the app today. Never who looked at what.
import "server-only";
import { db } from "@/lib/db";
import { dayKey } from "./keys";

export async function countView(
	key: string,
	userId: string | null,
	timezone: string,
	now = new Date(),
): Promise<void> {
	const day = dayKey(now, timezone);
	await db.$executeRaw`
		INSERT INTO page_view_days (day, key, views) VALUES (${day}, ${key}, 1)
		ON CONFLICT (day, key) DO UPDATE SET views = page_view_days.views + 1`;
	if (userId) {
		await db.$executeRaw`
			INSERT INTO app_visit_days (day, user_id) VALUES (${day}, ${userId})
			ON CONFLICT DO NOTHING`;
	}
}
