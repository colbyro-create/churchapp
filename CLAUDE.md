# CLAUDE.md — Church App

> **⚠️ READ FIRST — direction has changed (Heart City Church, Phase 1).**
> The project is now the **Heart City Church Platform** (one church, one location, Angleton TX): a leader app + a congregation app on one shared database.
> - **Current plan:** [docs/07-heart-city-phase1-plan.md](./docs/07-heart-city-phase1-plan.md) — Phase 1 = People + Calendar/Registrations. All its questions are answered; next is Step 0 (Supabase switch).
> - **Full roadmap + later phases (do not build yet):** [PROJECT_ROADMAP.md](./PROJECT_ROADMAP.md).
> - **Giving = Planning Center Giving** (not Overflow); **sermons = YouTube @heartcitychurch1280**.
> - **Decided:** switch to **Supabase** (Postgres + Auth + Storage, replacing Neon, Clerk and R2); **keep Prisma** and the existing `requirePermission` tests; church owns its domain (email via Resend); existing service-planning screens stay under **Browse → Services**; **one location** — keep `campus_id` columns, hide all campus pickers. **Brand:** teal `#0197B2` (`#016E82` for text/buttons on light backgrounds), black, white; logo: the **HC mark** from the Dec 2026 Brand Collection — use `HcMark` / `HcLogo` from `src/components/brand/hc-mark.tsx` (SVGs in `public/brand/hc-mark-*.svg`); the older heart `mark-*.png` / `logo-*.png` files are superseded. Palette: Deep Water `#0B2E36`, Coral `#F26B4F`, Sunshine `#F5B841`, Sand `#F5EFE6`; fonts Montserrat / Inter / Source Serif 4 (italic, scripture).
> - **Also decided:** domain `heartcitychurch.net`; migrating from **Planning Center Online** (CSV import); statuses Visitor / Member / Serve Team; members see only their own info + household (no directory); **18 and under** = protected child (admins + staff only); apps at `leaders.` / `my.heartcitychurch.net` (DNS at GoDaddy, website on WordPress); email from `info@heartcitychurch.net`; event approvers = manage-level Calendar access; legacy `planner` = leader + Services; Supabase Free → Pro before real data.
> - Where the rest of this file (or docs/01–06) conflicts with docs/07, **docs/07 wins**. The sections below describe the existing service-planning MVP and remain accurate for that code.

Durable context for Claude Code. Read this first. For depth, see `/docs`.

## Project

Single-church management web app. Staff + member tool. Inspired conceptually by Planning Center, but **not multi-tenant** — one church, one org, ever.

