// Integration-test DB helpers.
//
// Integration tests run against a dedicated `churchapp_test` database on the
// same local Postgres container. Before each test, `resetTestDb()` wipes all
// rows via TRUNCATE ... RESTART IDENTITY CASCADE (fast; FK cycles handled by
// CASCADE) and re-runs the deterministic seed.
//
// The shared `db` client from @/lib/db is used — it reads DATABASE_URL at
// process start. Integration-test scripts (`pnpm test:integration`) load
// .env.test.local before vitest boots so `db` points at the test DB.
//
// CONCURRENCY: these helpers assume single-threaded test execution. The
// integration vitest runs pass `--no-file-parallelism` so files don't
// compete for the same DB state.

import { db } from "@/lib/db";
import { seedDatabase } from "../../prisma/seed-fixtures";

/** Tables in dependency order (children before parents). TRUNCATE CASCADE
 *  handles the FK graph, but an explicit list keeps the intent visible. */
const TABLES = [
	"kids_week_items",
	"kids_weeks",
	"present_annotations",
	"present_commands",
	"present_live",
	"present_messages",
	"present_announcements",
	"present_items",
	"present_settings",
	"present_backdrops",
	"present_media_folders",
	"audit_log",
	"assistant_email_drafts",
	"staff_digests",
	"home_hero",
	"invite_links",
	"church_pages",
	"page_view_days",
	"app_visit_days",
	"prayer_requests",
	"facility_requests",
	"blockouts",
	"position_volunteers",
	"group_event_attendance",
	"group_resources",
	"sermon_progress",
	"sermons",
	"media_settings",
	"household_requests",
	"family_searches",
	"household_invites",
	"family_settings",
	"church_message_recipients",
	"church_messages",
	"group_prayer_marks",
	"group_prayer_requests",
	"group_poll_votes",
	"group_poll_options",
	"group_polls",
	"group_message_reactions",
	"group_message_reports",
	"group_messages",
	"group_chat_mutes",
	"push_subscriptions",
	"person_duplicate_dismissals",
	"group_event_rsvps",
	"group_session_spots",
	"group_past_members",
	"group_session_groups",
	"group_events",
	"group_sessions",
	"group_tag_links",
	"group_tags",
	"group_members",
	"groups",
	"group_types",
	"auth_attempts",
	"household_members",
	"invites",
	"module_grants",
	"person_notes",
	"person_tags",
	"custom_field_values",
	"custom_fields",
	"saved_lists",
	"tags",
	"service_plan_needs",
	"service_type_teams",
	"serving_preferences",
	"serve_requests",
	"sermon_series",
	"team_leaders",
	"team_gap_alerts",
	"checkins",
	"checkin_rooms",
	"headcounts",
	"checkin_counter_teams",
	"checkin_sessions",
	"attendance_categories",
	"checkin_events",
	"list_email_recipients",
	"list_emails",
	"greeting_sends",
	"greetings",
	"workflow_activities",
	"workflow_cards",
	"workflow_steps",
	"workflows",
	"form_submissions",
	"form_fields",
	"forms",
	"plan_template_needs",
	"plan_template_items",
	"plan_templates",
	"service_plan_assignments",
	"service_plan_items",
	"service_plans",
	"service_types",
	"events",
	"song_attachments",
	"songs",
	"team_positions",
	"ministries",
	"people",
	"households",
	"users",
	"calendars",
	"campuses",
] as const;

/**
 * Truncate every table and reseed. Use in `beforeEach`. Cheap enough at MVP
 * scale (<20 rows total) that per-test isolation is worth it.
 */
export async function resetTestDb(): Promise<void> {
	// Quote identifiers so the generated SQL is unambiguous. Postgres-specific.
	const list = TABLES.map((t) => `"${t}"`).join(", ");
	await db.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
	await seedDatabase(db);
}

/** Call in `afterAll` to release the connection pool cleanly. */
export async function disconnectTestDb(): Promise<void> {
	await db.$disconnect();
}