**Current phase:** **MVP — service planning, end-to-end.** A planner can create a service, build an order of service, and assign people to positions; a member can log in, see their plans, and respond. Nothing else is in scope for MVP. Non-goals are explicit in [docs/01-product-overview.md](./docs/01-product-overview.md#non-goals-explicit) — do not quietly drift.

## Stack (pinned)

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS + shadcn/ui (components **copied in** to `src/components/ui/`)
- Prisma ORM + Postgres (Docker locally, Neon in prod)
- Clerk for auth (deferred — dev stub until Phase 8)
- Zod for validation, React Hook Form for forms
- Vitest (unit/integration), Playwright (e2e)
- Vercel (deploy), Cloudflare R2 (file storage — MinIO locally)
- Package manager: **pnpm**

**Do not swap any of these without stopping and asking.** See [docs/03-architecture.md § Do not introduce without asking](./docs/03-architecture.md#what-we-are-deferring-and-why).

## Architecture rules

- **Modular monolith.** Code organized by bounded context in `src/modules/*`. See [docs/03-architecture.md § Module boundaries](./docs/03-architecture.md#module-boundaries).
- **Server-first.** React Server Components by default. Server Actions for mutations. No client-side data-fetching library (no TanStack Query, no SWR, no Redux/Zustand). Queries run in Server Components.
- **Authorization is server-side and always.** Every server action and every user-scoped query calls `requirePermission(user, '<perm>', resource?)` at entry. UI `can(...)` is cosmetic only.
- **Business logic out of UI.** Components render; modules decide. If a React component is making DB calls or branching on permission matrices, refactor.
- **No multitenancy.** No `org_id`. If a future "serve multiple churches" need arises, that's a rewrite.
- **Campuses are first-class.** Every Person, Event, Ministry has a `campus_id`. Queries assume it.
- **Clerk is auth only.** Roles and all app-specific data live in the local `users` table. Never fetch authorization data from Clerk in the request path. See [docs/04-permissions-and-roles.md § Identity model](./docs/04-permissions-and-roles.md#identity-model--clerk-as-identity-provider-only).

## Coding conventions

### Folder layout (see `/docs/03-architecture.md` for the full tree)

```
src/
  app/                   Next.js routes (thin layer)
  modules/<context>/
    actions.ts           server actions (mutations)
    queries.ts           server-side reads
    schema.ts            Zod schemas
    components/          module-specific UI
    __tests__/
  lib/
    db.ts                Prisma client singleton
    auth/
      get-current-user.ts
      permissions.ts     matrix + requirePermission + can
    storage/             S3 client (MinIO dev, R2 prod)
    audit/log.ts         audit(action, entity, metadata)
prisma/
  schema.prisma
  seed.ts                deterministic
```

### Naming

- Actions: `createServicePlan`, `addPlanItem`, `respondToAssignment` (verb + noun).
- Queries: `listPlansForPlanner`, `getPlanDetail`, `findPersonById`.
- Zod schemas: `createServicePlanSchema`.
- Types: `PlanListRow`, `PlanDetail` (intent-named, not entity-named).

### Server actions vs route handlers

- **Server Actions (`actions.ts`)** — all mutations. Called from forms or action props.
- **Route handlers (`src/app/api/**`)** — only for webhooks (Clerk), presigned URLs, health check. No CRUD route handlers.

### Validation

- **Zod at every trust boundary.** First statement of every server action: `schema.parse(input)`.
- Shared primitive schemas (id, email, phone) in `src/lib/zod/shared.ts`.
- React Hook Form uses the same Zod schema via `@hookform/resolvers/zod`.

### Error shape

Actions return:

```ts
type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: 'VALIDATION'|'FORBIDDEN'|'NOT_FOUND'|'CONFLICT'|'UNKNOWN'; message: string; issues?: ZodIssue[] } };
```

Internally-thrown `ForbiddenError`, `NotFoundError`, and `ZodError` are caught at the action boundary and converted.

### Permissions

Call `requirePermission(user, 'resource.action', resource?)` at the top of every action and user-scoped query. Matrix lives in `src/lib/auth/permissions.ts`. See [docs/04-permissions-and-roles.md § Permission matrix](./docs/04-permissions-and-roles.md#permission-matrix-mvp) for the table. MVP roles: `admin`, `planner`, `member`.

### Soft delete

User-content entities (users, people, households, events, service_plans, songs) soft-delete via `deleted_at`. Reference/config entities (campuses, ministries, team_positions) use `is_active` instead. Every `queries.ts` filters `deleted_at IS NULL` by default. See [docs/02-domain-and-data-model.md § Soft delete strategy](./docs/02-domain-and-data-model.md#soft-delete-strategy).

### Audit logging

One table (`audit_log`), one helper (`audit(...)`). Call it from sensitive actions only — deletions, role changes, plan create/delete, assignment create/delete. Do not build a framework. See [docs/03-architecture.md § Audit logging](./docs/03-architecture.md#audit-logging).

### Migrations

- Additive only during MVP (add tables/columns/indexes). **No drops, renames, or type changes without asking.**
- Every migration that touches seeded data updates `prisma/seed.ts` in the same commit.
- Seed is deterministic — same input, same output.

## Do **not** do this without stopping and asking

- Swap any pinned stack item (Next.js, Prisma, Clerk, Postgres, R2, shadcn).
- Introduce a client state management library (Zustand, Redux, Jotai) or data-fetching library (TanStack Query, SWR).
- Introduce a queue (BullMQ, Inngest, Trigger) — use `after()` + Vercel cron for MVP.
- Introduce an ORM other than Prisma.
- Introduce an auth provider other than Clerk.
- Write a destructive migration (drop column, rename table, change column type).
- Add a new server action without a matching permission-matrix row and permission test.
- Build a feature listed as MVP non-goal in [docs/01-product-overview.md](./docs/01-product-overview.md#non-goals-explicit).
- Call `clerkClient.users.getUser()` in application code to fetch role/permission data.
- Store file URLs in the database (store R2 object keys only).
- Proxy file bytes through the Next.js server (always use presigned URLs).

### The 30-minute rule

If a decision would take more than **~30 minutes to reverse later** — schema shape, auth model, module boundaries, core service choices — **stop and ask before committing**. Small reversible changes: just do them.

## Where to find things

- **Deep planning context:** `/docs/01-*` through `/docs/06-*`.
- **Data model + ERD:** [docs/02-domain-and-data-model.md](./docs/02-domain-and-data-model.md).
- **Architecture + env setup:** [docs/03-architecture.md](./docs/03-architecture.md).
- **Permissions + matrix:** [docs/04-permissions-and-roles.md](./docs/04-permissions-and-roles.md).
- **Prisma schema:** `prisma/schema.prisma` (not yet created — Phase 1).
- **Permission helpers:** `src/lib/auth/permissions.ts` (not yet created — Phase 2).
- **Seed:** `prisma/seed.ts` (not yet created — Phase 1).

## Current status (update as we progress)

**Heart City Step 0 (Supabase switch):** code ready — `directUrl` in Prisma, RLS-on-every-table migration + `rls.integration.test.ts`, `scripts/vercel-build.mjs` runs `migrate deploy` + `seed-prod` on Vercel **production** builds only, prod seed is single-campus. See docs/07 § 8. The Phase 9 notes below (Neon/Clerk) are history. **Step 0 is live in production.**

**Heart City Step 1 (sign-in), part 1:** Supabase Auth sign-in page (magic link + password), `/auth/confirm`, session refresh + redirect in `src/proxy.ts`, `users.auth_user_id` + linking rules (`src/lib/auth/auth-link.ts`), brand tokens/fonts in `globals.css` + `layout.tsx` (dark by default). **Live in production (Dec 4, 2026).** Clerk is removed; sign-in also accepts the 6-digit code from the email. See docs/07 § 9 for what's left.

**Heart City Step 2 (leader shell + My Dashboard):** `src/app/(app)/` route group with floating pill nav / phone tab bar, account menu with light/dark toggle, card-grid Home, 3×3 Browse tiles. New permission `dashboard.leader_cards`. See docs/07 § 10.

**Heart City Step 3 (roles):** roles `admin, staff, planner (legacy), leader, volunteer, member`; `module_grants` table → `AppUser.grants`; matrix uses `grant(module, level)` predicates; `people.read_minors` (admin + staff only); members have no directory. Admin UI at `/admin/users`. See docs/07 § 11 and docs/04.

**Invites:** `invites` table + `user.invite` (admin); first sign-in with an invited email gets that role via `src/lib/auth/provision-user.ts`. See docs/07 § 12.

**Sign-in limits:** `auth_attempts` table + `src/lib/auth/{rate-limit,attempts}.ts` gate every sign-in action (5 wrong passwords per email / 15 min; 3 emails per hour). See docs/07 § 14.

**Step 4 (profiles & households):** profile fields + `membership_statuses`; `household_members` roles + `/households/[id]`; `household.family_edit` (parents edit children, add a child); `person_notes` with view audit (`notes.*` perms); photos via Supabase Storage S3 (`src/lib/storage/s3.ts`, off until `STORAGE_*` env set). See docs/07 §§ 15–19.

**Step 5 part 1 (Planning Center import):** `src/modules/people-import/` (CSV parse → column map → pure `planImport` → batched transaction); `/people/import`; `people.pco_id` / `households.pco_id`; perm `people.import` (admin + staff). See docs/07 § 20.

**Step 5 part 2 (account ↔ record):** sign-in links the single adult Person with the same email (never a child; couples sharing an email stay unlinked). `src/lib/auth/{person-claim,claim-person}.ts`. See docs/07 § 21.

**Step 5 part 3 (tags):** `tags` + `person_tags`; `src/modules/tags/`; `/people/tags`; People list filters (tag, status) + bulk Add/Remove tag; perms `tags.read/apply/manage`. See docs/07 § 22.

**Step 5 part 4 (saved lists):** `saved_lists`; `src/modules/lists/` (pure `rules.ts` → Prisma where; birthday month via raw SQL); `/people/lists`; shared `queryPeopleRows` + `PeopleRows`; perms `lists.read/manage/manage_any`. See docs/07 § 23.

**Step 5 part 5 (custom fields):** `custom_fields` + `custom_field_values`; `src/modules/custom-fields/` (pure `values.ts` normalize/display); `/people/fields`, profile "More" card, `/people/[id]/fields`; perm `fields.manage`. See docs/07 § 24.

**Step 5 part 6 (CSV export):** `src/modules/people-export/` (formula-safe `csv.ts`, `build.ts` rows); `/people/export`; perm `people.export` (admin only); children only when ticked; audit `people.exported`. See docs/07 § 25. **Step 5 complete.**

**Step 6 (stats & dashboard):** `src/modules/stats/` (pure `compute.ts`, `getPeopleStats`, bar components); `/people/stats`; `/people?missing=<field>`; Home "Church at a glance" + anniversaries; perm `people.stats`. See docs/07 § 26.

**Step 7 part 1 (calendar):** `calendars` table + `events.calendar_id/all_day`; `src/modules/calendar/` (pure `grid/timing/layout`, Google-style month + list views, sand card); `/calendar`, `/calendar/calendars`, `/calendar/share` (PNG share images via `next/og` at `/calendar/share/image`); perms `calendar.view/manage`. See docs/07 § 27.

**Step 7 part 2 (calendar):** Week/Day hour views (`timegrid.ts`, `components/time-grid.tsx`), drag to move (`moveEventAction`, hold on touch), repeating events stored as one row per date (`events.recurrence_rule/recurrence_parent_id/original_starts_at`; `recurrence.ts`, `occurrences.ts`), edit/delete scope one / following / all. See docs/07 § 29.

**Step 8 (rooms & approvals):** `resources` + `event_resources` (`src/modules/calendar/rooms/`: pure `conflicts.ts`, DB `check.ts`, `/calendar/rooms`); clashes warn with "Book anyway"; `events.approval_status` + pure `approval.ts`; `/calendar/approvals`; perms `event.approve` (admin, staff, leader w/ Calendar manage) and `calendar.require_approval` (admin). See docs/07 § 30.

**Step 9 (registrations):** `registrations`, `registration_questions`, `registrants`, `registration_answers`; `src/modules/registrations/` (pure `rules.ts`, `family.ts`, row-lock sign-ups, waitlist promotion); tied to calendar events (Take sign-ups, event-page card, ticket icon); `/registrations`, `/registrations/[id]` (+ `/roster`, `/settings`); perms `registration.view/edit/manage/signup`; email via Resend once `RESEND_API_KEY` is set. See docs/07 § 31.

**Step 10 (sharing):** `calendars.is_public` + `events.hide_from_public`; `src/modules/sharing/` (`public.ts` visibility rules, pure `ics.ts`, `event-image.tsx`); public route group `(public)`: `/events`, `/events/[id]` (+ `/ics`, `/image`), `/feeds/church.ics` + per-calendar feeds; leader Share page `/calendar/events/[id]/share`; perm `calendar.publish` (admin + staff). See docs/07 § 32.

**Step 11 (congregation app):** `/my` (`src/app/my/`, opened at `my.heartcitychurch.net`): tabs Home, Giving (Planning Center giving link via `GIVING_URL`), Media (YouTube sermons, `src/modules/media/`, docs/07 § 34), Events, Serving; profile + family in the account menu; Groups as a card on Home/Events; members are sent here from leader-app addresses (`src/lib/congregation.ts`, `x-hc-path` header from the proxy); `getMyFamily` in `src/modules/congregation/`; shared `EventDetail` / `SignupDetail`; two PWA manifests + icons (`src/lib/pwa.ts`; leaders icon = Deep Water mark on Coral). No new permissions. See docs/07 § 33. **Warm look:** `/my` is always light (`.hc-warm` + `.hc-card` in `globals.css`, shared bits in `src/modules/congregation/components/ui.tsx`); see docs/07 § 35. **Event pictures + Menu:** `events.image_key`, `src/modules/calendar/image-actions.ts` (perm `event.update`), optional (no picture → plain date-block card), full-screen congregation Menu; see docs/07 § 36.

**Groups:** `group_types`, `groups`, `group_members`; `src/modules/groups/` (pure `rules.ts`); join per group (open / ask / closed); leader app `/groups` (+ `/new`, `/types`, `/[id]`, `/[id]/edit`), members app `/my/groups` (+ `/[id]`, group leaders manage there); optional pictures (leader app only); module grant `groups`; perms `group.view/edit/manage/lead/roster/join`. See docs/07 § 37. **Group tabs + settings:** `/groups/[id]` layout with left tabs (Members, Settings, Overview; Events/Resources/Automations/Attendance "Soon"); visibility public/link/private, auto-close, size limit + alert, private member list, structured meeting schedule (`rules.ts` `scheduleText`), location in person/online, `group_tags`; see docs/07 § 38. **Group events:** `group_events`/`group_event_rsvps`/`group_event_attendance` (separate from the church calendar); pure `events-rules.ts`; Events + Attendance tabs; members RSVP at `/my/groups/[id]/events`; daily `/api/cron/group-reminders` (`vercel.json`, needs `CRON_SECRET` + `RESEND_API_KEY`); no new perms; see docs/07 § 39. **Group resources:** `group_resources` (links + files, Everyone / Leaders only); files upload browser → storage via signed PUT (`signUpload`), checked by `headObject` before saving; downloads via `/api/group-resources/[id]` (signed link); `resources-rules.ts`; Resources tab + `/my/groups/[id]/resources`; no new perms; see docs/07 § 41. **Group chat:** `group_messages` + `group_message_reports`; pure `chat-rules.ts` (youth groups = leaders-only posting, parents read along, no DMs) + `chat-access.ts`; new perm `group.chat_oversee` (admin + staff read any chat, audited `group.chat_viewed` ≤ once/30 min); Chat tab + `/my/groups/[id]/chat` (15 s auto-refresh); see docs/07 § 42. **App notifications:** `push_subscriptions` + `group_chat_mutes`; `src/modules/notifications/` (`web-push`, VAPID env vars made at `/admin/notifications`, `public/sw.js`); new chat messages notify members + parents of minors (not author, not muted) via `after()`; perms `notifications.subscribe` (all) / `notifications.setup` (admin); see docs/07 § 43. **Group automations:** tag on join (`groups.join_tag_id`, `person_tags.source_group_id` — only tags a group gave come off; staff w/ `group.edit`+`tags.apply`), welcome (email + push; children → parents) and request alerts to leaders (children counted, never named) (`group.lead`); `src/modules/groups/automations.ts` + pure `automation-rules.ts`; Automations tab + "Welcome & requests" card in `/my/groups/[id]`; no new perms; see docs/07 § 44. **QR join:** `qrcode` lib → `src/modules/groups/qr.ts` (server makes the module grid; browser draws it + PNG poster); leader app QR code tab + `/my/groups/[id]/qr` (`group.lead`); first-time guests without a record type their name and get a Visitor record (`src/modules/people/self-record.ts`, perm `people.create_self` = only while unlinked); see docs/07 § 45.

**Duplicate merge:** `src/modules/people-merge/` (pure `duplicates.ts` finder + `plan.ts` field choices; `merge.ts` moves every person-linked row in one transaction, clashes keep the better row; other record soft-deleted with `people.merged_into_id`); `person_duplicate_dismissals`; `/people/duplicates` (+ `?person=`), `/people/merge?keep=&other=`; profile Merge button; merged profile links redirect; perm `people.merge` (admin + staff); audit `person.merged`. **Any new table with a `person_id` must be added to `merge.ts`.** See docs/07 § 46.

**Volunteer scheduling (part 1):** `src/modules/scheduling/` (pure `rules.ts`: blockouts, warnings, `visibleTeammates`, messages; `queries.ts` board/teams; `notify.ts` scheduled / declined / 2-day reminder in the daily cron); `position_volunteers` (rosters), `blockouts`, `service_plan_assignments.reminder_sent_at`; `/services/teams` (+ `/[id]`), scheduling board on `/services/[id]`, `/my/serving/blockouts`; perms `team.manage` (admin; staff/leader w/ Services manage) and `blockout.edit` (own; admin + staff any); schedulers = `serviceplan.assign`; children never shown to volunteers or leaders. See docs/07 § 47. **Part 2:** per-team "can't serve" setting `ministries.decline_mode` (leader / replacement / open_to_team / auto) + `signups_on`; `coverage.ts` (`handleDecline` after every decline, `openSpotsFor`, `replacementChoices`); `/my/serving/[id]/decline`, `/my/serving/open`, `/services/schedule` matrix; perm `assignment.claim`; self-service is adults only. See docs/07 § 48.

**Members Home redesign + prayer (§ 49):** `/my` follows the phone's light/dark setting (dark tokens for `.hc-warm` under `prefers-color-scheme`; `dark:` variant works inside `/my`; `text-hc-accent` for teal text); bottom bar Home · Groups · Serving · Giving; Home = Watch / Invite / Prayer pills, latest message, events + sign-ups, past sermons. `prayer_requests` + `src/modules/prayer/`; `/my/prayer`, staff `/prayer` + Home card; perms `prayer.submit` (all) / `prayer.manage` (admin + staff); staff alerts never include the request text. Round 2: white (light) / black (dark) backgrounds, title "my.heartcitychurch", `congregation-header.tsx` (Menu left, bell + initials right → `/my/notifications`, `countMyAlerts`), church-wide prayer chat `groups.everyone` (seeded `church-prayer`; adults with a record only; `listChurchChats`, `isAdultWithRecord`). See docs/07 § 49. **Round 3 (§ 50):** `/my/invite` (+ `/card` QR), `/my/check-in` (coming soon), Home quick links from `src/lib/church-links.ts` (`CONNECT_CARD_URL`, `PLAN_VISIT_URL`, `MERCH_URL`, `FACILITY_RENTAL_URL`; merch/rental hidden until set); prayer group is now join-to-take-part (`_joinChurchChat`, members only read/post/get alerts; no-record users type their name); HC mark Home tab + `.hc-glass` bar. **Prayer partners (§ 51):** module grant `prayer` (leader/volunteer); perm `prayer.read` = read inbox + mark prayed (staff + partners), `prayer.manage` = archive; partners get request alerts. **Facility requests (§ 52):** public `/rent` form (no sign-in; trap field + per-email/hourly limits) → `facility_requests`; reviewers (`facility.review` = event approvers) at `/calendar/requests` approve → `_createEvent` (private by default, rooms checked) or decline; emails via Resend. Merch bubble → heartcitychurch.printify.me. **Layout fixes (§ 53):** global form CSS in `globals.css` (fieldset min-width 0, floated legends, grid children min-width 0, Safari date/time inputs); `src/modules/media/thumbnail.ts` picks the sharpest YouTube picture; Events tab is events only; Groups tab = Your groups, then Find a group. **Leader Groups table layout (§ 54):** `/groups` table + type filter/search + ⚙ menu; group header Actions menu; Members tab = `RosterTable`; `src/components/menu.tsx` (+ `menu-item.ts`). **Guest sign-ups (§ 55):** signed-out `/my/signups/<id>` → `/signup/<id>`, `/my/groups/<id>` → `/join/<id>` (Log in or Continue as guest); `src/modules/guests/` makes/reuses a Visitor record (`people.created_via='guest'`, 18+ only, spam limits); `registrants.signed_up_by_user_id` optional; guests only for public events / public-or-link groups (joins are requests); members-app group page shows non-members only picture, title, schedule, place, description + Join.

**Registrations part 1 (§ 56):** `registration_selection_types` (price, spots, leaders-only; per-type waitlist), `registration_submissions` (numbered from #1001, contact, registration-scope answers), `registration_questions.scope` (attendee / registration), `registrants.price_cents` saved at sign-up (payments tracked by hand in part 2), `registrations.confirmation_message`; members/guest event page + step-by-step `RegisterFlow` (`/my/signups/[id]/register`, `/signup/[id]/register`); leader `/registrations` table, tabs (Registrations / Configuration; Payments, Assignments, Automations "Soon"), `/registrations/[id]/submissions/[sid]`, Configuration left menu; no new perms. See docs/07 § 56.

**Registrations part 2 (§ 57):** payments tracked by hand (no card processor): `registration_add_ons` + `registrant_add_ons` (price snapshot, limits), `registration_discounts` (amount/percent, optional code, uses, last day), `registration_adjustments` (discounts + scholarships per registration), `registration_payments` (payments/refunds, void not delete); scholarship requests + payment instructions; pure `ledger.ts` (waitlisted not charged); Payments tab + registration-page Payments section; new perm `registration.payments` (admin, staff, leader w/ Registrations edit). See docs/07 § 57.

**Registrations part 3 (§ 58):** assignments (`registration_assignment_types/options`, `registrant_assignments`; Assignments tab, limits row-locked), forms/waivers (`registration_agreements` + `registration_agreement_signatures` keeping the exact words; Forms step before Review), reminders (`registration_reminders`, daily cron), automations (tag on confirm via `person_tags.source_registration_id`, staff alert emails — children counted never named), Check-in tab (`registrants.checked_in_at`), Email everyone (`registration_messages`, 3/hour) and CSV download (children hidden, money only with payments); code in `extras-*.ts` + `automations.ts`; no new perms. **Registrations complete.** See docs/07 § 58.

**Services part 1 (§ 59):** `service_types` (seeded Sunday Service; perm `servicetype.manage`), templates (`plan_templates` + items + needs; `serviceplan.update`), `service_plan_needs` (no row = 1), several people per position (`service_plan_assignments` unique on plan + position + person; `replaceId` swaps a declined spot), item kinds `header`/`media`, `service_plans.service_type_id/series_title`; Plans home `/services` (month calendar + types), `/services/types/[id]`, `/services/templates/[id]`, `/services/new?type=`, plan page Order/Teams tabs, `/services/[id]/print`; pure `plan-rules.ts`. Parts 2 (teams per type, matrix fill) and 3 (members sign up / frequency) next. See docs/07 § 59.

**Services part 2 (§ 60):** `service_type_teams` (type's Teams tab; none ticked = every team; filters plans, templates, matrix), `serving_preferences.max_per_month` (team page "How often"; warns + caps fill), matrix `/services/schedule` (`?type=&month=&plan=`, tap a box to schedule), `/services/schedule/fill` preview → `_fillOpenSpots` (re-checked under plan locks, adults only); pure `scheduling/fill.ts`, `matrix-params.ts`, `matrix.ts`; no new perms. See docs/07 § 60.

**Services part 3 (§ 61):** `serve_requests` + `ministries.accepts_requests`; members ask to join a team at `/my/serving/join` (adults only, ≤ 5 waiting), schedulers approve at `/services/teams/requests` (approve → roster); `/my/serving/preferences` (own how often); Accept all on Serving; `requests-actions.ts`, `requests-queries.ts`, pure `request-rules.ts`; new perm `serve.self`. **Services complete.** See docs/07 § 61.

**Services part 4 (§ 62):** `sermon_series` library (`/services/series`, art via storage, title, archive) + `service_plans.series_id/topic` (renaming syncs `series_title`); add a series to many weeks at once; series art/topic on Services home, plan page ("Series & topic" card), New plan and a matrix row; Matrix / Manage teams / Series buttons; matrix defaults to previous 1 / next 4 plans (`?prev=&next=`, `plansAroundNow`); `series-*.ts`; no new perms. See docs/07 § 62.

**Services part 5 (§ 63):** team page tabs People / Leaders / Settings; `team_leaders` (adults; schedule their own team from the members app); team options on `ministries` (`auto_confirm`, `reply_to` schedulers/leaders, `notify_on_accept`, `gap_alert_days` → daily `runGapAlerts` + `team_gap_alerts`, `viewer_access` full_plan/team_only); members Serving tabs My schedule · Join a team · My team (`/my/serving/team` grid + `/my/serving/team/[planId]`, roster adults only, children shown as "Youth volunteer"); `team-rules.ts`, `team-actions.ts`, `team-queries.ts`, `assignments/core.ts`; new perm `team.lead`. See docs/07 § 63.

**Serve teams layout (§ 66):** `/services/teams` = Planning Center-style table (Name, Leaders, Members, Positions, Last scheduled, Created; Actions + Add team); team page = Members tab with left menu (All team members, Team leaders, each position + count, Add position) and a people table (`?view=leaders|<positionId>`, `?sort=last`; preferences tap-to-change), Settings tab; `team-format.ts`; no new perms. See docs/07 § 66.

**Forms part 1 (§ 64):** `forms`, `form_fields`, `form_submissions` (answers JSON with the question's words); `src/modules/forms/` (pure `rules.ts` checks/templates); leader `/people/forms` (+ `/[id]` builder, `/[id]/responses`, `/[id]/responses/[sid]`), public `/forms/[id]` (signed-out adults with name+email+18+ box → Visitor record; trap field + limits); form tag; staff alerts name only; perms `forms.manage` / `forms.submissions` (admin + staff); audit `form.submission_viewed`. Parts 2 (workflows) and 3 (birthday emails, email lists) next. See docs/07 § 64.

**Forms part 2 (§ 65):** workflows: `workflows`, `workflow_steps` (task / email, due days, assignee), `workflow_cards` (one active per person per workflow), `workflow_activities`; `src/modules/workflows/` (pure `rules.ts`, `engine.ts` add/advance/move + `runWorkflowEmails` in the daily cron, locked per card); `/people/workflows` (+ `/[id]` board, `/[id]/settings`, `/cards/[cardId]`), Tasks tab `/tasks`, Home "My tasks", profile card, form → workflow (`forms.workflow_id`); 6-week guest welcome template; children: staff-only cards, never emailed; perms `workflow.manage` (admin + staff) / `workflow.work` (+ leaders w/ People edit). See docs/07 § 65.

**Forms part 3 (§ 67):** church emails from `src/modules/church-email/`: email a saved list (`/people/email/new?list=`, batches of 100 via `sendEmailBatch`, 3/hour, ≤2,000, one per shared address), birthday/anniversary emails (`greetings` off until on, `greeting_sends` once/year, daily cron `runGreetings`), "stop these emails" link `/email-settings/<people.email_token>` → `people.email_opt_out_at`; children never emailed; tables `greetings`, `greeting_sends`, `list_emails`, `list_email_recipients` (in `merge.ts`); perms `email.send` / `email.greetings` (admin + staff). **Forms and follow-up complete.** See docs/07 § 67.

**Check-ins part 1 (§ 68):** attendance + headcounts. `checkin_events` (follow a service type's plans, a calendar event, or dates by hand), `attendance_categories` (group, age group, color 1–8), `checkin_sessions`, `headcounts`, `checkin_counter_teams` (e.g. Ushers); seeded Sunday Morning + Heart City Youth + Ushers team; `src/modules/attendance/` (pure `report.ts`, `sessions.ts`); leader `/checkins` + `/attendance` (two tabs; chart, table, CSV, print), plan page Attendance card, members `/my/serving/headcounts`; module grant `checkins`; perms `attendance.view/count/manage`. Kids check-in (stations, labels, allergies, pre-check) is parts 2–4. See docs/07 § 68.

**Check-ins part 2 (§ 69):** kids check-in station at `/station` (full screen, iPad): `checkin_rooms` (age months / grade ranges, Texas grade from birthday; seeded Nursery, Preschool through K, Elementary 1st–5th) + `checkins` (one per child per session, shared 4-char security code per family, pick-up by code); rooms feed headcount groups (`headcounts.from_checkins`, not typed over); tags via AirPrint for now; new family → Visitor records; perm `checkin.run` (admin, staff, leader/volunteer w/ Check-ins edit); `checkin-rules.ts`, `checkin.ts`, `checkin-actions.ts`. See docs/07 § 69. **Part 4 (§ 70):** parents pre-check kids at `/my/check-in` (36 h before → 1 h after start); `checkins.pending/prechecked_at/prechecked_by_user_id` — pending rows aren't counted, tagged or picked up until the desk confirms; `precheck.ts`; perm `checkin.precheck` (household grown-ups, scoped). **§ 71:** `service_plans.checkins_on` (default on; New plan box + plan page Check-ins card, `serviceplan.update`) — off plans drop out of headcounts, station and pre-check; ushers only count planned services (no dates by hand, `canCountAnyDate`); `/attendance` shows the bar chart first (tap a bar for that week's colored breakdown), table folded away. **§ 72:** `/attendance` = date drop-down (`range-select.tsx`; 7d/30d/this month…custom) + Day/Week/Month/Year, filters on the left (events, headcount groups `groups=`, colors); `/checkins` = big tiles + simple event cards; event page tabs Dates / Settings / Kids station. **§ 73:** Check-ins tiles Check kids in / Enter headcounts / Stations / Labels / People; `checkin_stations` (`/checkins/stations`, Launch → `hc-station` cookie → tag size), `checkin_labels` (`/checkins/labels`, `label-rules.ts`, `components/tag.tsx`), `/checkins/people` (`people-report.ts`, admin + staff); allergies `person_medical` + `src/modules/medical/` (perms `medical.read/edit`: admin, staff, own household grown-ups; station sees only the family being checked in; audited).

**Bigger Home cards (§ 74):** `DashboardCard` tall cards, big titles/text, View more at the bottom; `PersonGrid`/`PersonRow` (initials badges); 1 / 2 / 3 columns (phone / iPad / wide).

**Full width + big tabs + People overview (§ 75):** leader pages fill the screen (no `max-w` page wrappers); `BackLink` (`src/components/back-link.tsx`, round 48 px back button) everywhere; big tabs via `src/components/big-tabs.ts` + `section-tabs.tsx`; People layout tabs (Overview · People · Lists · Workflows · Forms · More); `/people/overview` charts (ages by gender, membership donut) + recent profiles, my workflow cards, duplicates (`src/modules/people/overview*.ts`). No new perms.

**Big buttons (§ 76):** `Button` sizes are big pills (44 px default); `Input`/selects 44 px; `menuButton` for menu triggers; `pillLink` for action links — never small "text →" links.

**Top section bar (§ 77):** leader top bar has `SectionBar` (Calendar · People · Services · Groups · Check-ins · Registrations · Settings, by `allowedModules`); bottom bar has no Browse; Home has no quick links.

**Calendar arrows (§ 78):** Today · ‹ · › sit before the month title so they never move.

**Registrations alone + Connections (§ 79):** `registrations.event_id` optional + own name/description/location/dates/`show_in_app`/`guests_allowed` (`info.ts` `regInfo`, `when.ts`); `/registrations/new`; `src/modules/connections/` ties calendar event ↔ registration ↔ check-in ↔ service plan (Connections tab/section on each); event form Registration choice; deleting an event keeps its registration; no new perms.

**Delete + archive registrations (§ 80):** `/registrations/[id]/delete` (Archive offered first); `registrations.archived_at` (archiving closes sign-ups, hides from lists/members/pickers); Show → Archived list; banner with Bring back; `_archiveRegistration` (`registration.manage`); no new perms.

**Add many plans (§ 81):** `/services/new` How many (1–52), one a week (no "How often" choice), same template for all; pure `planDates`; `_newPlans` skips a date with a plan of that type at the same time; no new perms.

**Serving tiles + team icons (§ 88):** `/my/serving` has three big tiles (Join a team · My schedule · Leaders, locked unless `leaderTeams`). Join a team shows team cards with an icon or logo and Ask to join; requests alert the team's leaders. My schedule has a coral open-shifts banner, a timeline and day-off chips. Leaders shows week cards (`lead-weeks.ts`) or the full grid, plus a Team view (accept requests, name search to add adults, remove) using scoped `team.lead`. `ministries.icon/color/icon_image_key` are set in team Settings → How this team looks (`team-look.ts`, `look-actions.ts`, `TeamBadge`). No new perms.

**Groups page (§ 89):** `/my/groups` = My groups swipe cards (update / next meeting chip, last message) + Join a group picture cards two across (`member-cards.tsx`); group page is one scroll (hero, coral leader update, chat preview + box, resources, about, …); leader updates `groups.update_text/update_posted_at/update_until/update_by_user_id`, `update-actions.ts` (scoped `group.lead`, also posted to chat → alerts), `update-rules.ts`, `highlight-queries.ts`; no new perms.

**Home "This Sunday" (§ 90):** members Home = Sunday card (next plan, countdown, series week; Watch live · Serve · Check kids in; optional photo / silent video from `home_hero`, set at `/admin/home`, perm `home.manage` admin only, video ≤ 30 MB via signed upload + `headObject` check) → Your week (`getMyWeek`: serving with Accept, groups, sign-ups) → quick links (+ Invite) → Featured → prayer group → Latest message (See all); Past sermons removed. `congregation/home-{rules,queries,actions}.ts`.

**Hidden serve teams (§ 107):** `ministries.show_in_app` (team Settings → Show this team in the members app; off = not in Join a team, asks refused, members on it still see it); "Let people ask to join" is separate (off = shown with "Talk to a leader to join"); Join cards fold name boxes behind the button; no new perms.

**Private / Link only / Public (§ 108):** one control (`src/components/visibility-choice.tsx`) for events (`events.visibility`; new events follow the calendar; Public on a non-public calendar needs `calendar.publish`; leaders preview Private at `/my/events/<id>`), registrations (draft / not listed / listed via `regVisibility`; leaders test-sign-up while Private; `_setRegistrationVisibility`), forms (Private / Link only; staff test), groups and serve teams; no new perms.

**News & pages + page views (§§ 109–110):** no Giving or Publishing tiles; `church_pages` + `src/modules/pages/` (leader `/announcements`, members `/my/news` + Home News, website `/news/<slug>`; Private / Link only / Public; perm `pages.manage`); `page_view_days` + `app_visit_days` counted by `ViewBeacon` → `recordViewAction` (daily counts only), report `/announcements/views` (perm `views.read`); both admin + staff.

**Invite links + QR (§ 111):** `invite_links` short links `/i/<code>` (`src/modules/invites/`: `getInvite`, `openInvite`, `InviteCard` / `InviteSection` / `InviteButton`); Invite tab/section on groups, registrations, events (Invite & share), plans, serve teams, forms, News; members "Invite a friend" sheets + Home Sunday "Invite"; public "Join us Sunday" `/sunday/[planId]`; Private things show why instead of a code; no new perms.

**Group event connections (§ 112):** a group event can go on the church calendar (`group_events.calendar_event_id`, kept in step both ways via `groups/event-links.ts`), get a registration (`registrations.group_event_id`) and a check-in (`checkin_events.group_event_id`) from its Connections section; Invite card (kind `groupevent`) for Public / Link only groups — outsiders RSVP, guests at `/group-events/<id>` (place shown only after answering); no new perms.

**Connections + connect once + drag order (§ 113):** Connections = Planning Center-style card grid (Calendar · Registrations · Services · Check-ins · Groups) with one "Connect …" button each (`ConnectMenu`); a connected registration is never offered again and can't be moved by connecting it elsewhere; registrations get a Services card (`_makePlanForRegistration`, `plansWithoutRegistration`); featured events fall back to the registration's picture; plan items drag to reorder (`_movePlanItem`, `sortable-order.tsx`, arrows kept); no new perms.

**Registrations extras (§ 114):** Set up = 6 steps + More options (`/configuration/more`); question kinds checkboxes/long_text/number/date/phone/email/address (`answerProblem`, `answerText`); ticket-type age/grade limits (`options-rules.ts`); leader approval (`registrations.requires_approval`, `registration_submissions.awaiting_approval_since/approved_at/declined_at`, queue on the Registrations tab); QR tickets (`registration_submissions.ticket_code`, `/t/<code>`, `tickets.ts`); no card payments (declined); no new perms.

**Send a message + chat extras (§ 115):** News → Messages (`/announcements/messages`, perm `messages.send` admin + staff): title + message + optional attachment (page/event/sign-up/sermon) to everyone / a list / a group / a serve team / a registration; app notification and/or email; now or scheduled (daily cron + `kickDueMessages` in layouts); reached + % opened (counts only); children never, their grown-ups for groups; `src/modules/messages/`, tables `church_messages` + `church_message_recipients` (in `merge.ts`), members `/my/messages/[id]`, email link `/m/[rid]`. Group chat: reactions, polls, photos (`group_messages.image_key`, signed upload + check), Prayer tab (`group_prayer_requests`); `chat-extras-actions.ts`; chat rules unchanged (`ChatAccess.react` lets youth students react/vote).

**Sermons page (§ 116):** `sermons` table filled from YouTube by `syncSermons` (`src/modules/media/sync.ts`; morning cron + any visit, ≤ every 10 min) — livestreams, Shorts and second uploads kept out; series matched/added to the Services series library; members `/my/media` = Option A (newest big, Continue watching via `sermon_progress` + YouTube player API, Series, Topics, Recently added, search, series/topic pages; newest N series via `media_settings.series_shown`); leader `/services/sermons` (+ `/[id]` edit series, part, speaker, passage, topics, show/hide; `serviceplan.update`); new perm `media.watch` (all). See docs/07 § 116.

**Sermons = videos only (§ 142):** sync reads YouTube's regular-videos list (`UULF…`) and drops anything on the livestream list (`UULV…`), also flipping old rows to `livestream`; leader list hides livestreams/Shorts.

**Gender choices (§ 143):** pickers offer Male / Female only (`GENDER_CHOICES`); old `unspecified` rows show "Not given".

**Group leaders in /my (§ 145):** no settings form / automations / session ticking in the members app (`_updateGroupAsLeader`, `_setGroupSessions` need `group.edit`); leaders keep updates, chat, resources, events, requests, roster; no join box once you're in.

**Schedule notices + team search (§§ 146–147):** scheduling in the leader app sends nothing (`service_plan_assignments.notified_at` null = "Not sent", hidden from volunteers); matrix **Send (N)** → `/services/schedule/send` (not sent + not answered, optional note) and a mail button per person (`scheduling/notices.ts`, `notice-actions.ts`; `serviceplan.assign` or own team); members-app team leaders, replacements, auto-asks and Remind waiting still send at once. Serve team pages add people / leaders with a type-a-name search (`searchPeopleForTeam`). No new perms.

**Leaders page + Sunday blockouts (§§ 149–150):** members Serving → Leaders drops the top "Positions, settings…" card for a bottom **Team settings** row (leader app); Team tab puts Asking to join / Add someone side by side and groups the roster Leaders → each position (`getLeadTeam.leaders/byPosition`); Dates I can't serve = month drop-down → tap Sundays (`_addBlockoutDays`, `sunday-picker.tsx`), range form folded away; § 151 Leaders Schedule **Needed** button → − N + per position per week (`_stepPlanNeed`); § 152 grid "N open ▾" → tap a name to schedule in place (`getLeadMatrix.roster/away/busy`); § 154 leader app says **Scheduler** not Matrix, Services header button = **Plans**; § 155 Send counts only not-sent spots; § 156 coloured answers (white not sent / sunshine waiting / teal yes / coral no, `status-look.ts`), Scheduler **Needed** button, Responses card + **Nudge** (`_nudgeAssignments`, once a day) under both grids; § 157 open spots sand (not teal), members Team tab = left menu (All / Leaders / Asking / positions, `?pos=`) + list; § 153 Leaders schedule is grid only, picks wait for **Send (N)** → `/my/serving/team/send` (`listNoticeTargets`/`_sendScheduleNotices` optional `teamId`); no new perms.

**Prayer group always there (§ 159):** `ensureChurchPrayerGroup()` (in `listChurchChats`) restores/makes `church-prayer`; it can't be deleted.

**Production (§ 162):** Present is back (`PRESENT_IN_LEADER_APP = true`) as the **Production** section `/production` = Lighting half + Presentation half (`/slides` titled Presentation). Lighting: `/production/lighting` console (Web Serial → USB DMX box: Enttec Pro or Open DMX; looks fade, master, blackout, per-light slider + colour) and `/production/lighting/setup` (fixtures + addresses, clash check); `present_settings.lighting` JSON; `present/lighting.ts` (pure), `components/dmx.ts`, `lighting-db.ts`; `present.view` runs, `present.edit` saves; no new perms.

**HC Lights (§ 163):** `/lights` = the church's own simple lighting program (own full-screen layout; `present.view` runs, `present.edit` sets up): room picture as the main screen (`components/lights/room-map.tsx`, group chips, tap a light), light card (colours, brightness, Solid/Fade/Pulse/Strobe/Chase + speed), drag-to-aim picture for moving lights (`aim-pad.tsx`; Together / Fan out / Mirror; saved spots `present_settings.lighting.spots` via `_saveLightSpots`), bottom Blackout · looks · Haze · House · GO, plans + order of service on the left (`getLightPlanItems`), Edit layout + "Start with the Heart City room"; pure additions in `present/lighting.ts` (kinds `mover`/`haze`, `Fixture.x/y`, `effectFactor`, `liveLevels`, `moveAims`, `aimOf`); no schema change, no new perms.

**Events page (§ 161):** members `/my/events` = featured event card on top → You're going → Sign up now → full-month church calendar with event names in each day (`month-cal.ts` `planMonth`, `MonthCalendar`, `?month=`); Week strip / dots calendar removed; no new perms.

**Prayer board (§ 160):** Heart City Prayer is a message board, not a group: members `/my/prayer/board` (share box, newest first, big 🙏 I'm praying → `notifyPraying` alert to the author, no text), adults take part without joining, joining = alerts (`_setPrayerAlerts`); hidden from the Groups tab and the leader `/groups` table; leader settings `/groups/prayer` (`group.manage`); old group addresses redirect; `src/modules/groups/prayer-board*.ts`; no new perms.

**Icons (§ 158):** leader People = `CircleUserRound`, Groups = `Users`, Kids = `KidsIcon` ("KIDS" word, `brand/tab-icons.tsx`).

**Side menu + launchpad (§ 117):** leader app navigation = side menu on iPad/computer (`side-nav.tsx`, folds to icons; cookie `hc-nav`), phone bar Home · 3 sections · More with Choose your bar (`phone-bar.tsx`, cookie `hc-bar`, pure `nav-rules.ts`), coral waiting counts (`section-badges.ts`), Home Jump to tiles (`launchpad.tsx`); top-bar section buttons and the floating bar are gone; no new perms.

**Set up your profile (§ 118):** accounts with no person record get `/my/start` (name + 18+ box → `_setUpMyProfile` = Visitor record linked to the account, blank account name filled); `NoRecordNotice` replaces "ask the office" dead ends; members Home card + leader Home banner while unlinked; perm `people.create_self`; no new tables.

**Families build their own household (§ 119):** self-made records get their own household (head); `/my/family` Add a child + Invite a grown-up (`household_invites`, single-use 14-day link/QR → `/my/family/join/<code>`; joiners with no record are tied to the household's unlinked same-name adult or get a Visitor record there); kids follow only if no grown-up is left; optional staff OK (`family_settings`, `household_requests`, `/people/family-requests`); `src/modules/households/family-{rules,self,self-queries,self-actions}.ts`; perms `household.start/join` (has a record), `household.requests` (admin + staff).

**Add spouse + Edit my info fix (§ 120):** members-app Edit my info uses `updateMyInfoFormAction` (`_updatePerson` `ownOnly`, errors back as `?error=`); `/my/family/add-spouse` asks "has an account?" → name search of grown-ups with accounts (first name + last initial, 3+ letters, 30/hour, `family_searches`; `family-find.ts`, perm `household.find`) → request (`household_invites.invited_person_id`) they Accept on their Family page; no → invite link/QR.

**Households only when shared (§ 121):** no household is made with a new record (only on adding a child/grown-up or joining); migration closed one-person households; leader `/households/[id]` can **Move here** someone from another household (`moveIntoHousehold`); Merge duplicates button on the People list (not profiles); Staff membership status.

**Leader look C (§ 122):** light pages by default (`hc-theme=dark` opts into dark), side menu always Deep Water (`side-nav.tsx` carries `dark`), no HC watermark behind pages (`.hc-app-bg` plain; pattern only on sign-in), Home welcome card solid teal.

**Page header + colours (§ 123):** every leader page uses `PageHeader` (`src/components/page-header.tsx`: back, title + description left, buttons right; `PAGE_TITLE` for picture headers); teal = go, coral = needs you, sunshine = heads-up; section chips one calm teal (`SECTION_CHIP`).

**Workflow automations (§ 124):** `workflow_triggers` + `workflow_cards.source_trigger_id`; workflow Settings → Start automatically (new self-made profile, child's first check-in → one family grown-up, tag given, group joined, serve team joined); `src/modules/workflows/{triggers,trigger-rules}.ts` (`fireLater` after the response, each person added once per workflow); tags always given via `tags/add.ts` `addTagToPeople`, rosters via `scheduling/roster-add.ts` `addToRoster`; perm `workflow.manage`; no new perms.

**Heart City Present step 1 (§ 125):** our own slides app. Leader app: plan **Slides** tab (`/services/[id]/slides`, `present_items`: song order this week, ESV/NIV verses, words, backdrop, band note, hide), `/slides/songs` (`songs.lyrics` with `[Verse 1]` parts + `songs.sequence`), `/slides/backdrops` (`present_backdrops` pictures / MP4 loops ≤ 50 MB, signed upload + `headObject`; item → service → church default). Present app `/present` (own dark layout; `present.*` host → `/present`): operator + projector + back-wall windows synced by `BroadcastChannel` (works offline). `src/modules/present/` (pure `slides.ts`, `deck.ts`, `frame.ts`). Module grant `present`; perms `present.view` (viewer) / `present.edit` (editor); admin + staff both.

**Present step 2 (§ 126):** media library `/slides/media` (`present_media_folders`: Announcements / Graphics / Videos / Backdrops + own folders; `present_backdrops.folder_id`), announcements loop `/slides/media/announcements` (`present_announcements`, last day, `present_settings.announce_seconds`), Slides tab "What shows" (`present_items.media_id/announcements`); Present app Service/Library tabs, Ready → Show (Enter), video controls (pause, jump, time left, volume, at-the-end), Clear video/Stop loop (Esc), Lobby window; `library-rules.ts`, `folders.ts`; `PRESENT_MAX_UPLOAD_MB` optional; no new perms.

**Present step 3 (§ 127):** operator Tools tab (countdown, sermon timer, message bar + kids-station **Call parent** by security code only, props folder + corner logo), Clear all, slide looks (`/slides/looks`, `present_settings.themes`), CCLI licence + report (`/slides/songs/report`), Paste from SongSelect, sermon notes (`present_items.sermon`, ESV fill via `ESV_API_KEY`), **Preach** on the iPad (`/present/[planId]/preach`: notes + live screen, Apple Pencil marks in `present_annotations`) and phone **Remote**; cross-device link via `present_live` / `present_commands` polled with server actions (`live.ts`, `live-actions.ts`); Livestream words window (green); Get ready for Sunday (Cache API). No new perms.

**Present section + one window (§ 128):** Present is its own leader section at `/slides` (songs, media, looks, CCLI, plan slides `/slides/plans/[id]`; old `/services/...` addresses redirect; plan page has a Slides button). Operator `/present/[planId]` = whole service in one scroll with coloured song parts (`parts.ts`; keys V C P B T I E, 1–9), service order + Add + quick Bible on the left, previews + Take down (F1–F6) + tools on the right, media strip at the bottom, Simple view; Edit in place (`item-editor.tsx`, `editor-actions.ts`; `present.edit`, add/move = `serviceplan.edit_order`); auto-advance `present_items.advance_seconds`. No new perms.

**Next four + quick show (§ 129):** Present home and `/present` list the next 4 services with Show all (`comingUp` in `present/quick.ts`); always-there **Quick show** at `/present/quick` (no plan: media, tools, typed words, ESV look-up; no Preach/Remote link), renamed via `present_settings.quick_title` (`_setQuickTitle`, `present.edit`); no new perms.

**This-computer media (§ 130):** operator media strip **This computer** tab reads a folder on the Sunday Mac (Chrome/Edge File System Access, handle in IndexedDB, files via `blob:` links, nothing uploaded); `present/local-folder.ts` (pure) + `components/local-folder.ts` (`useLocalFolder`); no DB change, no new perms.

**Present hidden (§ 131, undone in § 162):** `PRESENT_IN_LEADER_APP = false` in `src/lib/features.ts` hides Present from the leader app (menus, tiles, Slides buttons); `/present` and `/slides` still work by address; flip to true to bring it back.

**Present Show mode (§ 132):** operator Show / Edit switch; Show buttons (`present_settings.macros`, `macros.ts`, `/slides/buttons`); named screens + screen setups (`present_settings.screens`, `screens.ts` `frameForScreen`, `/slides/screens`); stage layouts Singers / Band / Pastor + message to the stage; `present.edit` saves; no new perms.

**Present tracks link (§ 133):** multitracks computer (Playback) → MIDI → slides follow, in Chrome/Edge via Web MIDI; `present_settings.midi`, pure `midi.ts` (cue list or slide numbers, program change = song N), `components/midi.ts` `useMidi`, operator Tracks menu, `/slides/tracks` (Listen + Learn); no new perms.

**Faster taps (§ 134):** `NavProgress` bar on every in-app link tap (both apps), `staleTimes.dynamic` 30 s, calendar month day box is fully tappable.

**Forms v2 + blank workflows (§ 135):** forms and workflows start blank (form = locked first/last/email); full-page builder `forms/components/form-builder.tsx` with Add a field (Profile / Workflow questions / Basic), drag order, Required, "Only show this when…" (`form_fields.show_if`); workflow questions (`form_fields.workflow_map`, answer → workflow, once each); form tabs Submissions (table, columns, dates, CSV) · Fields · Automations · Settings; forms + workflows lists are tables; profile fields fill blanks only (never children); no new perms.

**Calendar share graphic (§ 136):** `/calendar/share` = one Facebook post image (1080 × 1350) with every approved, non-Private event (bars for multi-day, chips for timed, "+N more"), logo, no headline/verse; pure `calendar/share/month-plan.ts`; Story/Slide formats removed.

**Profile permissions (§ 137):** admins set Account type + a level per area on `/people/[id]/permissions` (`access-rules.ts`, `_setPersonAccess`, perm `user.role_change`); staff/admin = everything; members given an area become leaders; no account yet → pending invite with `invites.grants`, applied at first sign-in; never children. Calendar share now includes Private events unless "Leave out Private" is ticked.

**Printer or stickers (§ 138):** per check-in event `checkin_events.checkin_style` (printer / stickers; event Settings → How kids check in, `attendance.manage`); stickers = 4-digit number + QR to `/k/<n>` → parent picks the child → checked in now, number = pick-up code (`checkins.sticker_code`, `checkin.precheck` scoped, 90 min either side); station takes Sticker # per child; `/checkins/stickers` vendor CSV + test sheet; `attendance/sticker*.ts`; no new perms.

**Kids lessons + prayer choice (§ 139):** members `/my/prayer` = Private prayer request or the prayer group; leader **Kids** section `/kids` (one lesson per week Sunday–Saturday: big idea, memory verse, notes, files/links/YouTube; Ready shows on its Sunday) → members `/my/kids` (This week + earlier weeks); `kids_weeks` + `kids_week_items`, files via `/api/kids-files/[id]`; area `kids` (Viewer/Editor); perms `kids.read` (all) / `kids.manage` (admin, staff, Kids editors). See docs/07 § 139.

**App Store prep (§ 140):** members Profile → **Delete my account** (`/my/profile/delete`; `src/modules/account/`: wipes the `users` row to "Former member" + placeholder email, deletes the Supabase sign-in from `auth.users`, push subs / prayer requests / progress; church record kept unless ticked; perm `account.delete`, not admin/staff); public `/privacy`, `/support`, `/account-deleted`; Giving opens the browser inside the phone app (`src/lib/native-app.ts`, user-agent `HeartCityApp/`).

**Group sessions (§ 141):** church-wide terms (`group_sessions`; `/groups/sessions`, "Add all four" 2027 dates; perm `group.manage`); groups tick sessions (`group_session_groups`, `group.lead`); members "Keep my spot" before each session (`group_session_spots`, `group.join` self + children; daily `runGroupSessions` asks, reminds a week before, and on day one moves non-answerers to `group_past_members` — chat/resources stay; joining again clears it; leaders "Invite them back"); session strip both apps, Find a group chips, "Add session meetings"; Choose groups per session (`/groups/sessions/[id]`); Put on the church calendar (own "Group Sessions" calendar: begin/end days + every meeting, `session-calendar.ts`); `groups/session-rules.ts`, `sessions.ts`, `session-actions.ts`, `components/session-ui.tsx`; no new perms.

**Home picture focus (§ 106):** Home photo upload keeps the whole picture; `home_hero.focus_x/focus_y` = spot kept in view (card `object-position`); Settings → Home picture → Choose what shows (tap/drag + phone and computer previews); `_setHomeFocus` (`home.manage`); no new perms.

**One-tap joins (§ 91):** no "Manage in the leader app" button in `/my/groups/[id]`; `MyNameFields` (account name folded away) for join forms when there's no record; serve teams: one-spot Ask to join is one tap, no-record users ask via `_requestToServeAsNewPerson`; Leaders tile is a locked non-link for non-leaders.

**Household picker (§ 92):** `HouseholdPicker` (`congregation/components/household-picker.tsx`) for group joins and serve-team requests (`_requestToServe` optional `personId`, household grown-ups only, adults only); events attendee step + `/my/family/add-child?back=`.

**Services Overview (§ 93):** `/services` opens on "This Sunday first" (`services-overview.tsx`, `overview-queries.ts` via the schedule matrix, pure `overview-rules.ts`): teal next-service card + spots ring, order preview, open spots (Find someone / Fill all), Remind waiting (`_remindWaiting`, `serviceplan.assign`, once a day via `service_plan_assignments.nudged_at`), Coming up bars; old Plans home at `/services?view=plans`.

**Matrix, Serve teams, Plan page (§ 94):** Option A look — matrix 4 weeks / 8 weeks / Month (default next 4 plans), week cards with fill bars, team colour dots, pill cells; Serve teams = cards with next-service fill + join-request banner; plan page = teal header, tabs Order · Team · Connections, Order tab is plan-only (series week N of M, totals, times, notes, check-ins); `series-weeks.ts`; no new perms.

**Services access levels (§ 95):** no access → team member (members app) → team leader (own team in both apps: schedule, positions, settings; member-role leaders may open `/services/*`; queries scoped by `AppUser.ledTeamIds`; `scheduling/team-access.ts` `requireTeamAccess` needs real leadership) → staff (all Services, no ticks). New perm `serviceplan.edit_order` (staff + leaders of teams with `ministries.edits_plans`, e.g. Worship). Services ticks remain an extra.

**Services access by hand (§ 96):** access follows rosters + team leaders automatically (computed per request); admins can override per account at `/admin/users/[id]/services` (`users.services_access` auto/none/member/full, applied in `can()` via `SERVICES_PERMISSIONS`; perm `user.role_change`, audited).

**Registrations Set up (§ 97):** new registrations start as drafts (`registrations.published_at` null; hidden from members/guests/public, sign-ups blocked via `signupWindow` reason `draft`); leader Set up tab = 7 steps (`setup-rules.ts`, `setup-queries.ts`, `components/setup-nav.tsx`, phone preview) ending in Publish (`_publishRegistration`, `registration.manage`, audited; back to draft only with nobody signed up); list = picture cards with price, fill bar, Draft/Open/Full pill; registrations have their own picture (`registrations.image_key`, `image-actions.ts`, wins over the event's); no new perms.

**Calendar Option A (§ 98):** leader `/calendar` = one-row toolbar (Today ‹ › Month ▾ Year ▾ jump drop-downs `month-year-jump.tsx`, view switch, Create) + left side panel (`side-panel.tsx`: mini month, multi-tick calendars `?cal=a,b`, Needs you, Tools; folds on phones) + clean month card with picked-day list (`day-panel.tsx`, `?date=`), phone dots; pure `calendar/nav.ts`; no new perms.

**Sermons library (§ 99):** members `/my/media` titled Sermons = live banner, Latest (no replays), series covers (current big) + Single messages, Full services; `/my/media/series/[slug]` parts in order; message page "More in <series>"; pure `media/library.ts` (`buildLibrary`, `displayTitle`) + `components/library-ui.tsx`; duplicates dated by first upload; no new perms.

**Polish round (§ 100):** leader Home "Needs you today" tiles (`components/shell/needs-you.tsx`) replace one-number cards; My schedule only when scheduled; Plans forecast warns about Sundays with no plan (`unplannedSundays`); 44 px tap targets; matrix pop-ups `alignEnd`; members profile (family, Where I belong via `listMyTeams`, Settings), Your week wraps, picture-less Featured cards get a date panel, Home streams the latest message + prayer group with `<Suspense>`. No new perms.

**Run sheet + staff email (§§ 101–102):** `/services/run` (`run-sheet.ts`, pure `run-rules.ts`, `AutoRefresh`; perm `serviceplan.assign`); Monday staff email from the daily cron (`src/modules/staff-digest/`, table `staff_digests`, counts only for prayer + children).

**All sermons + welcome (§§ 103–104):** optional `YOUTUBE_API_KEY` lists every upload (`parsePlaylistPage`, falls back to the 15-video feed); members first-time welcome `/my/welcome` (You · Family · Alerts) + Home card until Finish / Not now (`users.welcomed_at`, `congregation/welcome*.ts`, perm `account.welcome`).

**Claude connector (§ 105):** admins + staff add the leader app to Claude as a custom connector: remote MCP server `POST /api/mcp` (a deliberate new route-handler kind; tools call the normal `_verbNoun` functions), sign-in through the Supabase OAuth 2.1 server + our consent page `/oauth/consent`, setup page `/claude`; `src/modules/assistant/` (28 tools incl. groups, `ASSISTANT_BLOCKED` in `permissions.ts` refuses children/medical/exports/admin powers when `user.via === "assistant"`); email is preview → send via `assistant_email_drafts`; every call audited `assistant.tool_used`, 60/min; new perm `assistant.connect`.

**Events page (§ 87):** superseded by § 161 (featured card, tickets, sign-up posters, full-month calendar).

**Bigger pages (§ 86):** members pages other than Home get CSS `zoom` 1.15 / 1.2 on iPad / computer (`.hc-content > :not(.hc-home)` in `globals.css`).

**Featured (§ 85):** members Home shows only a "Featured" row (`events.featured` box on the event form, `registrations.featured` on About; pure `congregation/featured.ts`); no "Upcoming events" / "You're serving" on Home; no new perms.

**Wide screens + prayer group page (§ 84):** members app scales up on iPad/computer (`html:has(.hc-warm)` font-size in `globals.css`, `md:max-w-6xl`, swipe rows → grids); Home has no "not linked" note; prayer group = featured `ChurchChatCard` + full `/my/groups/[id]` page with adults-only `ChurchJoinPanel` (`getGroupForMember` lets adults see `everyone` groups, never children). **Tab icons (§ 83):** members bar uses solid icons from `src/components/brand/tab-icons.tsx` (Phosphor fill, MIT): Groups = three people, Serving = handshake, Giving = hand holding a heart; Home = HC mark. **Giving (§ 82):** `/my/giving` = one big Give now button on a lively brand card (Deep Water → Teal, coral/sun glows, HC mark), opening Planning Center Giving in-app via the Church Center modal script; `src/lib/giving.ts` (`churchGivingUrl` defaults to heartcitytx.churchcenter.com/giving); no new perms.

**Speed (§ 40):** `getCurrentUser()` + `getChurchPlace()` cached per request (React `cache()`); proxy gate uses `getSession()` (not authorization — `getCurrentUser()` still verifies with `getUser()` and redirects unverified sessions to `/sign-in`); `loading.tsx` placeholders (`page-loading.tsx`).

**Two-step (TOTP):** required for admin + staff; gate in `getCurrentUser()` → `/account/two-step`; rules in `src/lib/auth/mfa.ts`; **built but OFF** until `MFA_ENFORCEMENT=on` is set in Vercel (pastor wants it turned on last). See docs/07 § 13.

**Phase 9 partially complete — app is deployed on Vercel and connected to Neon Postgres. Clerk integration on the deployed URL is blocked on one dashboard setting (adding the Vercel origin to Clerk's allowed hosts). Pick this up when you're fresh.**

- ✅ `/docs` complete (six planning docs).
- ✅ `CLAUDE.md` (this file) written.
- ✅ Phase 0: Bootstrap. Next.js 16 + shadcn + Biome + Docker Postgres/MinIO + Prisma 6 + dev auth stub + "Hi, dev-user" page.
- ✅ Phase 1: Data foundation. Full MVP+NEAR Prisma schema, `init` migration, deterministic seed (2 campuses, 3 ministries, 4 positions, 3 users, 8 people, 1 household, 1 service plan with items + assignments).
- ✅ Phase 2: Auth + permissions. `requirePermission`/`can` in `src/lib/auth/permissions.ts`; error classes in `src/lib/auth/errors.ts`; 74 tests over the full (role × permission) matrix + resource-scoped edge cases.
- ✅ Phase 3: **Campuses** module + admin UI at `/admin/campuses`; **People** module + directory/detail/create/edit/delete at `/people`; shared `src/lib/actions/result.ts` (ActionResult + toActionError) and `src/lib/audit/log.ts` (audit helper). Module pattern locked: `_verbNoun(user, input)` internal + `verbNounFormAction(formData)` server-action wrapper.
- ✅ Phase 4: **Service planning skeleton** at `/services`. Create/edit/delete service (= Event + ServicePlan created atomically). Timezone helpers in `src/lib/date/campus-tz.ts` + tests covering CDT/CST + DST edges. Detail page shows placeholder sections for Phase 5 (items) and Phase 6 (team).
- ✅ Phase 5: **Order of service** — `src/modules/service-planning/items/{schema,actions,components}.ts`. Add/update/remove/reorder (up-down via parked-sentinel swap) + hard-delete on remove per docs/02. Total-runtime helper (`formatDuration`, `sumDurations`) with its own test. Detail page now renders real item list with inline add form and per-row reorder/edit/remove controls; item-edit page at `/services/[id]/items/[itemId]/edit`.
- ✅ Phase 6: **Assignments + member view** — closes the MVP loop. `src/modules/service-planning/assignments/` with assign (upsert on `@@unique(planId, teamPositionId)`, resets status on replace), unassign, respond (resource-scoped `assignment.respond`). `listMyAssignments` drives the home page's member view. Plan detail Team section is live with inline Assign form. End-to-end journey: admin creates/assigns → member lands on `/`, confirms without leaving home.
- ✅ **Integration tests** — `*.integration.test.ts` files run against a real `churchapp_test` Postgres (separate DB on the same local container). Per-test `TRUNCATE ... RESTART IDENTITY CASCADE` + reseed via `resetTestDb`. 29 tests across people, identity, and service-planning modules cover allow paths, resource-scoped denials (member-on-other), the reorder parked-sentinel swap, and audit side effects. First run caught a real bug — the old swap used `Date.now()` as a sentinel, which overflows INT4. Fixed to a bounded-random negative.
- ✅ Phase 7: **Admin slivers.** `/admin/users` (list users, change roles — self-lockout protected), `/admin/audit` (append-only log viewer). `src/modules/identity/` module (schema, queries, actions + 5 unit tests + 4 integration tests). `src/modules/audit/queries.ts`. Admin layout nav + landing updated.
- ✅ **Playwright smoke test** — `e2e/mvp-smoke.spec.ts`. Single test walks the MVP journey: admin assigns Mike Thompson to Guitarist → switches to member via `dev-auth-as` cookie → confirms Vocalist assignment on `/` → switches back to admin and verifies Confirmed on the plan. `getCurrentUser()` gained a cookie override (dev mode only) so the test can switch roles without restarting the server.
- ✅ Phase 8: **Clerk auth integrated.** `@clerk/nextjs` + svix. `src/proxy.ts` gates routes (passes through when Clerk keys absent OR `dev-auth-as` cookie set). `ClerkProvider` is conditional on `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`. `/sign-in` + `/sign-up` host Clerk's components. `getCurrentUser()` resolves by Clerk session → local `users` row, with **lazy sync** on first request if the webhook hasn't landed. `POST /api/webhooks/clerk` handles `user.created/updated/deleted` with svix signature verification. Verified locally end-to-end.
- 🟡 Phase 9 (partial): **Deploy.**
  - ✅ Git: public repo at `github.com/colbyro-create/churchapp`. All 38 commits re-authored to `Colby Olivier <colbyro@icloud.com>` via `git rebase --root --exec 'git commit --amend --no-edit --reset-author'`.
  - ✅ **Neon** (Postgres): project live; `prisma migrate deploy` applied the `init` migration; `pnpm db:seed:prod` seeded config data (2 campuses, 3 ministries, 4 team positions — no sample users/plans). Prod connection uses the **direct** URL (role=`neondb_owner`, no `-pooler`) for migrations; Vercel uses the **pooled** URL for runtime.
  - ✅ **Vercel**: deployed at `churchapp-eight.vercel.app`. Deployment Protection off. Build runs `prisma generate && next build`. All env vars wired: `DATABASE_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL`, `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL`.
  - 🟡 **Clerk on Vercel**: currently wired to the **dev Clerk instance** (`pk_test_` / `sk_test_` keys) after Clerk prod instance setup proved to need a custom domain. Sign-up fails on the live site because the Vercel origin isn't on the Clerk dev instance's allowed hosts.
  - ⬜ **Clerk webhook**: not registered. Lazy-sync covers new users; webhook becomes important when Clerk prod is set up properly.
  - ⬜ **R2**: not set up. No file-upload features live yet, so zero blocker.

### Resuming Phase 9 — pick one path

**Path 1 (quick, ~1 min)**: get the live site working with dev Clerk keys.
1. Open Clerk dashboard → your dev instance (`pk_test_...`) → **Configure → Paths** (or **Domains** / **Allowed origins**).
2. Add `https://churchapp-eight.vercel.app` as an allowed origin.
3. Visit the site, sign up. Lazy-sync creates your local `users` row.
4. Promote yourself to admin on Neon:
   ```bash
   DATABASE_URL="<neon direct url>" pnpm exec prisma db execute --stdin --schema prisma/schema.prisma <<< "UPDATE users SET role='admin' WHERE email='colbyro@icloud.com';"
   ```

**Path 2 (proper, 1–2 hrs)**: set up a real production Clerk instance.
1. Buy a domain (Namecheap / Cloudflare, ~$10–15/yr).
2. Add the domain to Vercel → Settings → Domains → follow DNS instructions.
3. In Clerk prod instance (`pk_live_...`) → Configure → add that domain + follow the production deploy flow.
4. Swap Vercel env back to `pk_live_` / `sk_live_` keys; redeploy.
5. Register the Clerk webhook against `https://<your-domain>/api/webhooks/clerk` → paste the `whsec_` signing secret into Vercel env → redeploy.

### Test commands

- `pnpm test:run` — fast unit tests (default; excludes integration + e2e)
- `pnpm test:db:init` — one-time: creates `churchapp_test` inside Docker Postgres
- `pnpm test:integration` — runs integration tests (applies migrations, then `vitest`)
- `pnpm test:e2e` — runs Playwright smoke (own Next dev server on port 3001 + test DB)
- `pnpm test:all` — all three suites in sequence

### Auth notes

- **Dev stub still active** when `dev-auth-as` cookie is set (non-prod). This is how Playwright and ad-hoc role switching works even with Clerk keys present.
- **Clerk webhook is optional in dev.** `CLERK_WEBHOOK_SECRET` can be unset — the webhook endpoint refuses payloads when the secret is absent, but lazy-sync in `getCurrentUser()` covers new users on first request. Webhook becomes important at deploy time (Phase 9) for a stable Vercel URL.
- **Bootstrap an admin on a fresh DB:** sign up via `/sign-up`, then `UPDATE users SET role='admin' WHERE email='...'` against Postgres. After that, use `/admin/users` for all subsequent role changes.

### How to run things now

```bash
docker compose up -d            # start Postgres + MinIO
pnpm dev                        # Next at :3000
pnpm db:migrate                 # apply schema changes
pnpm db:seed                    # deterministic fixtures
pnpm db:studio                  # GUI
pnpm test                       # Vitest, watch
pnpm test:run                   # Vitest, single run
pnpm typecheck                  # tsc --noEmit
pnpm check                      # Biome lint + format
```

Dev-stub user matches seed IDs (`seed-user-admin` / `seed-person-admin` etc.). Change role via `DEV_AUTH_AS` in `.env.local` → restart dev.

### External services status

- **Clerk:** NOT active. Dev stub in use — `getCurrentUser()` returns a seeded dev user; switch roles via `DEV_AUTH_AS` env var. Enable Clerk in Phase 8.
- **Neon:** NOT active. Local Postgres via Docker (planned for Phase 0).
- **Cloudflare R2:** NOT active. Local MinIO via Docker (when first file-upload feature ships).
- **Vercel:** NOT active. Local `next dev` only.

When any external service is needed, **stop and walk the user through signup** — see [docs/06-delivery-plan.md § Service onboarding protocol](./docs/06-delivery-plan.md) and the prompt's service-onboarding rules.

## If you're a future session reading this cold

1. Read this file top-to-bottom.
2. Skim `docs/01` and `docs/06` to orient on scope and current phase.
3. Before changing any module: read that module's section in `docs/05-feature-specs.md`.
4. Before adding a server action: check the matrix in `docs/04-permissions-and-roles.md` — if a row doesn't exist for your action, add one and add a test.
5. Before writing a migration: confirm it's additive. If not, ask.
6. Do the simplest thing that works. Explicit > clever.
