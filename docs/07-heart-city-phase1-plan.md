# 07 — Heart City Church: Phase 1 Plan

> **Status:** Plan only. No code has been changed for Phase 1 yet. All open questions are answered (see § 7); next step is Step 0, the Supabase switch.
>
> **Supersedes** the earlier MVP scope in [01-product-overview.md](./01-product-overview.md) and the Clerk / Neon / R2 choices in [03-architecture.md](./03-architecture.md) and [04-permissions-and-roles.md](./04-permissions-and-roles.md). Those docs stay as history for the service-planning code that already exists. Where they disagree with this doc, **this doc wins**.
>
> The full feature list and later phases are in [PROJECT_ROADMAP.md](../PROJECT_ROADMAP.md).

---

## 1. What we're building, in one paragraph

A church platform for Heart City Church (Angleton, TX): one church, one location. Two apps share one database — a **leader app** for staff and volunteers, and a **congregation app** for members — both installable on phones. Phase 1 adds **People** (profiles, households, roles, lists, stats, dashboard) and **Calendar + Registrations** (calendar views, rooms, approvals, sign-ups, sharing). The service-planning screens that already work stay, moved under **Browse → Services**.

---

## 2. Decisions already made

| # | Decision | What it means in practice |
|---|---|---|
| D1 | **Switch to Supabase** for database, sign-in and photo storage | Supabase Postgres replaces Neon. Supabase Auth replaces Clerk. Supabase Storage replaces Cloudflare R2. |
| D2 | **Keep Prisma** and the existing permission tests | All server code keeps talking to the database through Prisma. `requirePermission()` stays the single gatekeeper; its 74 matrix tests and 29 integration tests are kept and extended. |
| D3 | **The church owns its domain** | Both apps live on the church's domain. Email (sign-in links, confirmations) is sent from it via Resend. This also removes the custom-domain blocker that stalled the old Clerk setup. |
| D4 | **Existing service-planning screens stay** under Browse → Services | `/services` routes and the `service-planning` module keep working; they get the new look and a Browse tile. |
| D5 | **One location** | The `campuses` table and `campus_id` columns stay (removing them would be a destructive migration). We seed exactly one campus and hide every campus picker. Code defaults `campus_id` to that one campus. |

### Stack after the switch

| Layer | Before | After |
|---|---|---|
| Framework | Next.js 16 + React 19 + TS | **unchanged** |
| UI | Tailwind + shadcn/ui | **unchanged** (+ dark theme default, light toggle) |
| Database | Neon Postgres | **Supabase Postgres** |
| ORM | Prisma | **unchanged** |
| Sign-in | Clerk | **Supabase Auth** (email+password, magic link, TOTP two-step for staff) |
| Files | Cloudflare R2 (MinIO locally) | **Supabase Storage** (private buckets, signed URLs) |
| Email | — | **Resend** (also used as Supabase Auth's email sender) |
| Hosting | Vercel | **unchanged** |
| Tests | Vitest + Playwright | **unchanged** |
| Package manager / lint | pnpm / Biome | **unchanged** |

**Why this is a good trade:** Supabase gives us database, sign-in, files and Row Level Security in one dashboard and one bill, which is much easier for a non-developer to look after than three separate services. Keeping Prisma means none of the existing working code has to be rewritten.

### Brand

The logo is an outlined heart with a slanted "HC" monogram inside. Church colors are **teal, black and white**.

| Token | Hex | Use |
|---|---|---|
| `brand` (teal) | `#0197B2` | Logo, icons, accents, links and buttons **on the dark theme** (5.6:1 contrast on near-black; passes accessibility) |
| `brand-strong` (darker teal) | `#016E82` | Buttons and links **on the light theme** and white text on teal (5.9:1 against white). Plain `#0197B2` on white is only 3.5:1, so it's used there for icons and large headings only. |
| black | `#000000` (UI surfaces use a soft near-black, e.g. `#0B0F12`) | Dark theme background, light theme text |
| white | `#FFFFFF` | Light theme background, dark theme text |

Logo files (transparent backgrounds) in `public/brand/`:

| File | What it is |
|---|---|
| `logo-teal.png`, `logo-black.png`, `logo-white.png` | Originals as supplied (portrait page with padding) |
| `mark-teal.png`, `mark-black.png`, `mark-white.png` | Same logos trimmed to a square — use these for the nav, sign-in page, app icons and share images |

Rules: teal or white logo on the dark theme, teal or black logo on the light theme. Leader and congregation PWA icons both use the heart mark; the congregation icon gets a teal background with the white mark so the two apps are easy to tell apart on a home screen. Never stretch or recolor the mark beyond these three colors.

---

## 3. How the pieces fit

### 3.1 One codebase, two apps

One Next.js project, two route groups:

```
src/app/
  (leader)/        leader app: Home, Tasks, Notifications, Browse, Search
    browse/
    people/
    calendar/
    registrations/
    services/      ← existing service-planning screens move here
    settings/      ← existing /admin/users and /admin/audit fold in here
  (congregation)/  member app: Home, Events, Family, Groups, Profile
  (public)/        public event pages, iCal feeds, share images
  auth/            sign-in, magic-link callback, two-step setup
```

Each app has its own PWA manifest and icon so they install as two separate home-screen apps. The church domain is **heartcitychurch.net** (public WordPress website stays where it is). App addresses (agreed): `leaders.heartcitychurch.net` and `my.heartcitychurch.net`, both pointing at the same Vercel project; the proxy (`src/proxy.ts`) routes by hostname.

### 3.2 Sign-in with Supabase Auth, roles stay local

Same principle as before with Clerk: **Supabase Auth proves who you are; our own `users` table says what you can do.**

- `users.clerk_id` gets a sibling column `auth_user_id` (Supabase's user id). Additive migration; the Clerk column is left unused and dropped later only with approval.
- `getCurrentUser()` reads the Supabase session cookie (`@supabase/ssr`), looks up the local `users` row, and returns role + permissions. Lazy-sync on first sign-in, same as today.
- Leader-app accounts are **invite-only**: an admin sends an invite from Account settings; the invite email comes from Resend on heartcitychurch.net.
- Members can self-sign-up in the congregation app, then get matched to an existing person record (by email) or create one.
- **Two-step verification (TOTP)** is required for admin and staff, optional for others. Enforced in `getCurrentUser()`: a staff session without a verified second factor can only reach the two-step setup page.
- Login rate limiting: Supabase's built-in auth limits, plus our own limit on sign-in and magic-link requests.
- The dev stub (`dev-auth-as` cookie) stays for local development and Playwright only.

### 3.3 Security layers: permissions first, Row Level Security underneath

1. **`requirePermission()` in every server action and query** — the main gate, as today. Every new action gets a matrix row and a test.
2. **Row Level Security on every table** — the safety net. Plan:
   - RLS is switched **on** for every table, with **no policies** for Supabase's public `anon` and `authenticated` roles. Result: the browser can never read or write the database directly, even if someone grabs the public Supabase key.
   - Prisma connects as the tables' owner (Supabase's `postgres` role, via the poolers), which bypasses RLS. All access goes through our server code, where `requirePermission()` runs. A narrower dedicated database role is a later hardening step.
   - The project was created with **Data API off** and **RLS on new tables automatically**, so Supabase's public API can't reach the tables at all.
   - `src/lib/db-security/__tests__/rls.integration.test.ts` fails the test suite if any table is missing RLS. New tables need `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` in their migration.
   - Storage buckets are private; photos are served only via short-lived signed URLs made on the server after a permission check.
3. **Audit log** — extended to record **views** (not just changes) of sensitive data: private notes, children's records, and later medical/allergy notes.
4. **Extra protection for children** — people **18 and under** are only visible to their own household, **admins and staff**. Leaders and volunteers never see children's records. Children's records are excluded from CSV export unless the admin explicitly ticks a box (which is audit-logged).

### 3.4 Roles and per-module permissions

Roles from the brief: **admin, staff, leader, volunteer, member**. The existing `planner` role stays in the database (no destructive change) and is treated as *leader with Services access* (agreed).

| Role | Default access |
|---|---|
| admin | Everything, including role changes, CSV import/export, audit log. |
| staff | Read all people; edit people; manage calendar and registrations; approve events. No role changes. |
| leader | Only the modules they're granted (e.g. Services, Calendar), plus people connected to those modules. |
| volunteer | Their own schedule and profile; read-only access to the modules they serve in. |
| member | Congregation app only: **their own information and their own household only** — no member directory. Events and registrations. |

**Per-module permissions:** a new `module_grants` table (`user_id`, `module`, `level` = view / edit / manage). The role gives sensible defaults; grants add access for a specific person. `requirePermission()` checks role, then grants. Everything stays in one matrix file with tests for every role × permission.

---

## 4. Database additions (all additive)

Every module points at the **one shared `people` and `households` tables**. Nothing gets its own copy of a person.

### 1A People

| Change | Notes |
|---|---|
| `people` + columns | `anniversary`, `membership_status_id`, `join_date`, `photo_key` (Supabase Storage key, never a URL), `address` fields |
| `household_members` | `household_id`, `person_id`, `role` (head, spouse, adult, child, other). Lets a person's family role live on the join, and leaves room for blended families later. Existing `people.household_id` stays in sync during the transition. |
| `membership_statuses` | Configurable list, seeded with **Visitor, Member, Serve Team**. Note: *Serve Team* is a membership status (what someone is to the church); *volunteer* is a sign-in role (what they can do in the app). A Serve Team person gets the volunteer role only once they're invited to the leader app. |
| `tags`, `person_tags` | Bulk tagging |
| `custom_field_definitions`, `custom_field_values` | Admin-defined fields (text, number, date, choice, yes/no) |
| `person_notes` | Leader-only private notes. Every read is audit-logged. |
| `saved_searches` | Owner, name, filter JSON, shared yes/no |
| `invites` | Email, role, invited by, expires at, accepted at |
| `module_grants` | Per-module permissions (see 3.4) |
| `users` + `auth_user_id`, `mfa_required` | Supabase Auth link |
| `Role` enum + `staff`, `leader`, `volunteer` | Additive enum values |

### 1B Calendar + Registrations

| Change | Notes |
|---|---|
| `calendars` | Name, color, requires approval yes/no (toggled per calendar by an admin). Events on an approval calendar are approved by **anyone with manage-level Calendar access** (admins always have it). |
| `events` + columns | `calendar_id`, `recurrence_rule` (standard RRULE text), `recurrence_parent_id` + `original_starts_at` (for "edit just this one"), `approval_status` (pending / approved / rejected), `approved_by_user_id`, `all_day`, `public_slug` |
| `resources` | Rooms and equipment; type, capacity |
| `event_resources` | Bookings; the server checks for overlapping bookings and warns |
| `registrations` | One per event: capacity, waitlist on/off, opens/closes at, per-person or per-family, optional display-only `cost_cents` |
| `registration_questions` | Text, choice, yes/no; required flag; sort order |
| `registrants` | `person_id`, `household_id` (for family signups), status (confirmed / waitlisted / cancelled), position on waitlist |
| `registration_answers` | Registrant × question |

The existing `events` / `service_plans` link is untouched, so services show up on the calendar automatically.

### Designed for, not built

Later modules (Groups, Check-Ins, Workflows, Giving via Planning Center, Publishing) each add their own tables pointing at `people` / `households` / `events`. Nothing in Phase 1 blocks them. Check-ins' medical/allergy notes will go in their own table with stricter rules than the rest of `people`.

---

## 5. Build order (small pull requests)

Each step is one or a few small PRs with a plain-language summary. Tests ship with each step.

| Step | What ships | You'll see |
|---|---|---|
| **0. Supabase switch** ✅ code ready | Supabase project; Prisma pointed at it; migrations applied; RLS-on-every-table migration + test; storage buckets | Same app, new database |
| **1. Sign-in** | Supabase Auth replaces Clerk: password, magic link, invites, two-step for staff, rate limit; Resend email from church domain | New sign-in page with our branding |
| **2. New shell** | Dark/light theme, pill nav (bottom tabs on phone), My Dashboard with placeholder cards, Browse 3×3 grid with "Coming soon" tiles, Services moved under Browse, campus pickers hidden, PWA manifests | The new look |
| **3. Roles** | `staff`/`leader`/`volunteer` roles, module grants, matrix + tests | Account settings → roles |
| **4. Profiles & households** | New profile fields, photos, household roles, member self-edit of family, private notes with view audit | Richer People pages |
| **5. Lists & tools** | Filters, saved searches, tags + bulk tagging, custom fields, CSV export; **CSV import shaped for Planning Center People exports** (column mapping, duplicate check by name + email, households kept together, dry-run preview before anything is saved) | People list tools; your Planning Center data comes across |
| **6. Stats & dashboard** | Headcounts, new people, status and age breakdowns, missing-info report; birthday/anniversary/new-profile/my-schedule cards | Real dashboard data |
| **7. Calendar** | Calendars + colors, month/week/day/agenda, click-to-create, drag-to-move, recurring events | Calendar tile |
| **8. Rooms & approvals** | Resources, conflict warnings, approval queue | Approval list |
| **9. Registrations** | Capacity, waitlist, deadlines, questions, per-person/family, confirmation emails, display-only cost | Sign-up forms |
| **10. Sharing** | Public event page, iCal feed, square + story share images | Share button |
| **11. Congregation app** | Home, Events, Family, Profile tabs (Groups as "Coming soon") | Members can install it |

---

## 6. What you'll need to set up (on your iPad)

I'll give exact click-by-click steps when we reach each one. Rough list:

1. **Supabase** — create an account at supabase.com, create a project called "heart-city" in the US East region, and send me (through the secure settings form, never in chat) the connection details. Start on the **Free plan** while we build with fake data; upgrade to **Pro (~$25/month)** before real member data goes in, for daily backups and no auto-pausing. (Agreed.)
2. **Resend** — create an account, add `heartcitychurch.net`, and copy the DNS records it shows into wherever the domain is managed. Resend's records sit on a `send.` sub-name, so they **don't interfere with your existing @heartcitychurch.net mailboxes**. I'll double-check your current email records before you add anything.
3. **Domain** — add `leaders.heartcitychurch.net` and `my.heartcitychurch.net` in Vercel → Settings → Domains, then add the records Vercel shows in **GoDaddy** → My Products → heartcitychurch.net → DNS. Adding these two sub-addresses does **not** touch the WordPress website or email. (I'll first confirm the DNS really lives at GoDaddy and not at WordPress — if the domain's nameservers point to WordPress, the records go there instead.)
4. **Vercel** — replace the Clerk and Neon settings with the Supabase and Resend ones (I'll list each name).
5. **GitHub** — nothing new; you'll review and merge pull requests.

Old services to switch off once the new ones work: Clerk and Neon (no real data was stored there — only setup data).

**Moving off Planning Center:** export People (and later Services) from Planning Center as CSV and bring it in with the import tool in step 5. Run both side by side until you're comfortable; nothing in Planning Center is changed.

---

## 7. Questions and answers

1. ~~**Brand.**~~ ✅ Answered — heart "HC" logo; teal `#0197B2`, black, white. See [§ Brand](#brand).
2. ✅ **Addresses:** `leaders.heartcitychurch.net` and `my.heartcitychurch.net`. Domain at GoDaddy; website on WordPress.
3. ✅ **Where people live today:** Planning Center Online. Import is built around its People CSV export.
4. ✅ **Old "planner" role:** treated as leader with Services access.
5. ✅ **Membership statuses:** Visitor, Member, Serve Team.
6. ✅ **Member directory:** none. Members see only their own information (and their own household).
7. ✅ **Children:** 18 and under get extra protection; only admins and staff can see their records.
8. ✅ **Event approvals:** anyone with admin (manage-level) access to Calendar/Events. Admins choose which calendars require approval.
9. ✅ **Email sender:** "Heart City Church" &lt;info@heartcitychurch.net&gt;; replies go to the same address.
10. ✅ **Supabase plan:** Free while building, Pro before real people are imported.

---

## 8. Step 0 notes — how the Supabase database is wired

- **One connection string to set in Vercel: `DIRECT_URL`** = Supabase → **Connect** → **Session pooler** (port 5432), password filled in. (Supabase's "Direct connection" is IPv6-only on the Free plan and Vercel can't reach it, hence the session pooler.)
  - The runtime URL is **derived** from it by `src/lib/database-url.mjs`: same host/user/password on port **6543** (transaction pooler) with `pgbouncer=true&connection_limit=1`. Used by `src/lib/db.ts` and by the build script for migrate + seed.
  - If `DIRECT_URL` is not a pooler address, a clean `DATABASE_URL` is used; if `DATABASE_URL` is broken (whitespace / unparseable), `DIRECT_URL` itself is used. Production builds log the choice as `Database connection: <source> → <host>:<port>` (never the password).
  - Any `DATABASE_URL` set in Vercel is ignored while `DIRECT_URL` points at Supabase's pooler. (Why: a stray space pasted into DATABASE_URL broke the first deploy; one string is harder to get wrong than two.)
- **Migrations run on Vercel production builds only** (`scripts/vercel-build.mjs`): `prisma generate` → `prisma migrate deploy` → `tsx prisma/seed-prod.ts` → `next build`. Preview builds for pull requests skip the database entirely. A failed migration fails the build and the previous deployment stays live.
- **Production seed** is config only and idempotent: one campus ("Heart City Church"), ministries, team positions.
- **Local dev/test** set `DIRECT_URL` to the same value as `DATABASE_URL`.

## 9. Step 1 notes — Supabase sign-in (part 1)

- **Switch-over is automatic and safe.** Sign-in uses Supabase only when `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `…_PUBLISHABLE_KEY`) are both set. Until then the old Clerk path keeps working, so a deploy without the keys never locks anyone out.
- **Sign-in page** (`/sign-in`): "Email me a link" (default) and "Password". Branded with the rebrand palette and Montserrat/Inter. Errors are generic so the form can't reveal who has an account. Supabase's built-in auth rate limits apply; a 429 shows "too many attempts".
- **Email links** land on `/auth/confirm`, which swaps the one-time token for a session cookie. `?next=` is restricted to same-site paths (`safeNextPath`).
- **Proxy** refreshes the Supabase session on every request and redirects signed-out visitors to `/sign-in?next=…`. Public: `/sign-in`, `/auth/*`, `/api/webhooks/*`. The `dev-auth-as` cookie still works outside production.
- **Linking to the local `users` row** (`users.auth_user_id`, additive migration `20261203000000`): rules in `src/lib/auth/auth-link.ts` (unit-tested) — already linked → use it; same **confirmed** email on an unclaimed row → link (how invited staff / imported members claim their record; audited as `user.auth_linked`); otherwise create a new **member** (audited as `user.self_signup`). Unconfirmed emails never claim or create a row; a row linked to someone else is never re-linked; deleted rows are refused. Roles always come from our table.
- **Sign-in actions have no permission-matrix row** on purpose: they run before anyone is signed in and touch no app data.
- **Still to do in Step 1:** invite-only staff accounts (admin sends invite), TOTP two-step verification required for admin/staff, our own sign-in attempt limiter + audit of failed attempts, Resend SMTP from `info@heartcitychurch.net`, member account claim by email for imported people, removing Clerk once Supabase is live.

### Brand update (Brand Collection, Dec 2026)

- **Logo:** the italic "HC" mark (H flows into the C, swoosh underneath), traced from the Brand Collection PDF into `src/components/brand/hc-mark.tsx` (`HcMark`, `HcLogo` = mark + "heart city church" wordmark in Montserrat) and `public/brand/hc-mark-{teal,white,deep}.svg`. Browser/app icon: `src/app/icon.svg` + `apple-icon.png` (teal mark on Deep Water).
- **Color rules:** teal mark + white text on Deep Water; all white on Teal; Deep Water on Coral, Sunshine, Sand and White.
- **Pattern:** repeating HC (`public/brand/hc-pattern-tile.svg`), used faintly behind the sign-in screen.
- **Type:** Montserrat ExtraBold headlines, SemiBold details/buttons; Inter body; Source Serif 4 Italic for scripture and the tagline "There's a place for you here."
- The earlier heart-HC PNGs in `public/brand/` are superseded and no longer used in the UI.

### Step 1 cleanup (Dec 4, 2026)

- **Clerk removed** (code, `/sign-up`, Clerk webhook, `@clerk/nextjs`, `svix`). Supabase is the only sign-in; without its keys (local dev/tests) the dev stub runs, and the stub is hard-disabled in production. The `users.clerk_id` column stays (additive-only migrations) but is unused.
- **Email code sign-in.** After "Email me a link" the page asks for the **code from the email** (`verifyEmailCodeAction` → `verifyOtp({ type: "email" })`). This works on any device; the link only works in the browser that asked for it (PKCE). iOS offers the code automatically (`autocomplete="one-time-code"`).
- **Supabase email templates must include the code:** Authentication → Emails → Templates → "Magic Link" (and "Confirm signup") should contain `{{ .Token }}`. Supabase only allows template edits **after custom SMTP is set up**, so until Resend is connected the sign-in page offers an email **link** (same browser only) and hides the code box. After the templates include the code, set `NEXT_PUBLIC_EMAIL_CODES=on` in Vercel and redeploy.
- Magic-link send failures are logged server-side (`[auth] magic link send failed`) — visible in Vercel → Logs.
- **Password first (Dec 4, 2026).** The sign-in page leads with email + password; "Email me a sign-in code" is the alternative. "Forgot password?" sends a reset link (lands on `/account/password`). Signed-in people can set or change their password at `/account/password` (`changePasswordAction`, permission `account.password_change`, audited as `user.password_changed`). Reason: Supabase's built-in email allows only ~2 emails/hour until Resend SMTP is connected.

## 10. Step 2 notes — leader shell + My Dashboard (Dec 4, 2026)

- **Shell.** Signed-in pages live in the `src/app/(app)/` route group. `layout.tsx` renders `ShellHeader` (HC mark, page icon + title, initials avatar with "…" menu: profile, set/change password, account settings for admins, light/dark toggle via the `hc-theme` cookie, sign out) and `LeaderNav` (bottom tab bar on phones, floating centered pill on tablet/desktop: Home, Tasks, Notifications, Browse, Search). Config in `src/components/shell/nav-config.ts`.
- **Home = My Dashboard.** Card grid (`DashboardCard`, `EmptyState`): My schedule (accept/decline inline), then leader-only cards — Birthdays, New profiles, Plans forecast, Workflows (placeholder) — then My profile. Leader cards need the new permission `dashboard.leader_cards` (admin + leader); queries in `src/modules/dashboard/queries.ts`. **Children (18 and under) are left out of leader cards unless the viewer is an admin.**
- **Browse.** 3×3 tiles: Calendar, Check-Ins, Giving, Groups, People, Publishing, Registrations, Services, Account settings. Only People, Services and Account settings open today (and only for people allowed); the rest say "Coming soon".
- Tasks and Notifications are "Coming soon" pages; Search sends leaders to the People search.
- **Inner pages polished (Dec 4):** People and Services lists are phone-friendly card lists with a "← Browse" link (title lives in the shell header); service detail stacks on phones; Account settings has pill tabs + section cards; tables in Users/Audit scroll sideways on phones. Campus picker in the service forms is hidden while there is one active campus (a hidden `campusId` is sent); the Campus row/column is gone from Services.

## 11. Step 3 notes — roles + module grants (Dec 8, 2026)

- **Roles:** `staff`, `leader`, `volunteer` added to the `Role` enum (additive migration `20261208000000_roles_module_grants`). `planner` stays as the legacy "leader with Services".
- **Module grants:** `module_grants` table (`user_id`, `module` = people / services / calendar / registrations, `level` = view / edit / manage; unique per user + module; RLS on). Loaded into `AppUser.grants` by `getCurrentUser()`. Admins set them in **Account settings → Users & roles** (one card per person: role picker, plus "Access to areas" for staff/leader/volunteer). Every change is audit-logged as `user.grants_changed`.
- **Matrix:** see docs/04. Grants never unlock admin-only permissions; volunteers are capped at view; members ignore grants.
- **Privacy fixes that came with it:**
  - Members no longer have a people directory. They can read only themselves and their household (`people.read` is resource-scoped for them).
  - New `people.read_minors` (admin + staff). For everyone else, people 18 and under outside their own household are left out of lists, return "not found" on their page, and are hidden from a parent's household list. The same rule now drives the dashboard cards (previously admin-only).
- **Browse/Search:** the People tile and search need `people.read`; the Services tile needs `serviceplan.read`.
- **Not yet:** invites (the next step), two-step verification for staff, Registrations module itself.

## 12. Step 1 continued — invite-only leader accounts (Dec 9, 2026)

- **`invites` table** (email lowercased, role, invited by, expires at = 14 days, accepted at/by, revoked at; RLS on). Migration `20261209000000_invites`.
- **Account settings → Users & roles → Invite someone:** email + role (staff, leader, volunteer, admin). Permission `user.invite` (admin only). A newer invite for the same email cancels the older one. Emails that already have an account are refused (change their role instead). Pending invites are listed with a Cancel button.
- **Joining:** the admin copies a ready-made message (sign-in link + "Email me a sign-in code" with that email). On first sign-in with that confirmed email, `provisionUserFromAuth()` (`src/lib/auth/provision-user.ts`) creates the account with the invited role and marks the invite accepted. Without an invite, the account is a member, as before.
- **Not yet:** sending the invite email automatically (needs Resend on heartcitychurch.net or a Supabase service key); two-step verification for staff.

## 13. Step 1 continued — two-step verification (Dec 9, 2026)

- **Rule** (`src/lib/auth/mfa.ts`, unit-tested): admin + staff must have an authenticator (TOTP). Anyone else may add one; once they have one, every session must enter a code.
- **Enforced in `getCurrentUser()`**: reads Supabase's assurance level from the session (no network call). A session that still owes a code is redirected to `/account/two-step` — pages *and* server actions. Only that page and its actions use `getCurrentUser({ allowPendingMfa: true })`. `toActionError()` now re-throws Next redirects so forms don't swallow the gate.
- **`/account/two-step`**: set up (QR code + "Can't scan?" key, then a 6-digit code) or enter a code; sign-out link. Also in the account menu. Permission `account.two_step` (everyone, self-service). Setup is audit-logged (`user.mfa_enrolled`).
- **Off for now (pastor's call, Dec 9 2026: "do that last").** The gate and the account-menu link only work when `MFA_ENFORCEMENT=on` is set in Vercel. Turning it on is the **last** Phase 1 step, before real congregation data goes in. Unset or anything else = off.
- **Lost phone:** in Supabase → Authentication → Users → the person → remove their MFA factor; they set it up again on next sign-in. (An in-app admin reset can come later.)
- **Supabase setting:** TOTP MFA is on by default (Authentication → Multi-Factor). It must stay enabled.

## 14. Step 1 continued — sign-in attempt limits (Dec 10, 2026)

- **Our own limiter** on top of Supabase's: rules in `src/lib/auth/rate-limit.ts` (pure, unit-tested), database side in `src/lib/auth/attempts.ts`. Every password sign-in, email-code check, sign-in email and reset email is recorded in `auth_attempts` (kind, typed email, network address, succeeded, time). RLS on, no policies.
- **Limits:** wrong passwords / wrong codes — 5 per email or 30 per network address in 15 minutes. Sign-in emails and reset emails — 3 per email or 15 per address per hour. Refused attempts aren't recorded, so the wait ends when the oldest counted attempt is out of the window; the message says how many minutes.
- Limits apply to any typed email, with or without an account, so the message never reveals who has one.
- **Not yet:** an admin screen for failed attempts (the rows are there to query); pruning old rows (tiny volume for one church).

## 15. Step 4 part 1 — richer profiles (Dec 10, 2026)

- **New `people` columns:** `middle_name`, `nickname` ("goes by", shown in place of the first name), `anniversary`, `join_date` ("first connected"), `membership_status_id`, and address fields (`address_line1/2`, `city`, `state`, `postal_code`). New table **`membership_statuses`** (RLS on), seeded with Visitor, Member, Serve Team. Gender and marital status (existing columns) are now on the form.
- **One shared form** (`src/modules/people/components/person-form.tsx`) in two shapes:
  - **Full** — People editors (admin, staff, planner, leader with People:edit). Includes Status, First connected, and Location (hidden when there's one location).
  - **Own** — anyone editing their own profile (members included). Personal fields only. The server ignores status, join date and location from these users, and the audit entry is marked `scope: own_profile`.
- **Children:** editing someone 18 or under needs `people.read_minors` (admin + staff), unless it's their own record. Otherwise the server answers "not found".
- **Profile page:** large header with status badge; Call / Text / Email buttons; Contact, Personal (age, years married), Church and Household cards.
- **Next in Step 4:** household roles + members editing their family; private notes with view audit; photos (Supabase Storage).

## 16. Step 4 part 2 — household roles (Dec 10, 2026)

- **`household_members`** table (household, person, role: head / spouse / adult / child / other; RLS on). The migration fills it from existing `people.household_id`: primary contact → head, 18 and under → child, everyone else → adult. `people.household_id` stays in sync as the person's main household. For now a person is in one household.
- **`src/modules/households/`**: start a household around a person (they become head, name "<Last> Household"), add someone with a role, change a role (head = primary contact), remove someone (primary contact passes to another adult; an emptied household is soft-deleted), rename. All need `household.manage` and are audit-logged (`household.*`).
- **Children:** a leader with People:edit doesn't see 18-and-under members on the manage page and can't add, change or remove them ("not found").
- **Screens:** `/households/[id]` (members with role pickers, search-and-add, rename). The profile's Household card shows roles plus a **Manage** link, or **Start a household** when the person has none.
- **Next in Step 4:** members updating their own family; private notes with view audit; photos.

## 17. Step 4 part 3 — members update their family (Dec 10, 2026)

- New permission **`household.family_edit`**: admin, staff and planner always. Everyone else only for a household where they're a grown-up (head, spouse or adult). Resource `{ householdId, adultPersonIds }`.
- **`src/modules/households/family-actions.ts`**:
  - `_updateFamilyMember`: a grown-up edits a **child** of their household. Personal fields only; status, join date and location are ignored. Audit `person.updated` with `scope: family`.
  - `_addChildToHousehold`: creates the child in the household with role child. Audit `person.created` with `scope: family`.
- Grown-ups can't use this to edit other adults, remove anyone or change roles; that stays with church staff. Children can't edit their family.
- **Screens:** an **Edit** button on a child's profile for their parents; **Add a child** on the Household card (`/households/[id]/add-child`) for grown-ups without `household.manage`.
- **Next in Step 4:** private notes with view audit; photos.

## 18. Step 4 part 4 — private notes with view audit (Dec 10, 2026)

- **`person_notes`** table (person, author, visibility `staff` | `leaders`, body, soft delete with `deleted_by_user_id`; RLS on). Notes are never edited: remove and rewrite.
- **Permissions:**
  - `notes.staff` (admin, staff): "Staff only" notes.
  - `notes.leaders` (admin, staff, leaders with People: **manage**): "Staff + leaders" notes. Planners and volunteers get none.
  - `notes.delete_any` (admin). Authors can remove their own while they still have access.
- **Never** shown on your own profile; you can't write notes about yourself. Children need `people.read_minors`.
- **View audit:** every time notes are shown, `listPersonNotes` writes `person_notes.viewed` (who, whose, how many). Create and delete are logged too. Note text never goes in the audit log.
- **Screen:** a "Private notes" card at the bottom of the profile, with an add box, a visibility picker (when the viewer has both levels), and a list showing author, time and visibility.
- **Next in Step 4:** photos (Supabase Storage bucket; needs a dashboard step).

## 19. Step 4 part 5 — profile photos (Dec 10, 2026)

- **Storage:** Supabase Storage through its **S3 connection** (`src/lib/storage/s3.ts`, AWS SDK v3). It uses storage-only access keys, not the Supabase service key. Private bucket `people-photos`. The database stores the object key only (`people.photo_r2_key`); viewers get **10-minute signed links** after the normal read check.
- **Upload:** the browser crops the photo square and shrinks it to a 640px JPEG (≤ 900 KB; usually ~100–200 KB). Re-drawing it also strips hidden location data. The server action checks it's a JPEG and stores it. This passes small photo bytes through the server on purpose, which avoids browser-to-storage CORS setup; bigger files later should use signed browser uploads.
- **Who:** the same people who can edit the profile: People editors, the person themselves, a parent for their child (`resolveProfileEditAccess`). Children are protected as everywhere else. Audit: `person.photo_changed` / `person.photo_removed`. Old files are deleted on replace or remove.
- **Off until configured:** with no `STORAGE_*` env vars, the picker is hidden and everyone shows initials.
- **Setup (pastor):** create the private bucket, create an S3 access key, add five Vercel env vars (`STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, `STORAGE_PRIVATE_BUCKET`), and redeploy.
- **Step 4 status:** done except custom fields, timeline, duplicate merge and tags (see the roadmap's step 2 list). Those move to later steps.

## 20. Step 5 part 1 — Planning Center import (Dec 10, 2026)

- **Where:** People → Import (`/people/import`), admin + staff only (`people.import`).
- **Flow:** choose the CSV exported from Planning Center People → check how columns were matched (auto-mapped from Planning Center's header names, changeable) → **Preview** (nothing saved: new / updated / skipped / new households) → **Import**, in batches of 200 (max 5,000 rows per file).
- **Matching:** `people.pco_id` / `households.pco_id` (new unique columns). A person is matched by Planning Center ID, else by email + name. Safe to re-run: matches are updated, never duplicated. Blank cells never erase what's already here. Inactive people are skipped by default.
- **Households:** people sharing a Planning Center household ID land in one household; roles head / adult / child from Planning Center's primary-contact flag and age (18 and under = child).
- **Not imported:** medical notes, notes, photos. Membership text is matched to our statuses (Visitor / Member / Serve Team).
- **Audit:** one `people.imported` entry per batch with counts.
- **Before a real import:** move Supabase Free → Pro (backups).

## 21. Step 5 part 2 — accounts find their own record (Dec 10, 2026)

- When someone signs in with a confirmed email, their account is linked to the **one adult Person record** with that email (`src/lib/auth/person-claim.ts` rules, `claim-person.ts` applies them). Blank account names are filled in from the record. Audit: `person.claimed`.
- **Never a child's record:** people 18 and under, or listed as a child in a household, are never claimed, even when the family shares one email.
- **Two adults sharing one email** (a couple): left unlinked on purpose, so nobody sees someone else's profile. Staff link it by hand (later step) or give each person their own email in the record.
- **No record yet:** a new Person is created only when we know the person's name (`person.created_on_signup`); otherwise the account stays unlinked.
- Runs on the first sign-in and again on later visits while the account has no record, so importing after someone signed up still links them.

## 22. Step 5 part 3 — tags and People filters (Dec 10, 2026)

- **Tables:** `tags` (config: archived with `is_active`, never deleted) and `person_tags` (who added it, when). RLS on both.
- **Permissions:** `tags.read` (admin, staff, planner, leader/volunteer with People: view), `tags.apply` (admin, staff, planner, leader with People: edit), `tags.manage` (admin, staff). Members never see tags, not even their own.
- **Screens:** People → **Tags** (`/people/tags`): add, rename, archive/restore, with how many people carry each. People list: filter by tag and by status; tick people (or "Select all") → **Add tag / Remove tag**. Tag chips on each row. Profile: a Tags section with add/remove.
- **Children:** a bulk selection by someone without `people.read_minors` silently skips children; counts and filters leave them out for those viewers.
- **Audit:** `tag.created / renamed / archived / restored`, and one `tag.applied` / `tag.removed` entry per action with counts.
- **Next:** saved lists (rules that refresh themselves), custom fields, CSV export.

## 23. Step 5 part 4 — saved lists (Dec 10, 2026)

- **What:** a named set of rules over People that re-runs every time it's opened (`saved_lists`, rules as JSON validated by `listRulesSchema`). Shared with everyone who can open lists.
- **Rules (all ANDed):** status is any of; has all of these tags; has none of these tags; age (adults / children — children only offered with `people.read_minors`); birthday month; first connected in the last 30/90/180/365 days; has an email; in a household.
- **Screens:** People → **Lists** (`/people/lists`) with live counts; **New list** with **Preview** (rules go in the address, nothing saved) and **Save**; list page with rule summary, results (up to 500) and bulk Add/Remove tag; Edit and Delete for the owner (or admin/staff). "Save as list" on the People list turns the current tag/status filter into a new list.
- **Safety:** results go through the same visibility as the People list (`queryPeopleRows`): deleted people never show, children only for admin/staff. Viewers without `tags.read` have tag rules ignored. Audit: `saved_list.created / updated / deleted`.
- **Later (roadmap step 3):** email/text a list, more rule types (groups, serving, attendance) as those modules arrive.

## 24. Step 5 part 5 — custom profile fields (Dec 10, 2026)

- **Tables:** `custom_fields` (name, type text/number/date/yes_no/choice, choices, `member_editable`, archived via `is_active`) and `custom_field_values` (one normalized text answer per person per field; blank deletes). RLS on both.
- **Define:** People → **Fields** (`/people/fields`), admin + staff (`fields.manage`). Fields can be renamed, choices edited (old answers kept), archived and restored.
- **Who sees / edits answers** (only on a profile they can already open): directory viewers see every field; People editors ("full" access) change every field; the person themselves, and parents for their child, see and change only fields marked "the person can see and change this". Rules in `getProfileFields` + `_setFieldValues`, reusing `resolveProfileEditAccess`.
- **Screens:** a "More" section on each profile; edit page `/people/[id]/fields` with per-field error messages (typed answers are kept).
- **Audit:** field definition changes; `person.custom_fields_updated` lists field ids only, never answers.
- **Not for medical/allergy notes** — the page says so; those get a protected place with Kids check-in.

## 25. Step 5 part 6 — CSV export (Dec 10, 2026)

- **Where:** People → **Export** (`/people/export`), admin only (`people.export`).
- **Choices:** everyone or one saved list; include tags; include profile fields; **include children (18 and under)** — off by default.
- **File:** UTF-8 CSV (BOM for Excel), headers matching our Planning Center import where possible plus "Heart City ID". Cells starting with `= + - @` get a leading apostrophe so spreadsheets can't run them as formulas. Never includes private notes, photos or medical information. Up to 10,000 people.
- **How it downloads:** a server action builds the file and the browser saves it (no download route, per the architecture rules).
- **Audit:** `people.exported` with count, list, and whether children/tags/fields were included.
- **Step 5 status:** done — import, account linking, tags, saved lists, custom fields, export. Duplicate merge and the activity timeline move to later steps.

## 26. Step 6 — stats & dashboard (Dec 10, 2026)

- **People → Stats** (`/people/stats`, perm `people.stats`): totals (people, households, new this month, can sign in), status breakdown (rows link to the filtered People list), age groups (child buckets only for admin/staff), new people per month for 6 months (by "first connected", else date added), and a **missing information** report (email, phone, address, birthday, status, household) whose rows open `/people?missing=<field>`.
- **Math is pure** (`src/modules/stats/compute.ts`, unit-tested); `getPeopleStats` decides who is counted — children only with `people.read_minors`.
- **Charts:** plain single-hue bars in brand teal (validated for contrast on both light and dark cards), counts as text labels, hover text with share. No chart library.
- **Home:** new **Church at a glance** card (links to Stats); **Birthdays & anniversaries** card now lists wedding anniversaries with the year ("16th anniversary").
- **Headcounts/attendance** wait for Check-ins (roadmap); this step covers people counts.

## 27. Step 7 part 1 — Calendar (Dec 9, 2026)

- **Tables:** `calendars` (name, brand color, `requires_approval` for later, sort, archived via `is_active`); `events` gained `calendar_id` and `all_day`. RLS on `calendars`. Seed: **Services** (teal), **Church-wide** (sunshine), **Ministries & groups** (coral). New services join Services; older services with no calendar display as Services.
- **Screens:** Browse → **Calendar** (`/calendar`, `calendar.view`): Google-style **month** view on a sand card matching the printed calendars (multi-day bars across the week, timed events as chips, Sundays tinted, today circled coral, "+N more"), **list** view, Today / ◀ ▶, tap a calendar chip to show only it. **Create** (`/calendar/new`), event page, edit, delete. Services open on their service page and are only edited there. **Calendars** (`/calendar/calendars`, `calendar.manage`) with brand color swatches.
- **Times:** typed in church time (default campus time zone). All-day events are stored as local midnight → midnight after the last day. Pure helpers in `src/modules/calendar/{grid,timing,layout}.ts`, unit-tested across daylight saving.
- **Share images:** Calendar → **Share** (`/calendar/share`): pick month, calendars, optional headline + verse; previews and PNG downloads for **Post 4×5** (1080×1350), **Story 9×16** (1080×1920), **Slide 16×9** (1920×1080), in the brand style (deep-water pattern, Montserrat month, sand grid, colored bars, legend). Weekly repeats fold into "Every Sunday · 10 AM". Drawn by `next/og` at `GET /calendar/share/image` — a route handler (an exception to "no CRUD routes": it returns image bytes) that checks `calendar.view`. Fonts (OFL) live in `assets/fonts/`; church address/website in `src/modules/calendar/share/church.ts`.
- **Audit:** `event.created / updated / deleted`, `calendar.created / updated / archived / restored`.
- **Next parts:** week/day views + drag to move; repeating events; then rooms & approvals (step 8).

## 28. Brand color refresh (Dec 9, 2026)

- **Backgrounds:** dark mode is Deep Water (not near-black) and light mode is warm Sand, both with a faint HC pattern and a soft teal/coral glow (`.hc-app-bg` in `globals.css`). New tokens `hc-sage` and `hc-plum` round out the palette (same as the calendar swatches).
- **Home:** Deep Water welcome banner (`.hc-hero`) with the greeting in Source Serif italic, today's date and quick buttons (Calendar teal, People coral, Services sunshine, My profile), each shown only with access. Cards take a `tone` and get a brand color stripe + icon chip.
- **Everywhere:** page titles show a colored icon chip per module; Browse tiles use the palette; initials circles get a steady brand color per person; status badges are Visitor sunshine, Member teal, Serve Team coral.
- **Text on color** is always Deep Water or white, whichever reads better (sunshine/teal/coral/sage take Deep Water).

## 29. Step 7 part 2 — Week & Day views, drag to move, repeating events (Dec 9, 2026)

- **Views:** Month / Week / Day / List. Week and Day are an hour grid (scrolls to 7 AM), with all-day and multi-day events in a row on top, overlapping events side by side, and a coral "now" line on today. Tapping a date number in Month opens that day. Links use `?view=week|day&date=YYYY-MM-DD`.
- **Drag to move** (`event.update`): with a mouse, drag the event; on an iPad or phone, press and hold for a moment, then drag. It snaps to 15 minutes and keeps the event's length (`moveEventAction` → `_moveEvent`, audit `event.moved`). Services aren't draggable; they move from their own page. Dragging one event of a repeating series moves only that one.
- **Tap an empty time** (`event.create`) to start a new one-hour event at that time (`/calendar/new?date=&time=`).
- **Repeating events:** options are every day, every weekday, weekly, every 2 weeks, monthly on the "2nd Tuesday", monthly on day N, yearly, or custom weekdays. Every series ends, either on a date or after N times; the cap is 200 events or 2 years. Each date is stored as its own row (`recurrence_parent_id` points to the first one, which also holds an RRULE-style `recurrence_rule`; `original_starts_at` records the date it was first given). This keeps reads, the share images and later room bookings simple.
- **Editing or deleting a repeating event** asks: *This event* / *This and following events* / *All events*. "Following" ends the old series the day before and starts a new one. "All" rebuilds from the first date, shifted by however far this date was moved. Old rows are soft-deleted.
- Code: `recurrence.ts` (rules, dates, labels), `occurrences.ts` (form → timings, safe across daylight saving), `timegrid.ts` (hour layout), `components/time-grid.tsx` (client: gestures only). Migration `20261219000000_event_recurrence` (additive).

## 30. Step 8 — Rooms & approvals (Dec 9, 2026)

- **Rooms & equipment** (`resources`, `event_resources`; RLS on both): name, room or equipment, seats, notes; archive instead of delete. `/calendar/rooms` lists them (anyone with `calendar.view`); `calendar.manage` adds/edits/archives. Each room has a schedule page (`/calendar/rooms/[id]`, next 8 weeks). Production starts with **no rooms** — the church adds its own.
- **Booking:** pick rooms on the event form (chips). A booking covers every date of a repeating event. An event with no end time holds its rooms for an hour.
- **Clashes warn, not block:** saving checks every date against other live, not-turned-down bookings (`rooms/conflicts.ts` pure, `rooms/check.ts` DB). The form lists who has the room and offers **Book anyway**; dragging into a booked slot asks "Move it anyway?". Overrides are counted in the audit log (`roomConflictsOverridden`). Back-to-back events don't clash.
- **Approvals** (`events.approval_status` pending/approved/rejected, `approved_by_user_id`, `approved_at`, `approval_note`): admins turn on **Require approval** per calendar (`calendar.require_approval`). Events there from people without `event.approve` (manage-level Calendar access) start **pending**; an edit or drag by them sends an approved event back to pending (`approval.ts`). Approvers' own events skip the wait.
- **Pending** events show striped with "Pending" in every view, never on share images (`approvedOnly`). **Turned-down** events leave the calendar; the requester sees the reason on the event page and can edit to ask again. Turning approval off approves anything waiting.
- **Approvals queue** `/calendar/approvals` (`event.approve`): one card per event/series with requester, dates and rooms; Approve (all dates) or Turn down with an optional reason. Badge in the calendar toolbar and a "Waiting for approval" card on Home. Audit: `event.approved`, `event.rejected`, `calendar.approval_on/off`, `resource.*`.
- **Later:** email the requester when decided (needs Resend SMTP); room setup/teardown buffers if wanted.

## 31. Step 9 — Registrations / sign-ups (Dec 9, 2026)

- **Connected to the calendar:** sign-ups belong to a calendar event (`registrations.event_id` unique). Turn them on with **Take sign-ups** on a new event's form (lands on the settings page) or the button on any event page. The event page shows a **Sign-ups** card (spots taken, Sign up, Who's coming, Settings); events taking sign-ups carry a ticket icon in Month, Week, Day and List. Services don't take sign-ups. A repeating event's sign-ups go on its first date. Sign-ups open only once an event is **approved** (§ 30).
- **Tables** (all with RLS): `registrations` (capacity in people, waitlist on/off, opens/closes, mode person|family, cost in cents — display only, instructions, closed by hand, soft delete), `registration_questions` (short answer / pick one / yes-no, required, order, hide instead of delete), `registrants` (one row per person per registration; status confirmed / waitlisted / cancelled; `group_id`; who signed them up), `registration_answers`.
- **Rules** (`rules.ts`, pure + unit-tested): window (pending → closed by hand → not yet → ended; closes at the event's start by default); a group (one person, or a family in family mode) is confirmed or waitlisted **as a whole**; newcomers never jump the line; when spots open, the waitlist moves up in order, each next group that fits (`promotable`). Leaders can "Let in" past capacity.
- **Who:** members sign up themselves and their household (`familyFor`: households where they're head / spouse / adult) at `/registrations/[id]`; they see only their own family's sign-ups. Leaders per § 11 grants (see docs/04 `registration.*`). Roster `/registrations/[id]/roster`: answers need `registration.edit`; **children are hidden** (name and answers) without `people.read_minors`, and only admins/staff can add a child. No medical questions — the settings page says so (medical/allergy notes get their own protected home later).
- **Safety:** each sign-up locks the registration row (`SELECT … FOR UPDATE`) so two people can't both take the last spot (tested). Audit: `registration.created/updated/closed/reopened/deleted`, `registrant.signed_up/added/cancelled/confirmed`.
- **Pages:** `/registrations` (list; Browse tile now live), sign-up page, roster with name search to add people, settings + questions. Home gets a **Sign-ups** card (open ones, and ones your family is in).
- **Email:** confirmation on sign-up and "you're off the waitlist" go out through Resend (`src/lib/email/send.ts`) **only once `RESEND_API_KEY` is set in Vercel** — until then nothing is sent and everything else works.
- **Later:** online payment (cost is shown, paid at the event); per-date sign-ups for repeating events; check-in.

## 32. Step 10 — Sharing: public event pages, calendar feeds, event pictures (Dec 9, 2026)

- **What's public is a choice:** `calendars.is_public` (default **off** — everything stays private until an admin or staff member taps **Make public** in Calendar → Calendars; perm `calendar.publish`, audited `calendar.made_public/private`). Any event can still be kept private with **Hide from the public page** (`events.hide_from_public`). Only **approved**, non-deleted events on public, active calendars go public (`src/modules/sharing/public.ts`); old services with no calendar follow the Services calendar.
- **What leaves:** event name, date/time, location, description, calendar name/color, and whether sign-ups are on. Never who added it, rooms, rosters or anything about people (tested).
- **Public pages** (route group `(public)`, no sign-in; `/events` and `/feeds/` added to the proxy's public list): `/events` (next 3 months, calendar chips, Subscribe button) and `/events/[id]` (Add to my calendar, Share, Directions, Sign up → the signed-in sign-up page). Link previews use the square picture (Open Graph).
- **Feeds** (`src/modules/sharing/ics.ts`, pure, RFC 5545 escaping/folding, all-day as local dates): `/feeds/church.ics` (all public calendars) and `/feeds/<calendarId>.ics`; last 30 days through the next year; refresh hint 1 hour. `/events/[id]/ics` for one event. Feed links with Copy buttons on the Calendars page.
- **Event pictures:** `GET /events/[id]/image?format=square|story` (1080×1080, 1080×1920) via `next/og`, brand look shared with the month images (`calendar/share/assets.ts`). Public events: anyone; others: signed-in people with `calendar.view` (for previews). Each event page has **Share** → `/calendar/events/[id]/share`: public link (or why it isn't public yet), previews and Save buttons.
- **Later:** private feed for staff (every calendar) with a personal secret link; the congregation app's Events tab will reuse these reads.


## 33. Step 11 — Congregation app (Dec 10, 2026)

- **Where:** `/my` (`src/app/my/`), opened at `my.heartcitychurch.net` — the proxy sends `/` on a `my.` address to `/my`. Same project, same sign-in, same database.
- **Tabs (pastor, Dec 10 2026): Home, Giving, Media, Events, Serving** (`CONGREGATION_NAV`). **My profile** and **My family** live in the account menu (top right). **Groups** isn't a tab (five is the most a phone bar holds comfortably): it's a card on Home and on Events, opening `/my/groups` ("Coming soon" until the Groups module).
- **Who goes where:** members (`role = member`) are sent from any leader-app address to the matching congregation page (`src/lib/congregation.ts` `memberDestination`: `/registrations/<id>` → `/my/signups/<id>`, own profile → `/my/profile`, households/people → `/my/family`, everything else → `/my`). The proxy passes the opened path in `x-hc-path`. Every other role stays in the leader app and can open `/my` from the account menu ("Congregation app"); `/my` has "Leader app" back.
- **Home:** greeting, quick links (Give, Watch, Events, Serve), your sign-ups, Serving (when scheduled), Coming up (3 weeks), Groups.
- **Giving:** "Give now" opens the church's giving page from the `GIVING_URL` setting (https only; `src/lib/giving.ts`) — no card data ever touches the app. Until it's set the tab says "Online giving is coming soon". Giving history, year-end statements and recurring gifts show as "Coming soon". (Provider changed to Planning Center Giving — see § 34.)
- **Media:** sermons from YouTube — see § 34.
- **Events:** sign-ups, then the **church calendar** (next 3 months of events on **public** calendars only — internal events never show), Groups card, Subscribe link. Event page `/my/events/[id]` and sign-up page `/my/signups/[id]` reuse the shared `EventDetail` / `SignupDetail` (also used by `/events/[id]` and `/registrations/[id]`).
- **Serving:** every upcoming assignment with Accept / Decline (`AssignmentList`, `assignment.respond`).
- **Family** (`/my/family`, account menu): `getMyFamily` (`src/modules/congregation/queries.ts`) — you and your own household only, every row checked with `people.read`; **no directory** (pastor, Dec 9). Grown-ups get **Edit** on children (`household.family_edit`) and **Add a child**; your own row edits at `/my/profile/edit` (`people.update`). Children's contact details aren't shown.
- **Profile** (`/my/profile`, account menu): your record, photo (when storage is on), Edit my info, password, sign out.
- **Forms return to the app:** person/family/add-child forms and sign-up Cancel accept a `returnTo` that must be a plain `/my…` path (`safeMyReturn`, tested against off-site tricks).
- **Installable:** two manifests (`/manifests/leaders.webmanifest`, `/manifests/my.webmanifest`, `src/lib/pwa.ts`) with separate ids/scopes so they install as two apps. Icons drawn from our HC mark at `/icons/<app>-<size>.png`: **leaders = Deep Water mark on Coral** (pastor's pick), congregation = white mark on Teal. Home-screen names: "HC Leaders" and "Heart City".
- **No new permissions** — the congregation app only uses existing rows (`people.read/update`, `household.family_edit`, `registration.signup`, `assignment.respond`).
- **To go live on the real address:** add `my.heartcitychurch.net` (and `leaders.heartcitychurch.net`) in Vercel → Domains and the DNS records at GoDaddy (§ 7 item 3). Until then the app works at `<vercel address>/my`.

## 34. Media: YouTube sermons; giving through Planning Center (Dec 10, 2026)

- **Sermons:** the church's YouTube channel **@heartcitychurch1280** (channel id `UC-I0bKTZ2gvvHpTj89P9jVg`, `src/modules/media/sermons.ts`). We read YouTube's public video feed — newest 15 videos, no account or key — cached 30 minutes, so a new upload shows up on its own. Pure parsing in `src/modules/media/youtube.ts` (tested against a real copy of the feed): series from titles ("The Table | pt 5" → "The Table"), the same message posted twice (livestream + edited) is shown once (newest).
- **Media tab** (`/my/media`): Watch live (YouTube live link), latest message playing in the app, recent messages grouped by series, link to the full channel, Podcast "coming soon". `/my/media/[id]` plays one message — only ids from the church's own feed. Player uses privacy-enhanced `youtube-nocookie.com`. Home shows a **Latest message** card.
- **Older messages:** the free feed only has the newest 15. A full sermon archive needs a YouTube Data API key (later, saved in Vercel, never in code).
- **Giving provider:** the church gives through **Planning Center Giving** (pastor, Dec 10 2026), replacing the roadmap's Overflow plan. Give button = Church Center giving page: set `GIVING_URL=https://heartcitytx.churchcenter.com/giving` in Vercel. **Later:** each person's giving history and year-end statements via the Planning Center Giving API (needs a Planning Center app key in Vercel; donors matched by `people.pco_id`).

## 35. Congregation app: warm, light look (Dec 10, 2026)

The pastor felt the congregation app was too dark ("mainly black and blue") and asked for something warmer, more modern and closer to heartcitychurch.net, keeping our brand colors and fonts.

- **Always light.** `/my` is wrapped in `.hc-warm` (`globals.css`), which sets light tokens (cream/sand background, white cards, Deep Water text) and turns off the `dark:` variant inside it. The leader app keeps its light/dark toggle; the congregation app hides it.
- **Website look:** white rounded cards (`.hc-card`, 20px corners, soft shadow), thin colored top bands (teal / coral / sunshine), coral call-to-action buttons, Deep Water solid buttons, serif italic teal for greetings and scripture.
- **Home:** greeting, latest-message hero picture with a Watch button, 2×2 tiles (Give, Sermons, Events, Groups), swipeable "Coming up" cards, your sign-ups, serving, "Join us this Sunday" with directions.
- **Giving:** warm coral-to-sunshine card with the scripture and a large Give now button; giving history / statements / recurring listed as "Soon".
- **Media:** Watch live button, latest message, each series as a swipeable row.
- **Bottom bar:** light, full width; the active tab is bold with a coral marker.
- Shared pieces in `src/modules/congregation/components/ui.tsx` (`Section`, `DateBlock`, `Tile`, `Badge`). No data, permission or database changes.

## 36. Event pictures + the Menu (Dec 10, 2026)

**Event pictures.** `events.image_key` (additive migration) holds the storage key of a 16:9 JPEG. On a leader's event page (`/calendar/events/[id]`) anyone with `event.update` sees **Event picture → Add / Change / Remove**; the phone crops to 16:9 and re-draws the picture (which drops location data), the server checks it's a JPEG ≤ 1.5 MB (`src/modules/calendar/image-actions.ts`, audited as `event.image_changed` / `event.image_removed`). A repeating event shares one picture across every date, and rebuilding a series keeps it. Old files are deleted once no live event uses them. Pictures are shown through short-lived signed links (`src/lib/storage/image-url.ts`). Pictures are **optional** (pastor, Dec 10): an event without one keeps the plain look (thin calendar-color band + date block), never a placeholder graphic. Only leaders/admins with `event.update` can add or change pictures, and only in the leader app; the congregation app has no way to change them. Until file storage (`STORAGE_*`) is set up in Vercel, the picker shows a note.

**Congregation app.** Events with a picture show it (`EventCard` in swipeable rows, `EventRow` in lists); events without one show the date-block card. The Events page reads "What's happening / Upcoming events". Groups (still coming soon) has a coral-to-sunshine graphic card; when Groups is built, each group gets an optional picture the same way (as in Planning Center today).

**Navigation.** The five tabs stay, now in a slim floating pill at the bottom. The header has a round **Menu** button that opens a full-screen menu like the website: big links (Home, Giving, Media, Events, Serving, Groups), then My profile, My family, Watch live, Directions, Our website, Leader app (non-members), Password, and Sign out (`src/components/shell/congregation-menu.tsx`). No new permissions.

## 37. Groups (Dec 10, 2026)

**Data.** Additive migration `20261224000000_groups`: `group_types`, `groups` (name, type, description, when it meets, where, optional `image_key`, `join_mode` open / request / closed, `is_listed`, soft delete) and `group_members` (person, role leader / member, status active / pending). RLS is on for all three. New module grant `groups` (Admin → Users) and module `src/modules/groups/` (pure `rules.ts`: what joining does, which roster rows a viewer may see).

**Pastor's answers (Dec 10).** Joining is **set per group**: *Anyone can join* (in right away), *Ask to join* (a leader approves), or *Not taking new people*. **Roster:** group members see each other's names, phone and email; children (18 and under) still show only to admins/staff and their own family ("Plus 1 child in this group"). **Managing:** admins, staff and leaders with a Groups grant run every group; a group's own leaders (even members) run their group from the members app. Group pictures are optional, like events, and are changed **only in the leader app** (`group.edit`).

**Leader app** (`/groups`, Browse → Groups): groups sorted by type with people count, leaders, "N asking" and "Hidden"; New group and Types (`group.manage`); a group page with picture, details, Edit, requests (Approve / Decline), the roster (Make leader / Remove), "Add someone" search and Delete.

**Members app** (`/my/groups`): My groups, then "Find a group" by type (listed groups only). A group page shows details, leaders, Join / Ask to join (with checkboxes for your family), Leave / Cancel request, the roster once you're in, and — for the group's own leaders — requests, Remove, and a short form for description, when, where and joining. Home shows "My groups". Unlisted groups are seen only by people in them, their family and leader-app viewers.

**Permissions.** `group.view / edit / manage / lead / roster / join` (docs/04). Audited: group created / updated / deleted, joined / join requested / left, request approved / declined, member added / removed, role changed, picture changed / removed. Dev seed adds three types and Contend Men, Prayer Partners (led by the dev member) and Youth Group.

**Later (roadmap):** QR join, attendance, group events with RSVP, chat, dropped-attender report, Planning Center groups import.

## 38. Group page tabs + every Planning Center group setting (Dec 10, 2026)

The pastor asked for Planning Center's group layout and settings. This is the first of several PRs.

**Leader app layout.** `/groups/[id]` now has a header (picture, name, schedule, type, Public/Link only/Private, Accepting members) and tabs on the left (`src/modules/groups/components/group-tabs.tsx`). On a phone the tabs become one row you can swipe. The tabs are **Members** (requests, roster, Add someone), **Settings** (`group.edit`) and **Reports → Overview** (member counts, joined in the last 30/90 days, left in the last 90 days, newest members; children are counted only for people allowed to see them). Events, Resources, Automations and Attendance show "Soon". The old `/groups/[id]/edit` redirects to Settings.

**Settings cards** (each card saves on its own and shows "Saved"):
- **Basic info:** name and type.
- **Picture.**
- **Description & public page:** description, group contact email, whether people outside the group see the leaders' names and the meeting schedule.
- **Tags:** for example "Stage of Life: Young Adult". Tags are made under Groups → Tags (`group.manage`).
- **When & where:** a meeting pattern (weekly / every other week / monthly, day, start and end) that reads like "Meets weekly on Sundays from 7–8 PM", plus optional extra words. Location is in person (place name + street address) or online (an https link).
- **Joining & privacy:**
  - how people join (Ask to join is recommended / Anyone can join / Not taking new people) and a message for when it's closed (100 characters);
  - auto-close on a date (church calendar date) or once it has N people;
  - an email alert to the leaders and the group contact when membership goes over N (sent once, only when Resend is on);
  - who can find it: **Public** (in "Find a group"), **Link only** (not listed, anyone signed in with the link) or **Private** (only people in the group and leader-app viewers; a leader adds people);
  - **member list private:** members don't see each other; leaders and staff still do.

**Privacy rules.** People outside a group never see its street address or online link. They see the leaders and the schedule only when those are turned on.

**Members app.**
- "Find a group" has tag chips you can tap to filter.
- A group page shows the schedule, the location (with a maps link for the address, or a "Join online" button), the contact email, tags, and the closed message when the group isn't taking people.
- A group's own leader edits the description, when & where, and joining.

**Data.** Additive migration `20261225000000_group_settings`:
- new columns on `groups`;
- new tables `group_tags` and `group_tag_links`, with RLS on;
- groups that were hidden became `private`. `is_listed` is kept in sync (true means public).

**No new permissions:** Settings use `group.edit`, tags use `group.manage` / `group.edit`. New audit entry: `group.tags_changed`.

**Left out on purpose:**
- Rich-text descriptions: plain text with line breaks is safer.
- Planning Center's "let group leaders see the whole church database". Planning Center itself marks it "Not recommended", and it conflicts with least-privilege and the children's-data rules.

**Next PRs:** group events (RSVPs, guests, reminder emails, meeting schedule defaults) and attendance (leader reminders, Attendance report); Resources (files and links); group chat; Automations.


## 39. Group events, RSVPs, reminders + attendance (Dec 10, 2026)

The second Planning Center groups PR. **Decided (pastor, Dec 10):** group meetings are **separate from the church calendar**. Only the group, its families and leader-app viewers with Groups access see them. They never show on `/calendar`, `/events` or the feeds.

**Data.**
- New tables `group_events`, `group_event_rsvps` (yes / maybe / no + guests) and `group_event_attendance` (attended true/false per person), all with RLS on.
- Event defaults on `groups`: `reminder_days_before`, `ask_rsvp`, `allow_guests`, `attendance_reminder`.
- Migration `20261226000000_group_events`.

**Pure rules** are in `src/modules/groups/events-rules.ts`:
- `meetingDates`: monthly means the same nth weekday, and months without one are skipped.
- `rsvpCounts`, `reminderDue`, `attendanceNudgeDue` (within 7 days after the meeting) and `attendanceRate`.

**Who does what.** No new permissions; the existing ones carry it.
- **Plan, edit, cancel or delete events and take attendance:** `group.lead`, meaning the group's own leaders plus Groups edit/manage, admin and staff.
- **Default reminder, RSVP and guest settings:** `group.edit`, under Settings → Event defaults.
- **RSVP:** `group.join`, for yourself or a child in your family. Only active members can answer, and only before the event starts. Guests are counted only when the event allows them.
- **Attendance:** only after the event starts. A leader who can't see children leaves their rows untouched.
- **Audited:** `group.event_created/updated/canceled/restored/deleted`, `group.events_added` and `group.attendance_taken`.

**Leader app.** The **Events** and **Attendance** tabs are now live.
- **Events tab:**
  - **Add the next N meetings** from the group's schedule. Dates that already have an event at that time are skipped.
  - **New event**.
  - Upcoming and past meetings.
- **Event page:** RSVP counts, the attendance list (people who said yes start ticked), a visitor count, Edit, and Cancel or Delete.
- **Attendance report:** the last 12 meetings, average attendance, the average share of members who came, and a per-person list showing the fewest visits first.

**Members app.**
- `/my/groups/[id]` shows "Coming up" to people in the group.
- `/my/groups/[id]/events` and `/events/[eventId]` let members answer Yes, Maybe or No for themselves and their children.
- Group leaders plan meetings and take attendance there too.

**Emails.**
- `GET /api/cron/group-reminders` runs every day at 14:17 UTC (`vercel.json`) and calls `runGroupReminders`:
  - an RSVP reminder N days before the event to members with an email;
  - an attendance nudge to the leaders after a meeting with no attendance taken.
- Each email is sent once: the row is claimed before sending.
- The route needs `CRON_SECRET` in Vercel (Vercel sends it as a Bearer token) and sends nothing until `RESEND_API_KEY` is set.

**Still to come:** Resources (files and links), group chat (safety questions first, especially for youth groups) and Automations.

## 40. Speed: taps feel instant (Dec 10, 2026)

The pastor reported lag when tapping around. Before any page showed, each tap waited on three back-to-back checks with Supabase Auth: the proxy, the layout and the page each called `getUser()`. Several reads, such as the church's time zone, also ran more than once, and nothing showed on screen until the whole page was ready.

- **One verified sign-in check per request.** `getCurrentUser()` is wrapped in React `cache()`, so the layout, page and queries share one `getUser()` call and one set of user lookups. `getChurchPlace()` is cached the same way.
- **Proxy reads the cookie.** `src/lib/supabase/proxy-session.ts` uses `getSession()`. It only contacts Supabase when the token needs refreshing. This is just the "send signed-out people to /sign-in" gate. Authorization is unchanged: every page and action still verifies the token through `getCurrentUser()` → `getUser()`. A cookie that Supabase rejects is sent to `/sign-in` there.
- **Loading screens.** `loading.tsx` in `(app)`, `my` and `groups/[id]` shows a pulsing placeholder (`src/components/shell/page-loading.tsx`) the moment someone taps, inside the app's frame.

Not changed: the Supabase plan or region, and the Vercel region. If pages are still slow, check next that the Vercel Functions region matches the Supabase region (US East).

## 41. Group resources: files and links (Dec 10, 2026)

The third Planning Center groups PR. Each group gets a **Resources** tab in the leader app and a Resources page in the members app (`/my/groups/[id]/resources`, linked from the group page).

**Data.**
- New table `group_resources` (RLS on), migration `20261227000000_group_resources`.
- Each row has a kind (link / file), a name, an optional description and a visibility: **Everyone in the group** or **Leaders only**.
- For a link it holds an https URL. For a file it holds the storage object key, original file name, type and size. File URLs are never stored.

**Who does what.** No new permissions.
- **Add, change or remove:** `group.lead`, meaning the group's own leaders plus Groups edit/manage, admin and staff.
- **See "Everyone in the group" items:** the same people who see group events (members, their families' parents, leaders and leader-app Groups viewers).
- **See "Leaders only" items:** `group.lead`.
- **People outside the group:** see nothing.
- **Audited:** `group.resource_added/updated/deleted`.

**Files** (`src/modules/groups/resource-actions.ts`, pure rules in `resources-rules.ts`).
- **Allowed:** PDF, pictures (JPEG/PNG/HEIC/WebP), Word, Excel, PowerPoint, Keynote, Pages, text, MP3/M4A, up to **25 MB**. The type comes from the file's extension, not from the browser.
- **Upload flow** (the bytes never pass through our server):
  1. `startResourceUploadAction` checks permission and the file, then returns a 10-minute signed PUT link. The type and exact size are part of the signature.
  2. The browser uploads the file straight to the private bucket.
  3. `saveResourceFileAction` checks that the key belongs to this group and that the stored object's size and type match, then writes the row. A mismatched upload is deleted.
- **Opening a file:** `GET /api/group-resources/<id>` checks access, then redirects to a 5-minute signed download link that saves under the original name.
- **Removing** a resource also deletes its file.
- **Until file storage is set up** (`STORAGE_*` env vars, § 19), the File option explains that files come later. Links work now.
- **Upload leftovers:** a file whose save step never ran (for example, the phone lost its connection) stays in the bucket with no row.

**Not built:** folders, version history and download counts.

**Still to come:** group chat (safety questions first, especially for youth groups) and Automations.

## 42. Group chat (Dec 10, 2026)

**Decided (pastor, Dec 10):**
- **Students:** in any group with someone **18 or under**, only the group's leaders post. These work as announcements; everyone else in the group reads.
- **No private messages.** There is one chat per group.
- **Admins and staff can read any group's chat.** Members are told so on the chat page, and each staff visit to a chat they're not part of is logged.
- **Notifications:** the pastor wants new messages to appear as **app notifications** (push). That is the next PR (§ 43). This PR sends no notifications.

**Data.**
- New tables `group_messages` and `group_message_reports`, with RLS on; migration `20261228000000_group_chat`.
- When a message is removed, its row keeps the text and gets `deleted_at` and `deleted_by_user_id`. Everyone sees "Message removed"; only staff see what it said.

**Rules** (pure `chat-rules.ts`, loaded by `chat-access.ts`):
- **Read:** the group's active members and leaders, parents of a member (family), and admins or staff (`group.chat_oversee`, new permission, admin + staff only).
- **Post:** the group's own leaders, plus its active members unless the group has someone 18 or under. Staff who aren't in the group read but don't post. Leader-app Groups grants don't give chat access by themselves.
- **Remove:** your own message. Group leaders and staff can remove any message. Audited as `group.message_removed`.
- **Report:** anyone who can read. Staff get an email (when email is on). Leaders and staff see "Reported", and staff mark it handled. Audited as `group.message_reported` and `group.report_resolved`.
- **Staff oversight read:** audited as `group.chat_viewed`, at most once per person per chat every 30 minutes, because the page refreshes itself.

**Screens.**
- Leader app: a **Chat** tab on each group.
- Members app: a "Chat" card on the group page opens `/my/groups/[id]/chat`.
- The page refreshes quietly every 15 seconds while it's open, but not while someone is typing.
- Messages can be up to 2,000 characters.

**Not built:** pictures in chat, reactions, editing a sent message, and read receipts.

## 43. App notifications (Dec 10, 2026)

New group chat messages pop up on the phone as an **app notification**, like a text. Tapping one opens that chat.

**Who gets one:** everyone who can read the chat and has turned notifications on: the group's active members and leaders, plus the parents (adults in the household) of any member who is 18 or under. Not included: the person who wrote it, anyone who **muted** that chat, and staff who only oversee.

**Turning it on (each person, each device):** on any group's Chat page, a "Notifications" card has a **Turn on** button. On an iPhone or iPad, this only works after **Share → Add to Home Screen** and opening the app from that icon (Apple's rule); the card says so. Each chat also has **Mute**.

**Church setup (once, admin):** Account settings → Notifications → **Make notification keys**, then add the two keys in Vercel (Settings → Environment Variables, Production) as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, and redeploy. The keys are shown once and never stored by the app. Optional `VAPID_SUBJECT` (default `mailto:info@heartcitychurch.net`). Until then, the Turn on button says notifications aren't switched on yet.

**How it works.**
- Tables `push_subscriptions` (one row per device; endpoint unique, reassigned when a device signs in as someone else) and `group_chat_mutes`, RLS on; migration `20261229000000_push_notifications`.
- `src/modules/notifications/`: `config.ts` (env), pure `payload.ts` (short text, link limited to our own pages), `send.ts` (`web-push`; devices the push service reports gone, 404/410, are deleted), `chat-notify.ts` (recipients), `actions.ts`.
- Posting a message sends notifications after the response (`after()`), so posting stays fast.
- `public/sw.js` shows the notification and opens the chat. It does no caching.
- Notifications show the group name and "Name: first 140 characters".
- New perms `notifications.subscribe` (everyone, own devices only) and `notifications.setup` (admin; audited `notifications.keys_made`, without the keys).

**Not built:** notifications for anything but chat (events, sign-ups, assignments), quiet hours, and a per-person list of devices.

## 44. Group automations (Dec 10, 2026)

**Decided (pastor, Dec 10):** three automations, set per group: **tag on join**, **welcome message**, and **tell leaders about requests**. Filling a group from a saved list was not chosen. (If it's added later: add people only, never remove.)

**Tag on join** (leader app → group → **Automations**; staff with `group.edit` + `tags.apply`):
- Choosing a tag gives it to everyone already in the group, and to each person who joins later. This happens when someone joins an open group, when a request is approved, or when staff add someone.
- The tag comes off when they leave, are removed, or the group is deleted, **unless** another group they're still in gives the same tag. That group then "keeps" it.
- Tags given **by hand** are never taken off. `person_tags.source_group_id` records which group gave a tag; it is null for tags given by hand.
- Switching to another tag takes the old one off (only where this group gave it) and gives the new one. Choosing "No tag" takes it off. Audited as `group.join_tag_set` with counts.
- Archived tags can't be chosen, and an archived join tag isn't given.

**Welcome** (group's own leaders in the members app, or staff in the leader app; `group.lead`):
- Off by default.
- When someone becomes an active member, they get an email and an app notification with the group's welcome note, when and where it meets, and a link to the group. Leaders added by staff don't get one.
- For anyone 18 or under, the welcome goes to the grown-ups in their household instead ("Ellie joined Youth").

**Request alerts** (same people; **on by default**):
- When someone asks to join, the group's leaders get an app notification and an email. The group's contact email gets the email too.
- Children are never named, only counted ("Sam Lee asked for 1 child to join"), because a group's own leaders may not see children (§ 37).

**How it works.**
- New columns `groups.join_tag_id`, `welcome_on`, `welcome_message`, `notify_leaders_of_requests`, and `person_tags.source_group_id`. Migration `20261230000000_group_automations` (additive).
- Code: `src/modules/groups/automations.ts` (tags, recipients, sending) and pure `automation-rules.ts` (wording).
- Messages go out after the response (`after()`) and never fail the action. Email needs `RESEND_API_KEY`; notifications need the § 43 keys.
- No new permissions.

**Not built:** filling a group from a saved list, automations on leaving (for example, a goodbye message), and anything beyond groups.

## 45. QR code join (Dec 10, 2026)

**Decided (pastor, Dec 10):**
- A first-time guest who scans a code and has **no church record** types their name (and phone, if they like) and gets a **Visitor** record. Staff can merge it later if it turns out to be a duplicate.
- **Group leaders and staff** can show and print a group's code.

**The code** opens `/my/groups/<id>?ref=qr` in the members app. Leader-app addresses (`leaders.…`) point at `my.…`.
- People who aren't signed in go through sign-in and come back to the group (`?next=`).
- Anyone can sign in with their email; new accounts start as members (§ 12).
- **Private** groups have no code, because only a leader can add people to them.

**Where:**
- Leader app: group → **QR code** tab (`group.lead`).
- Members app: group leaders tap "Show QR code to join" on their group page (`/my/groups/<id>/qr`).
- Each screen shows the code with three buttons: **Download poster** (letter-size PNG with the HC mark, group name and meeting time), **QR code only** (PNG for bulletins and slides) and **Copy link**.
- The code is made on the server (`qrcode` library, `src/modules/groups/qr.ts`) and drawn by the browser. Nothing is stored.

**First-time guests** (`src/modules/people/self-record.ts`):
- On a group page, an account with no record sees a short form: first name, last name, phone (optional). One tap creates their record and joins, or asks to join, under the group's usual rules.
- The record gets the default campus, the **Visitor** status and the account's email, and is linked to the account. Audited as `person.self_created`.
- New permission `people.create_self`: true only while the account has no record, so it can't be used to make a second one. A stale session is refused (Conflict).

**Not built:** a code for the whole church or for events, scan counts, and merging duplicate people (staff do that by hand for now).

## 46. Duplicate merge (Dec 10, 2026)

Two records for the same person (from the Planning Center import, a QR sign-up, or typing someone in twice) can be combined into one. Admins and staff only (new perm `people.merge`).

**Finding them:** People → **Duplicates** lists likely pairs, most likely first (up to 100). Pure rules in `src/modules/people-merge/duplicates.ts`:
- **Same name** (first name or "goes by", plus last name; case and accents ignored) is suggested. A matching email, phone (last 10 digits) or birthday makes it likelier.
- **Same first name with the same email or phone** catches a changed last name.
- A shared email or phone **alone** is not enough, since families share them. **Different birthdays** mean two people (a parent and child named alike).
- **Not the same person** hides a pair for good (`person_duplicate_dismissals`, RLS on).
- From any profile, **Merge** shows that person's suggestions and a search to pick the other record.

**Merging** (`/people/merge?keep=&other=`, `src/modules/people-merge/merge.ts`, one transaction):
- The two records appear side by side, with **Swap** to keep the other one instead. Each detail that differs gets a choice: name, goes by, email, phone, birthday, gender, marital status, anniversary, join date, status, address, photo. The default keeps the kept record's value and fills its blanks from the other (pure `plan.ts`).
- **What moves over:** household and family roles, notes, tags, custom fields, serving spots, sign-ups, groups, group RSVPs and attendance, and the sign-in account and Planning Center ID if the kept record has none.
- **When both have the same thing**, the kept record's stays, unless the other's is better: active over asking, leader over member, signed up over cancelled.
- **Both have a sign-in account:** refused. Remove one account first.
- **The other record** is soft-deleted with `people.merged_into_id`, and its old details stay as history. Old links to it go to the kept record. If both had a Planning Center ID, the dropped one is noted in the audit log. Audited as `person.merged` with what moved.
- There is no undo button. The hidden record's details and the audit entry are there if a merge has to be put back by hand.

**Not built:** merging three or more at once, merging households, and automatic merges.

## 47. Volunteer scheduling, part 1 (Dec 10, 2026)

Teams, rosters, blockout dates, warnings while scheduling, and messages to volunteers. Built on the existing service plans (`service_plan_assignments`, one person per position per service).

**Pastor's decisions:**
- **Who schedules:** admins, staff, and leaders with **Services: edit**. This is the existing `serviceplan.assign` permission.
- **What volunteers see:** the **first names and positions of the adults** serving with them that day. Anyone 18 or under, and anyone who declined, is never shown.
- **Messages:** an email and app notification when someone is scheduled; a reminder **2 days before**, only if they accepted; when someone declines, everyone who schedules is told.

**Serve teams** (`/services/teams`, + `/[id]`; a "Serve teams" button on Services). These use the existing `ministries` and `team_positions` tables.
- A team has positions.
- Each position has a roster of people who can serve it (`position_volunteers`, RLS on).
- Adding, renaming, archiving and restoring teams or positions needs the new perm `team.manage` (admin; staff and leaders with Services: **manage**). Archiving a team or position is audited.
- Filling rosters needs `serviceplan.assign`.
- Schedulers see adults' names even without People access; children appear only for admins and staff (`people.read_minors`).

**Blockouts** (`blockouts`, RLS on): whole days in church time, first and last day included, with an optional note.
- Volunteers add their own on **Serving → Dates I can't serve** (`/my/serving/blockouts`). This needs the new perm `blockout.edit`: everyone for their own dates; admins and staff for anyone (there's no screen for editing someone else's yet).
- A blockout can't end before it starts, can't be entirely in the past, lasts at most a year, and must start within two years.

**Scheduling a service** (`/services/[id]`, for `serviceplan.assign`) replaces the old single "Assign someone" form with a board.
- Every active position appears, grouped by team, showing Open / Waiting / Accepted / Declined.
- Each open (or declined) position has a picker listing **that position's roster first**, then everyone else.
- Names carry warnings (pure `src/modules/scheduling/rules.ts`):
  - blocked out
  - already in another position on this service
  - serving another service that day
  - declined this
  - served 3 or more times in the last 4 weeks
- "Blocked out this day" lists who's away.
- Warnings never stop you; they're there to help.
- A leader can't schedule a child: the action refuses (`_assignPerson`).

**Messages** (`src/modules/scheduling/notify.ts`, sent after the response with `after()`):
- **Scheduled:** an email (needs `RESEND_API_KEY`) and app notification (needs the notification keys) asking the person to accept or decline. For someone 18 or under, their household's grown-ups get it too ("Ella is scheduled…"). It isn't re-sent when you re-pick someone who hasn't replied yet.
- **Reminder:** two church-days before, only to people who accepted, sent once (`service_plan_assignments.reminder_sent_at`). It runs in the existing daily job (`/api/cron/group-reminders`, needs `CRON_SECRET`), because Vercel's free plan allows only a few daily jobs. App reminders go out even while email is off.
- **Declined:** an email and app notification to everyone with `serviceplan.assign`, except the person who declined, linking to the service. A child is called "a youth volunteer", never named.

**Volunteers' Serving tab:**
- Each spot shows "Serving with you" (adults' first names and positions).
- Accepted spots have **Can't make it?**, which declines and alerts the schedulers.
- A **Dates I can't serve** card links to blockouts.

**Duplicate merge** moves blockouts and roster spots too (no duplicate roster rows).

**Next parts (not built):** pick-your-replacement / swap requests, sign-up sheets ("serve where you're needed"), a multi-week matrix view, scheduling several people per position, rehearsal times, and leaders adding blockouts for someone.

## 48. Volunteer scheduling, part 2 (Dec 10, 2026)

**When someone can't serve.** Each serve team picks one of four settings (`ministries.decline_mode`). The pastor asked for the leader, replacement and open-to-team ways, after we looked at how Planning Center does it; the automatic one is the fourth way Planning Center offers.
- **Leaders find someone** (the default, same as part 1): leaders get an alert and schedule someone else.
- **Volunteer picks a replacement:** Decline or *Can't make it?* opens `/my/serving/[id]/decline`.
  - It lists teammates on the same position who are adults, free that day (not blocked out, not already serving) and not the person themselves, shown as "Mike T.".
  - Picking one hands them the spot as *waiting for reply*. They get the usual "you're scheduled" message, and leaders are told who's covering.
  - *Tell my leaders I can't make it* declines without picking anyone. Audited `serviceplan.assignment_replacement_chosen`.
- **Open to the team:** the declined spot is offered to every free adult on that position's roster by email and app alert ("first to say yes gets it"). They take it on **Serving → Open spots**. Leaders are told how many were asked.
- **Ask the next person automatically:** the app picks the free adult on the roster who has served least in 4 weeks (then by name), moves the spot to them as *waiting for reply* and messages them. Leaders are told who was asked. If no one is free, leaders schedule. Audited `serviceplan.assignment_auto_asked`.
- The pure rules are `eligibleForSpot`, `pickNext` and `outcomeLine` in `rules.ts`; the database side is `coverage.ts` (`handleDecline` runs right after any decline).

**Sign-up sheets** (`ministries.signups_on`, pastor: only their own positions):
- Team members see open spots (empty or declined) on positions they're on the roster for, in the next 8 weeks, on days they're free, at `/my/serving/open`.
- The Serving tab shows an "N open spots" card.
- *I'll take it* gives them the spot as **accepted**, and leaders are told. If two people tap at once, only one gets it (unique row / conditional update); the other sees "Someone just took this spot."
- New perm `assignment.claim` (anyone with a church record); the action checks the roster, the team setting and the day. Audited `serviceplan.assignment_claimed`.

**Adults only:** picking a replacement, being picked, open-spot alerts, sign-ups and automatic asks are all for adults. Leaders schedule anyone 18 or under.

**Team settings:** on `/services/teams/[id]`, a "When someone can't serve" card (four choices) plus the Sign-up sheets checkbox. Needs `team.manage`; audited `team.settings_changed`.

**Several weeks at once** (`/services/schedule`, `serviceplan.assign`):
- Positions down the side, the next 6 (or 12) services across.
- Each cell shows the person ("Mike T.") in green for accepted, gray for waiting or red for declined, or "Open".
- Children show as "Someone (hidden)" unless you can see children.
- Tap a date to schedule it. There's a "Schedule" button on Services and a "Next weeks" link on each service.

**Not built yet:** several people per position, rehearsal times, leaders adding blockouts for someone, and texting.

## 49. Members app Home redesign + prayer requests (Dec 11, 2026)

The pastor liked how a large church's app looks (big title, round buttons, a big picture card, swipe rows) and asked for that feel in our members app, built with our own name, logo, colors and icons.

**Answers (Dec 11 2026):**
- **Look:** follow the phone's setting. Light and warm in light mode; near-black with Deep Water cards in dark mode.
- **Round buttons:** Watch (sermons), Invite a friend, Ask for prayer.
- **Bottom bar:** Home, Groups, Serving, Giving. Events and sermons move onto Home; their pages still exist and open from Home and the Menu.

**What's built:**
- **Dark mode for `/my`.** `.hc-warm` gets dark tokens under `prefers-color-scheme: dark`. The `dark:` variant applies inside `.hc-warm` from the phone setting, while the leader app still uses the `.dark` class. New `text-hc-accent` color: dark teal on light screens, bright teal on dark. Theme colors for the browser bar follow the phone too.
- **Home** (`src/app/my/page.tsx`): greeting + "Heart City Church" title; pills Watch → `/my/media`, Invite (phone share sheet, `invite-button.tsx`; copies the message on computers), Prayer → `/my/prayer`; "Latest message" card; Ask-for-prayer and Sunday/directions cards; You're serving (answer from Home); Upcoming events (6 weeks, "Sign up" badge, "Calendar" link); Your sign-ups; Past sermons row.
- **Bottom bar** `CONGREGATION_NAV`: Home stays lit on events, sign-ups, sermons and prayer pages. The Menu lists Home, Events, Sermons, Groups, Serving, Giving, Prayer.
- **Prayer requests:** table `prayer_requests` (user, person, body ≤ 2000, wants_contact, prayed_at/by, archived_at; RLS on; moved by merge). Module `src/modules/prayer/` (pure `rules.ts`).
  - Members: `/my/prayer`: write a request, tick "I'd like someone to reach out", see your own with "Received" / "Prayed for". Five an hour.
  - Staff: `/prayer`: New / Prayed for / Archived; name links to the profile; phone + email shown when they asked for contact; Mark prayed for, Archive, Restore. Home card "Prayer requests" with the count of new ones.
  - Alerts: admins + staff get an app alert and email that say who sent it and whether they want contact, **never the words**.
  - Perms `prayer.submit` (everyone) and `prayer.manage` (admin + staff). Audit: `prayer.submitted` (no text), `prayer.archived` / `prayer.restored`, `prayer.viewed` at most every 30 minutes.

**Not built yet:** a prayer team role (requests go to admins + staff only), sharing requests with the congregation, a live-stream "We're live" banner on Home.

**Round 2 (pastor, Dec 11 2026):**
- **No greeting.** The Home title is **my.heartcitychurch** ("my." in teal).
- **Colors:** white background in light mode, true black in dark mode, so photos and brand colors pop. Cards are soft gray / charcoal, flat (no tan, no shadows).
- **Header:** round Menu button on the left; on the right one pill with the **bell** and your initials (profile). The bell's number = serving requests you haven't answered (`countMyAlerts`). The bell opens `/my/notifications`: Waiting on you (accept/decline), open spots on your teams, and turning on app alerts for this phone.
- **Church prayer group** (like the church's GroupMe): `groups.everyone` = a church-wide chat. Migration `20270104000000_church_prayer_group` creates **Heart City Prayer** (`id = church-prayer`, private, not in the finder, owned by the first admin). Every adult with a church record reads and posts without joining. Anyone 18 or under, and accounts not linked to a record, are left out (children stay protected). Group leaders + staff remove messages; people remove their own; reports work as in other chats. New messages alert every adult with a record (mute per person). Shown as a big card on Home and the Groups tab with the newest two messages; `/my/groups/church-prayer` opens the chat. Private requests still go through Ask for prayer (staff only). There's no screen to make another church-wide group yet.

## 50. Members Home round 3: Invite page, Check-in, quick links, join the prayer group, glass tab bar (Dec 11, 2026)

Pastor's requests (Dec 11 2026), built in our own words and artwork:

- **Invite page** `/my/invite` (the Invite pill opens it): several ways to invite someone, each a card that opens the phone's share sheet (`ShareButton`; on computers it copies the link):
  - the next upcoming public event with a picture (else one taking sign-ups), linking to its public page `/events/[id]`;
  - **Digital invite card** `/my/invite/card`: a big QR code for heartcitychurch.net with the Sunday time and address, to show someone in person (`src/modules/congregation/invite-qr.ts`, drawn as SVG on the server);
  - **Invite to a Sunday** (text + website);
  - **Send the Plan a Visit form** (Planning Center form);
  - **Share a message** (the latest sermon on YouTube).
- **Check-in** pill → `/my/check-in`: "coming soon" page for kids check-in (roadmap) so people learn where it will be.
- **Quick-link bubbles** on Home (swipe row): Ask for prayer, Sunday + directions, **Connect card**, **Heart City merch**, **Rent our building**. Links live in `src/lib/church-links.ts` and can be changed in Vercel without code:
  - `CONNECT_CARD_URL`: defaults to the church's Planning Center connect card (form 1166315, the one heartcitychurch.net/connect uses).
  - `PLAN_VISIT_URL`: defaults to form 1381987.
  - `MERCH_URL` (Printify store) and `FACILITY_RENTAL_URL`: **bubble hidden until set**.
  - Only `https://` links count.
- **Prayer group is now join-to-take-part** (this changes § 49):
  - The Heart City Prayer card shows on Home and in Groups for every adult, and for accounts with no church record yet. Children (18 and under) never see it.
  - Until you join, it shows what the group is, a **Join the prayer group** button and how many have joined. It shows no messages until you join.
  - Joining needs no approval (`_joinChurchChat`, permission `group.join` for yourself; audit `group.joined`). Someone with no record types their name, and a Visitor record is made for them (`people.create_self`, like the QR join).
  - Only people who joined read, post and get alerts. Staff can still read along (audited, as before).
  - "Leave the prayer group" is at the bottom of the chat.
  - The group doesn't show in "My groups" (it has its own card).
  - Migration `20270105000000_church_prayer_members` keeps everyone who already posted there as a member.
- **Bottom bar:** the Home tab shows the **HC mark** instead of a house. The bar and the header buttons use a frosted "liquid glass" look (`.hc-glass` / `.hc-glass-active` in `globals.css`, light and dark versions). The page scrolls underneath, blurred.
- Menu gained Invite and Check-in.
- No new tables or permissions.

## 51. Prayer partners (Dec 11, 2026)

The pastor wants people they pick, not only staff, to read the private prayer requests sent with **Ask for prayer**.

- New module grant **Prayer requests** (`AppModule.prayer`, migration `20270106000000_prayer_partner_grant`). It's set in **Admin → Users → Access to areas**, like People or Groups.
- Grants only apply to **Leader** and **Volunteer** accounts. To make someone a prayer partner: set their role to Volunteer (or Leader), then set Prayer requests to **View**.
- **View / Edit:** read requests at `/prayer` (leader app; the Home card too) and mark them prayed for (new perm `prayer.read`).
- **Manage:** also archive / restore (`prayer.manage`).
- Partners get the same new-request alert as staff (app alert + email, never the request's words).
- Every opening of the list is audited (`prayer.viewed`, at most every 30 min) as before.
- Members and the legacy planner role never read others' requests.

## 52. Facility requests (Dec 11, 2026)

The church used a Planning Center form: people ask to use the building, and a staff member approves it, which puts it on the calendar. This replaces that form.

- **Public form** `/rent`: no sign-in, in the public pages next to `/events`. The Home bubble "Rent our building" opens it (`FACILITY_RENTAL_URL` overrides the link if ever needed). Staff can copy the link from the requests page to put on heartcitychurch.net.
- **The form asks for:** name, email, phone, organization (optional), event name, what it's for, about how many people, date, start/end time, last day (multi-day), rooms (active rooms only, optional) and notes. It says the space isn't reserved until confirmed.
- **Spam guards** (the form has no sign-in, like the sign-in page):
  - a hidden trap field;
  - 3 requests per email a day, 30 an hour overall;
  - every field validated, and no past dates or dates more than two years out.
- **Table** `facility_requests` (RLS on), migration `20270107000000_facility_requests`. Dates and times are kept as typed, in church time. Module `src/modules/facility/`: pure `rules.ts` (timing checks, wording, email text, `toEventForm`), `actions.ts`, `queries.ts`, `notify.ts`.
- **Who reviews:** new perm `facility.review`, the same people as `event.approve` (admin, staff, leaders with Calendar: Manage). They work in the leader app at **Calendar → Requests** (`/calendar/requests`, with a count badge) and open each request at `/calendar/requests/[id]`.
- **Approve:**
  - Pick the calendar (it pre-picks one named like "Facility rentals", else a non-public calendar), the name and the rooms, and a **Show on the public calendar** switch (off = private: `events.hide_from_public`).
  - Makes the event through `_createEvent`, so rooms are checked the normal way. Clashes are shown first, with "Book anyway".
  - Emails the requester, with an optional note. Audit `facility.approved`.
- **Decline:** optional reason in the email. Audit `facility.declined`.
- **Alerts:** a new request emails the requester ("we got it") and alerts the reviewers (app alert + email). Email is off until `RESEND_API_KEY` is set.
- **No person link:** requests store the requester's own name and contact details, not a church record, so nothing changes in `merge.ts`.
- **Merch:** the Home merch bubble defaults to https://heartcitychurch.printify.me (`MERCH_URL` overrides it).

## 53. Form layout fixes, sharper sermon pictures, Events and Groups tidy-up (Dec 11, 2026)

- **Forms (all of them, via `globals.css` base layer):**
  - `fieldset { min-width: 0 }`: a fieldset normally won't shrink below its widest child, which pushed cards past the screen on iPad.
  - `fieldset > legend { float: left; width: 100% }`: legends were drawn on the card's border line. Floating them makes them an ordinary first line inside the card.
  - `form .grid > *`, `fieldset .grid > * { min-width: 0 }`: grid columns can be narrower than what's in them, so boxes stop spilling into the next column.
  - Date/time inputs: `appearance: none`, `min-width: 0`, left-aligned. Safari otherwise draws them at a fixed width, centred, ignoring `width: 100%`.
  - Checked with a geometry script in Chromium at iPad (820 px) and phone (390 px) widths: no legend on a border, no overlapping or off-screen boxes, no sideways scroll. WebKit itself couldn't be downloaded here, so the pastor's iPad is the final check.
- **Sermon pictures:** `src/modules/media/thumbnail.ts` `bestThumbnail` / `bestThumbnails` ask YouTube (one HEAD request, remembered) for the sharpest picture that exists. Home's latest message uses up to `maxresdefault` (1280×720). Past sermons use up to `sddefault` (640×480), down from `mqdefault`. Both fall back to `hqdefault`.
- **Events tab:** the Groups card is gone; the tab is only events.
- **Groups tab:** "Your groups" comes first (with an empty note if you're in none, plus the church prayer group card). Then **Find a group** lists every other group, by type. Tag chips filter only the finder. Group cards wrap a long meeting line instead of widening the page on phones.

## 54. Leader Groups screens: table layout (Dec 11, 2026)

The pastor asked for the leader-side Groups screens to follow the layout he knows from Planning Center Groups: where things sit and how they're arranged, not its artwork. We use our own brand colours, icons and wording throughout.

- **Groups list (`/groups`):** one table with picture, name (with type and "N asking" underneath), leader chips with initials, member count, and who can find it (Public / Link only / Private, plus "Not taking people"). Above it: a Type filter, a search box (matches group, leader or type) and "N Groups". Top right: a ⚙ menu (Group types, Tags) and **New group**. On a phone the table becomes rows.
- **Group header:** **View in members app** plus an **Actions** menu (Settings, Add member, Automations, QR code to join, Delete group → the delete box on Settings). Each item shows only to people allowed to use it.
- **Members tab:** one card with "Search by name" at the top, then "N Members", **Email all** (a `mailto:` with everyone in Bcc) and **Add member** on the right. The roster is a table: photo or initials, first name, last name, role, email, phone, and a ⋮ menu (Make leader / Remove from group). Below desktop width, email and phone stack in one "Contact" column so the table fits beside the side tabs on an iPad. Phones get compact rows. **Add member** opens the add panel (`?add=1`), which stays open after each add.
- **Settings:** one column of cards, like the reference.
- **Plumbing:**
  - `src/components/menu.tsx`: a `<details>` drop-down that closes on outside tap, Escape or a choice.
  - `src/components/menu-item.ts`: the item classes. They live in a plain module because a value exported from a client module reaches server components as a reference, not the string.
  - `RosterRow` gains `firstName`, `lastName` and `photoKey`. `RosterTable` is in `groups/components/roster.tsx`; the members app keeps `RosterList`.
  - No new permissions or schema.

## 55. Guest sign-ups and a simpler members group page (Dec 11, 2026)

The pastor asked that signed-in people never retype their details, that signed-out people choose **Log in** or **Continue as guest**, and that someone looking at a group they're not in sees only the essentials.

- **Signed in:** unchanged. Event sign-ups (`/my/signups/[id]`) let you tick yourself and family; joining a group (`/my/groups/[id]`) is one tap. Your details come from your record.
- **Signed out:** the members-app sign-up and group links now go to public pages instead of the sign-in screen. The proxy sends `/my/signups/<id>` → `/signup/<id>` and `/my/groups/<id>` → `/join/<id>` (`src/lib/guest-paths.ts`). Each page shows the event or group card and two choices:
  - **Log in** → `/sign-in?next=<members-app page>`, so you land back on the picker.
  - **Continue as guest** → first name, last name, email, optional phone, and an "I'm 18 or older" box. Guests sign up only themselves; a parent signs in to add children.
  - A signed-in visitor to `/signup/<id>` or `/join/<id>` is sent to the members-app page.
- **What a guest creates:** a **Visitor** person record marked `people.created_via = 'guest'`. A guest who comes back with the same email and name reuses that record; nothing else is ever reused, so a guest can't attach themselves to a church member's record. If they later make an account with the same email, sign-in links it as usual (§ 21). Staff can merge any duplicates (§ 46).
  - Event sign-ups: only for events the public can see (§ 32), inside the sign-up window, with the questions answered. `registrants.signed_up_by_user_id` is now optional (empty = guest; the roster says "a guest (no account)"). Confirmation and waitlist emails go to the guest's email.
  - Groups: only public / link-only groups that are taking people; a guest join is always a **request** a leader approves (leaders get the usual alert). Not for private groups or the church prayer group.
- **Spam limits** (`src/modules/guests/rules.ts`): a hidden trap field, 3 new guest records per email per day, 30 church-wide per hour. Guest actions aren't in the audit log (there's no account to name).
- **Members-app group page for non-members:** picture, type, title, meeting time, place name, description, and the Join / Ask to join button. Nothing else: no members, leaders, contact email, address, online link, events, chat, resources, tags or settings. Members and leaders see the full page as before; manage tools appear only for the group's own leaders. Staff who aren't in the group get a "manage this group in the leader app" link instead.
- **Schema:** migration `20270108000000_guest_signups` (additive: `people.created_via`; `registrants.signed_up_by_user_id` made optional, FK now `ON DELETE SET NULL`). No new permissions; guest actions check the event/group is public instead.
- **Code:** `src/modules/guests/` (schema, rules, `record.ts` `guestPersonId`, `GuestFields`, `GuestChoice`); `_guestSignUp` in `registrations/actions.ts`; `_guestJoinGroup` + `getPublicGroup` in `groups/`; pages `src/app/(public)/signup/[id]` and `join/[id]`; `src/lib/auth/signed-in.ts` (routing only, never authorization).

## 56. Registrations, part 1: selection types and a cleaner sign-up (Dec 11, 2026)

The pastor asked for congregation sign-ups to feel as clean as Church Center's, and for the leader side to follow Planning Center Registrations' layout and features, using our brand. Payments are **tracked by hand** (no card processor). This is part 1 of 3:

1. **Part 1 (this):** selection types, the members flow, the leader layout.
2. **Part 2:** payments recorded by hand, add-ons, discounts, scholarships.
3. **Part 3:** assignments, reminders, automations, forms, check-ins, CSV export / email all.

Tabs and menu items for parts 2–3 show as "Soon".

- **Selection types** (`registration_selection_types`): what someone registers as, e.g. *Student* and *Leader* for camp. Each has a name, an optional description, a price (typed like `$150`; blank = free) and an optional spot limit. **Leaders only** types are hidden from the sign-up page; staff put people in them (e.g. free leader spots).
  - With no types, everyone registers as one kind ("Standard") and the old single cost applies.
  - Each type's limit is checked as well as the overall limit. Each type has its own waitlist order, and when a spot opens the next person who fits moves up (`rules.ts` `placeGroup` / `promotable`).
  - Each attendee's price is **saved when they register** (`registrants.price_cents`), so changing a price later doesn't change what people owe. Leaders with edit can change someone's type (they're re-priced).
  - Removing a type hides it; people already in it keep it.
- **A registration** (`registration_submissions`) is one sign-up of one or more people. It is numbered from **#1001**, has a contact person (the signer, or the guest), and holds the answers to **registration questions**.
  - **Attendee questions** are asked about each person; **registration questions** are asked once (e.g. an emergency contact) (`registration_questions.scope`).
  - Existing sign-ups were turned into numbered registrations by the migration.
- **Confirmation message** (`registrations.confirmation_message`): shown after registering and added to the confirmation email, with the registration number and total ("Pay at the event or the church office").
- **Members app:**
  - `/my/signups/[id]` is an event page: picture (if any), title, DATES AND TIMES, LOCATION, SELECTIONS with prices, About, and a bar with "Registration is open" and **Register**. People already registered see their registration and can cancel.
  - **Register** → `/my/signups/[id]/register`, a step-by-step form:
    1. **Selections:** + / − per type, with your contact details filled in from your record.
    2. **Attendees:** pick who fills each spot from your family.
    3. **Questions**, if there are any.
    4. **Review** with the total.
    The done screen shows the number, who's confirmed or waiting, the total and the confirmation message.
  - Guests (`/signup/[id]` → `/signup/[id]/register`) get the same page and steps, registering only themselves (§ 55).
- **Leader app** (`/registrations`):
  - The list is a table: picture, name, date, attendees (/ limit), Public or Members only, Open / Closed / Full / Ended, most recent sign-up. It has a status filter and search; **New registration** opens a new calendar event with "Take sign-ups" ticked.
  - Each registration has a header (picture, date, visibility, status, **Sign-up page**, **Actions**: close/reopen, settings, the calendar event, share, turn off) and tabs: **Registrations**, Payments (soon), Assignments (soon), **Configuration**, Automations (soon).
  - **Registrations tab:** Active / Cancelled / Waitlist on the left, search by name or #, "N attendees", **New registration** (add people, choosing their type), and a table: #, submitted, first name, last name, selection, then attendee questions. A ⋮ menu opens the registration, lets someone in now, cancels, or opens their profile. `/registrations/[id]/submissions/[sid]` shows one registration (contact, attendees with type, price and status, answers); children's details stay hidden without `people.read_minors`.
  - **Configuration** (manage only) has a left menu: About, Settings, Selection types, Attendee questions, Registration questions, Confirmation message. Add-on options, Discounts, Scholarships, Forms, Reminders and Check-ins are "Soon". The old `/settings` and `/roster` addresses redirect.
  - The module is now called **Registrations** in the leader app (was "Sign-ups").
- **Schema:** migration `20270109000000_registration_selections`, additive. It adds enum `QuestionScope` and these tables and columns:
  - `registration_selection_types`, `registration_submissions` (number sequence starts at 1001) and `registration_submission_answers`, all with RLS on;
  - `registrants.selection_type_id` / `submission_id` / `price_cents`;
  - `registration_questions.scope`;
  - `registrations.confirmation_message`.
  `merge.ts` moves `registration_submissions.contact_person_id`.
- **Permissions:** no new ones. Types, questions and the confirmation message need `registration.manage`. Changing someone's type and opening a registration need `registration.edit`. Members can't choose leaders-only types.
- **Code:** in `src/modules/registrations/`:
  - pure `rules.ts` (`resolveSelections`, `priceFor`, per-type capacity) and `status.ts`;
  - components `registration-overview.tsx`, `register-flow.tsx`, `reg-tabs.tsx`, `config-forms.tsx`, `question-list.tsx`, `answer.tsx`;
  - tests in `__tests__/selections.test.ts` and `selections.integration.test.ts`.

## 57. Registrations, part 2: add-ons, discounts, scholarships and payments (Dec 11, 2026)

Payments are **tracked by hand**: there is no card processor. People see what they owe and how to pay; leaders record what comes in.

- **Add-on options** (`registration_add_ons`): extras picked for each person, such as a T-shirt or a bus seat. Each has a price, an optional limit and a description.
  - Picking happens in a new **Add-ons** step of the sign-up form, after Attendees.
  - The price is copied onto the person's pick (`registrant_add_ons.price_cents`), so a later price change doesn't change what they owe.
  - Limits count confirmed and waitlisted people; cancelling frees the spot.
  - Leaders with `registration.edit` can change someone's add-ons from the registration page.
- **Discounts** (`registration_discounts`): an amount ($10 off) or a percent (10% off). Each can have:
  - an optional **code** that people type at Review (any case; stored upper-case; one code per registration);
  - an optional use limit and last day.
  - Discounts without a code are applied by staff only.
  - Editing a discount updates the registrations already using it.
- **Scholarships:** when turned on (`registrations.scholarships_enabled`, plus optional info text), the Review step shows "Need help paying?". People can tick "Ask for a scholarship" and leave a note that only staff see (`registration_submissions.scholarship_requested/_note`). Staff give a scholarship as a dollar amount.
- **Payment instructions** (`registrations.payment_instructions`) appear on Review, the done screen, the confirmation email and the member's "You're registered" card. The card also shows the total, what's been paid and the balance.
- **How a total is worked out** (pure `ledger.ts`):
  1. Add up the confirmed people's prices and add-ons. Waitlisted people aren't charged until they get in; their amount shows as "pending".
  2. Take off the percent discounts (together, at most 100%).
  3. Take off the amount discounts, then the scholarships. The total never goes below $0.
  4. Paid = payments − refunds (voided entries don't count). Balance = total − paid.
  - Status: Free / Unpaid / Partly paid / Paid / Refund due.
- **Leader app:**
  - New **Payments** tab: Expected, Collected, Still owed, and Discounts & scholarships. It has filters (Unpaid, Partly paid, Paid, Refund due, Asked for help), search, and a table of registrations with total, paid, balance and status.
  - **Registration page:** the balance and status pill in the header, then a Payments section with:
    - the help request, if any;
    - the breakdown, where each discount or scholarship has Remove;
    - the list of payments, each with Void;
    - **Record a payment or refund** (amount filled in with the balance; cash, check, card, online or other; date; check or receipt #; note);
    - **Apply a discount**;
    - **Give a scholarship**.
  - **Configuration:** Add-on options, Discounts, and "Payments & scholarships" are no longer "Soon".
- **Schema:** migration `20270110000000_registration_payments`, additive, with RLS on every new table. New tables: `registration_add_ons`, `registrant_add_ons`, `registration_discounts`, `registration_adjustments` (discounts + scholarships on one registration; removal sets `removed_at`) and `registration_payments` (voiding sets `voided_at`/`voided_by`; nothing is deleted). It also adds new columns on `registrations` and `registration_submissions`. There are no new `person_id` columns.
- **Permissions:** new `registration.payments` covers recording payments, discounts and scholarships, and seeing the Payments tab and balances. It is held by admin, staff, and leaders with Registrations **edit**; volunteers and members don't have it. Setting up add-ons, discounts and payment settings needs `registration.manage`. All money changes are audited (`registration.payment_recorded`, `refund_recorded`, `payment_voided`, `discount_applied`, `scholarship_given`, `adjustment_removed`, plus add-on and discount set-up).
- **Code:** in `src/modules/registrations/`:
  - `ledger.ts`, `money-schema.ts`, `money-actions.ts`, `money-queries.ts` and `form-helpers.ts`;
  - components `money-forms.tsx` and `pay-pill.tsx`;
  - tests in `__tests__/ledger.test.ts` and `money.integration.test.ts`.
- **Part 3 (next):** assignments, reminders, automations, forms, check-ins, CSV export and email everyone.

## 58. Registrations, part 3: assignments, forms, reminders, automations, check-in, email and download (Dec 11, 2026)

- **Assignments** (places such as cabins, buses, rooms and small groups):
  - Set-up is under Configuration → Assignments (`registration.manage`). There are **kinds**, such as Cabin (`registration_assignment_types`, up to 10), and **places**, such as Cabin A with optional spots (`registration_assignment_options`).
  - Each kind can be **shown to families**: their event page then shows "Cabin: Cabin A".
  - **Assignments tab:** everyone with `registration.view` sees it. It has places on the left with counts (and "Not placed"), and a table with one dropdown per kind for each person. Leaders with `registration.edit` can change places and can move ticked people with "Put ticked people in …".
  - Limits are checked under a row lock. Confirmed and waitlisted people count; cancelled people don't. A person has at most one place per kind (`registrant_assignments`).
- **Forms (waivers)** (Configuration → Forms, `registration_agreements`):
  - Members and guests get a **Forms** step before Review. They read each form, tick "I have read and agree", and type their full name once to sign.
  - Each signature keeps the title, the exact words and the typed name (`registration_agreement_signatures`), so later edits don't change what people agreed to.
  - Guests are checked before any record is made. Leaders adding people by hand skip forms.
  - The registration page shows "Forms signed" to `registration.edit`.
- **Reminders** (Configuration → Reminders, `registration_reminders`, up to 5):
  - Each is sent once, "N days before" (0–30). It goes to each confirmed family's contact with the time, place, the leader's note and the instructions.
  - Sent by the daily cron (`runRegistrationReminders`, in `/api/cron/group-reminders`). The reminder is claimed before sending so it never goes twice.
  - Needs `RESEND_API_KEY` + `CRON_SECRET`.
- **Automations tab** (`registration.manage`):
  - **Tag people who register** (`registrations.confirm_tag_id`): everyone confirmed gets the tag, including people moved off the waitlist or let in by a leader. It comes off when they cancel. Only tags this registration gave come off (`person_tags.source_registration_id`); tags given by hand or by a group are never touched. Changing the tag re-tags everyone confirmed. Changing it also needs `tags.apply`.
  - **Tell staff about new registrations** (`registrations.alert_emails`, up to 5 addresses): one email per member or guest sign-up. Children are counted, never named; a contact who is a child is "A family".
  - It also shows the reminders and the emails sent.
- **Check-in tab** (`registration.edit`):
  - Shows "N of M here", search by name or #, filters (Everyone / Not here yet / Checked in), and one big **Check in** button per confirmed person. Tapping the time undoes it (`registrants.checked_in_at/_by`).
  - Waitlisted people can't be checked in.
- **Email everyone** (Actions menu, `registration.edit`):
  - Send to confirmed, waitlist, or both. There is one email per family, sent to whoever filled in the registration (else the account that signed them up).
  - At most 3 sends per registration per hour. Each send is logged (`registration_messages`) and audited (`registration.emailed`).
- **Download spreadsheet** (Actions menu, `registration.edit`): a CSV with one row per person. Columns:
  - #, submitted, name, status, selection, price, add-ons;
  - one column per kind of assignment, then check-in time;
  - attendee and registration answers, contact and email, and who signed the forms;
  - total / paid / balance, only with `registration.payments`.
  - Children are "Child (hidden)" with their details left out without `people.read_minors`.
  - Cells are made safe for spreadsheets (formula-safe). Audited `registration.exported`.
- **Schema:** migration `20270111000000_registration_part3`, additive, with RLS on all 7 new tables:
  - new enum `MessageAudience`;
  - new columns `registrations.confirm_tag_id/alert_emails`, `registrants.checked_in_at/checked_in_by_user_id` and `person_tags.source_registration_id`.
  - There are no new `person_id` columns. Merging moves `person_tags` rows with their source.
- **Permissions:** no new ones.
  - Set-up (assignments, forms, reminders, automations) needs `registration.manage`.
  - Placing, check-in, email and download need `registration.edit`.
  - The board needs `registration.view`.
- **Code:** in `src/modules/registrations/`:
  - pure `extras-rules.ts`, plus `extras-schema.ts`, `extras-actions.ts`, `extras-queries.ts` and `automations.ts`;
  - component `extras-forms.tsx`;
  - tests in `__tests__/extras-rules.test.ts` and `extras.integration.test.ts`.
- **Registrations are complete** (parts 1–3).

## 59. Services, part 1: service types, templates, plans and printing (Dec 11, 2026)

The pastor asked for Services to work the way Planning Center's Services does (screenshots of Plans, a plan's Order and Teams tabs, a service type's Teams list and the Matrix), using our own name, logo and colors. Three PRs: **part 1** (this one) plans, templates and printing; **part 2** teams per service type and a multi-plan matrix with "Fill open spots"; **part 3** volunteers in the members app (sign up to serve with leader approval, how often I want to serve, blockouts, accept/decline).

**Pastor's decisions:**
- **Several people per position** (e.g. "Pray Partners: 8 needed"). This removed the one-person-per-position rule from the database (the pastor approved the change).
- **Teams are shared**; each service type will pick which teams it uses (part 2).
- **Sign-ups to serve need a leader's approval** (part 3).
- **"How often I want to serve"** warns schedulers and is respected by auto-fill (parts 2–3).

**Service types** (`service_types`): Sunday Service, VBS, Youth… each with a usual start time, length and location. The migration creates **Sunday Service** (`service-type-sunday`) and makes every existing plan a Sunday Service. New perm `servicetype.manage` (admin; staff and leaders with Services: manage) adds, edits, archives and restores types (audited `servicetype.created/archived/restored`).

**Templates** (`plan_templates`, `plan_template_items`, `plan_template_needs`): a starting order of service and how many people each position needs. Built at `/services/types/[id]` (Templates tab) and edited at `/services/templates/[id]`, or made from any plan with **Actions → Save as template** (audited `plantemplate.created_from_plan`). Deleting is audited `plantemplate.deleted`. Templates use `serviceplan.update`.

**Plans home** (`/services`): a month calendar (service days dotted; tap one to open it) and the next six services on the left; each service type with its upcoming plans (series, date, "Updated 3 days ago") and **Add plan** on the right. **Matrix** opens `/services/schedule`; ⚙ has Serve teams and service types.

**Add plan** (`/services/new?type=`): service type, date (next Sunday by default), time (the type's usual time), template (copies the order and team needs), series and an optional title. The end time comes from the type's usual length. `ServicePlan` gains `service_type_id` and `series_title`; both can be changed on Edit.

**A plan** (`/services/[id]`): the type, title and series; arrows to the previous / next plan of the same type; Times and Notes on the side; **Print** and **Actions** (Edit details, Save as template, Delete) top right.
- **Order** tab: start time, length and title for every item. **Headers** ("Praise & Worship") are gray bands with no length; **media** is in italics. Add a row by picking Item / Song / Header / Media, a title and a length typed like `5:00`. Reorder with the arrows; edit or remove each item; the total shows at the bottom.
- **Teams** tab (`serviceplan.assign`): the scheduling board, now grouped in team cards. Each position shows "8 needed", "2 of 3" or "Full", with **Change number** (`service_plan_needs`, no row = 1, 0 = not needed this time; positions at 0 fold into "Not needed this time"). Pick people until it's full ("+ Add someone extra" after that). A declined person can be swapped for someone else. Accepted / declined / waiting counts sit on top.

**Print** (`/services/[id]/print`): a plain black-on-white sheet with our logo, the type, title, series, date, time and location, then every item with its start time and length, headers as bands, and the total. Ticks turn start times, item notes and **Who's serving** on or off. Who's serving is only for schedulers; declined people are left off; "(?)" means they haven't replied; children show as "Youth volunteer" unless the viewer may see children. The app header and tab bar are hidden when printing.

**Several people per position, everywhere:**
- `service_plan_assignments` is now unique on (plan, position, person). Scheduling adds a person; passing `replaceId` swaps someone in for a declined spot. Scheduling someone already there does nothing.
- **Open spots** and **sign-up sheets** count the number needed: a spot is open while fewer people than needed haven't declined. Taking one locks the plan row, so two people can't take the last spot ("Someone just took this spot.").
- "Ask the next person automatically" still moves the declined spot to the next person; if that person once declined the same position, nothing moves and leaders are told.
- The **Matrix** shows everyone in each cell, then "Open" or "2 open".
- **Duplicate merge**: when both records hold the same spot, the kept record's row stays.

**Schema:** migration `20270112000000_service_types_templates`. Item kinds gain `header` and `media`. New tables `service_types`, `plan_templates`, `plan_template_items`, `plan_template_needs` and `service_plan_needs`, all with RLS on. `service_plans.service_type_id/series_title`. The only non-additive change is replacing the (plan, position) unique index with (plan, position, person), approved by the pastor. No new `person_id` columns.

**Code:** `src/modules/service-planning/` — pure `plan-rules.ts` (lengths, start times, needs), `plans-schema.ts`, `plans-actions.ts`, `plans-queries.ts`, `components/plan-ui.tsx` and `print-button.tsx`. Tests: `__tests__/plan-rules.test.ts`, `plans.integration.test.ts`; the scheduling tests were updated for several people per position.

## 60. Services, part 2: teams per service type, how often, the matrix and "Fill open spots" (Dec 11, 2026)

**Teams per service type** (`service_type_teams`): on a service type's new **Teams** tab, tick the teams that serve there (`servicetype.manage`, audited `servicetype.teams_changed`). With nothing ticked, every team shows (how it worked before). Plans, templates' "People needed" and the matrix then only show those teams' positions. A position someone is already on, or one with a number set on that plan, still shows.

**How often someone serves** (`serving_preferences.max_per_month`, no row = no limit). Schedulers set it at the bottom of a team's page: **How often each person serves** (No limit, Once a month, Up to 2/3/4 times a month). It uses `serviceplan.assign`, the same as the roster. Volunteers set their own in part 3. When scheduling, a person at their limit shows "asked for 2× a month (has 2)" next to their name. "Fill open spots" never goes past it. A merge keeps the kept record's setting.

**The matrix** (`/services/schedule`):
- Service type pills (All services, Sunday Service, …) and a month with ‹ › arrows.
- **Choose services** picks any services from the next three months (up to 16) instead of a whole month.
- Positions go down the side, grouped by team; services go across. Positions needed on none of them are left out.
- **Tap a box** to see who's there (with ×) and pick someone from that position's team. Warnings appear next to each name: blocked out, serving elsewhere that day, declined, monthly limit. "Open the plan" lets you pick anyone.
- The address keeps the view (`?type=&month=&plan=`), so after each change you land back on the same matrix.

**Fill open spots** (`/services/schedule/fill`): suggests someone for every open box in the services on screen. People must be on that position's team. Nobody is suggested who:
- is 18 or under (leaders schedule youth by hand);
- is blocked out;
- is already serving that church day;
- has a row at that spot (even declined);
- is at their monthly limit.

Whoever has served least that month goes first, then by name. The leader sees the list grouped by service and can untick anyone. **Schedule N people** checks every pick again under a lock on the plans (things may have changed) and creates the spots. Each pick is audited `serviceplan.assignment_created` (metadata `via: "fill"`), and each person gets the usual email + app notification. Spots nobody can fill are listed under "Still open after this."

**Permissions:** no new perms. Type teams use `servicetype.manage`; frequency, the matrix and fill use `serviceplan.assign`. Children's names stay hidden in the matrix unless the viewer has `people.read_minors`.

**Schema:** migration `20270113000000_service_type_teams_frequency` (additive): `service_type_teams` (service type + team) and `serving_preferences` (`person_id` primary key → handled in `merge.ts`), both with RLS on.

**Code:** `src/modules/scheduling/` — pure `fill.ts` (`planFill`, `checkPicks`, frequency labels) and `matrix-params.ts`, `matrix.ts` (`teamIdsForType`, `getScheduleMatrix`, `getFillPreview`), actions `_setServingFrequency`, `_fillOpenSpots`, matrix assign/unassign wrappers; `_setServiceTypeTeams` in `service-planning/plans-actions.ts`. Tests: `__tests__/fill.test.ts`, `fill.integration.test.ts`. **Next (part 3):** members sign up to serve (leader approves), set how often and blockouts, and accept/decline easily in the members app.

## 61. Services, part 3: asking to serve, how often, and Accept all in the members app (Dec 11, 2026)

**Asking to join a team** (`serve_requests`). In the members app: **Serving → Join a serve team** (`/my/serving/join`). It lists every active team that lets people ask, with its positions. Each position shows one of:
- "You're on this team";
- "Waiting for a leader", with **Withdraw my request**;
- **I'd like to serve here**, which opens an optional note (up to 500 characters) and **Send request**.

Rules:
- Only adults with a record can ask. Children see "Signing up in the app is for adults…", and leaders add them by hand.
- Asking twice for the same position keeps one request.
- Someone already on the roster can't ask.
- One person can have at most 5 requests waiting.
- Each request is audited `serve.requested`.

Everyone who schedules (`serviceplan.assign`) gets an email and an app notification, except the person who asked.

**Approving** (`/services/teams/requests`, linked from Serve teams and the Services ⚙ menu with a count). Each card shows the person, the position and team, their note, the teams they already serve on, and their email. **Approve** adds them to that position's roster, so they're listed first when you schedule. **Decline** changes nothing else. Either way the person gets a kind email and an app notification, and the decision is audited (`serve.request_approved` / `serve.request_declined`). A request can only be decided once. Children's requests can't exist, and are hidden anyway from anyone without `people.read_minors`.

**Per-team setting:** "Let people ask to join" on a team's page (`ministries.accepts_requests`, on by default). When it's off, the team doesn't show in the members app and asking is refused.

**How often I serve** (`/my/serving/preferences`): As often as needed, Once a month, or Up to 2/3/4 times a month. It's the same `serving_preferences` row schedulers set in part 2, so the scheduling warnings and "Fill open spots" respect it.

**Easy accept/decline:** when more than one spot is waiting for a reply, **Accept all N** on the Serving tab confirms every upcoming unconfirmed spot at once. Each spot goes through the normal reply (`assignment.respond`), so leaders are told as usual. Declining still goes one spot at a time, through the team's "can't serve" setting (§ 48). Blockouts are unchanged (§ 47) and sit right below "How often I serve".

**Permissions:** new `serve.self` (every role, only with a linked record): ask, withdraw, and set your own "how often". Approving uses `serviceplan.assign`.

**Schema:** migration `20270114000000_serve_requests` (additive):
- `serve_requests` (person, team, position, note, status pending/approved/declined/withdrawn, who decided and when), with RLS on;
- `ministries.accepts_requests`.

`person_id` is handled in `merge.ts`.

**Code:** `src/modules/scheduling/`:
- pure `request-rules.ts` (join state, messages);
- `requests-actions.ts` (`_requestToServe`, `_withdrawServeRequest`, `_decideServeRequest`, `_setMyServingFrequency`, `_acceptAllMine`);
- `requests-queries.ts` (`getMyServeOverview`, `listPendingServeRequests`, `countPendingServeRequests`);
- alerts in `notify.ts`.

Members-app notices are in `congregation/components/notices.tsx`. Tests: `__tests__/request-rules.test.ts`, `requests.integration.test.ts`. **Services complete.**

## 62. Services, part 4: sermon series library, quicker buttons and a "next plans" matrix (Dec 12, 2026)

**Sermon series library** (`sermon_series`, `/services/series`). Each series has a title, an optional description and optional 16:9 **series art**. You set these up once, then add the series to every week it runs:
- **New series** (`/services/series/new`) → the series page.
- The series page shows:
  - the art, with Change / Remove;
  - **Weeks in this series**, each with its own **topic** ("This week's topic") and a Remove button;
  - **Add to weeks**: tick any upcoming plans (up to 26 at once). A week that's in another series moves to this one;
  - **Edit title & description**. Renaming updates every week's copy of the title (`service_plans.series_title`, which lists and the printout read);
  - **Archive** hides the series from pickers. Its weeks keep their art and title.
- Art uses the same phone-side 16:9 crop and JPEG check as event pictures. Only the object key is stored (`series/<id>/<uuid>.jpg`), and the old file is deleted when the art changes. Until picture storage is on (`STORAGE_*`), the series page says art can be added later, and a plain tile shows the title instead.

**Where series show:**
- **Services home:** each plan row has a series-art thumbnail (or a title tile), the date, the week's topic and the series title.
- **Plan page:** the art sits beside the title, with "Series: …" and the topic below. A **Series & topic** card on the side picks a series from the library and types the topic. It's open while the plan has no series.
- **New plan:** a series picker and a topic field replace the old free-text series box. Edit details still shows the free-text box only for older plans without a library series.
- **Matrix:** a top **Series & topic** row shows each week's art, title and topic. Tap it to change them in place.

**Buttons:**
- The Services home has **Matrix**, **Manage teams** and **Series** buttons, not only the ⚙ menu.
- Each plan has **Matrix** (that plan's type and month) and **Manage teams** next to Print.

**Matrix: previous / next plans.** By default the matrix shows the **previous 1** and **next 4** plans from today, like Planning Center. Change the counts (previous 0–8, next 1–16) and tap **Show**. The ‹ › arrows still show whole months, and "Choose services" still picks exact plans. The address keeps the view (`?type=&prev=&next=`).

**Permissions:** no new perms. The library and a plan's series/topic use `serviceplan.update`. Reading uses `serviceplan.read`. Series cells in the matrix are only editable with `serviceplan.update`.

**Schema:** migration `20270115000000_sermon_series` (additive):
- `sermon_series`, with RLS on;
- `service_plans.series_id` (set null if a series is ever deleted) and `service_plans.topic`.

There are no person columns.

**Code:** `src/modules/service-planning/`:
- `series-schema.ts`, `series-actions.ts`, `series-queries.ts`;
- `components/series-art.tsx` and `series-image-picker.tsx`;
- the matrix count mode is in `scheduling/matrix-params.ts` and `matrix.ts` (`plansAroundNow`).

Tests: `__tests__/series.integration.test.ts`; matrix params in `scheduling/__tests__/fill.test.ts`. **Next (part 5):** the team page in Planning Center style (Settings / Members / Automations, team leaders, scheduling defaults, gap alerts, what scheduled volunteers see), and the members app Serving tab in three parts: Join a serve team, My schedule, and Schedule my team (team leaders only).

## 63. Services, part 5: team leaders, team settings, gap alerts and Serving in three parts (Dec 12, 2026)

**Team page tabs** (`/services/teams/[id]`): **People** (positions, rosters, how often), **Leaders**, **Settings**.

**Team leaders** (`team_leaders`):
- Team managers (`team.manage`) add or remove leaders on the Leaders tab. Leaders must be adults with a church record. Both changes are audited (`team.leader_added` / `team.leader_removed`).
- A team leader schedules **their own team** from the members app, whatever their role (member, volunteer, leader).

**Settings tab** (team managers), in addition to the "can't serve" choices, sign-up sheets and "let people ask to join":
- **Scheduling defaults:**
  - *Ask people to accept* (default), or
  - *Start as Confirmed*: new spots are Confirmed right away, `respondedAt` stays empty, and the person gets a "you're on the schedule" heads-up instead of a question. This applies to scheduling from the plan, the matrix, Fill open spots and team leaders.
- **Who hears replies:** *everyone who schedules* (default) or *this team's leaders*. If the team has no leaders, everyone who schedules hears.
  - Covers declines, filled spots and (when ticked) **accepts**.
  - Team leaders' links go to the members app (`/my/serving/team/<plan>?team=<team>`); everyone else's go to the plan.
  - Join-a-team requests still go to everyone who schedules.
- **Gap alerts:** off, or 1–14 days before. The daily job (`/api/cron/group-reminders`, needs `CRON_SECRET`) warns whoever hears replies about a service in that window that still has open spots or people who haven't replied.
  - Counts only, never names.
  - Once per team per service (`team_gap_alerts`).
- **Who scheduled people see:** *everyone serving that day* (default) or *only their own team*. This changes the "serving with you" list in the members app. If someone serves on any "everyone" team that day, they see the whole day. Nobody 18 or under is ever shown.

**Members app Serving, in three parts.** Tabs at the top: **My schedule** (`/my/serving`: spots, Accept all, open spots, how often, dates I can't serve), **Join a team** (`/my/serving/join`), and **My team** (only for team leaders).
- **My team** (`/my/serving/team?team=&weeks=`): a grid of the next 4 / 8 / 12 services that use the team (following the service type's teams), one row per position, showing ✓ / ? / ✕ and "N open". Leaders of more than one team get team pills.
- Tap a box to open `/my/serving/team/<plan>?team=` and schedule that service:
  - pick only from that position's roster, adults only, with the usual warnings (away, already serving, often);
  - remove an adult's spot.
- Children's spots show as "Youth volunteer" and can only be changed by staff.

**Permission:** new `team.lead` (resource `{ leaderPersonIds }`):
- admin and planner: always;
- staff and leader: with Services edit, or as that team's leader;
- volunteer and member: as that team's leader only.

The test matrix in `permissions.test.ts` covers it.

**Schema:** migration `20270120000000_team_leaders` (additive):
- `ministries.auto_confirm`, `reply_to` (enum `TeamReplyTo`), `notify_on_accept`, `gap_alert_days`, `viewer_access` (enum `TeamViewerAccess`);
- new tables `team_leaders` and `team_gap_alerts`, both with RLS on.

`team_leaders.person_id` is handled in `people-merge/merge.ts`: the same team twice keeps one row.

**Code:** `src/modules/scheduling/`:
- `team-rules.ts` (pure), `team-actions.ts` (`_addTeamLeader`, `_removeTeamLeader`, `_saveTeamOptions`, `_leadAssign`, `_leadUnassign`), `team-queries.ts` (`myLedTeams`, `getLeadMatrix`);
- `queries.ts` `getTeamPlanBoard`;
- `notify.ts` `replyRecipients` / `tellTeam` / `sendAcceptAlert` / `runGapAlerts`;
- shared scheduling write in `service-planning/assignments/core.ts` (`assignSpot`);
- `congregation/components/serving-tabs.tsx`.

Tests: `__tests__/team.integration.test.ts` and `team-rules.test.ts`.

## 64. Forms, part 1: connect cards, serve interest and any form you like (Dec 12, 2026)

First of three parts of "forms and follow-up". Part 2 adds workflows (steps, staff tasks, automatic emails, the 6-week guest welcome). Part 3 adds birthday/anniversary emails and email to a list.

**Who:** admins and staff build forms and read responses. Nobody else does in part 1.

**Leader app** (People → **Forms**, `/people/forms`):
- List of forms with Open/Closed, response count and "N new".
- **Make a form** from a starter: Connect card, Serve interest, Baptism or Blank. New forms start **closed**.
- Form page `/people/forms/<id>`:
  - **Share:** the public link (`/forms/<id>`, copied with the `my.` address when you're on `leaders.`) and Preview.
  - **Settings:** title, description, thank-you message, add a tag to the person, Open, Sign-in needed, Tell staff about new responses.
  - **Questions:** add, edit, move up/down, remove. Kinds: short answer, paragraph, email, phone, date, number, pick one, pick any, yes/no, heading. A question can **save to the profile** as first name, last name, email, phone or birthday (one question each, matching kind only).
  - Delete form (soft delete; the link stops working).
- Responses `/people/forms/<id>/responses` (All / New / Reviewed) and one response `/responses/<sid>`: answers, Open profile, Mark reviewed / Mark as new, Delete.
- Profile gets a **Forms** card (forms that person sent). Home gets a **Form responses** card while there are new ones.

**Filling it in** (`/forms/<id>`, public, no sign-in unless the form says so):
- Signed-in people get their name, email, phone and birthday filled in. Their response goes on their own record.
- Signed-out people: a **Visitor record** is made (or a guest record they made before is reused) only when the form has first name + last name + email questions **and** they tick "I'm 18 or older" **and** any birthday given isn't 18 or under. Otherwise the response is saved with no record.
- The form's tag is added to the record (skipped when there's no record).
- Guarded by a hidden trap field, 5 per email per day, 60 per form per hour, and a full check of every answer (choices must be from the list; unknown questions are ignored).
- Answers are saved with the question's words, so editing or removing a question later doesn't change past answers.

**Alerts:** when "Tell staff" is on, admins and staff get an app notification and email (email needs `RESEND_API_KEY`). It has the form title and the person's name only — never the answers. No name when there's no adult record.

**Permissions:** `forms.manage` and `forms.submissions` (admin + staff). See docs/04.

**Schema:** migration `20270125000000_forms` (additive): `forms`, `form_fields`, `form_submissions` (answers as JSON), enums `FormFieldType`, `FormPersonField`, `FormSubmissionStatus`; RLS on all three. `form_submissions.person_id` is moved by `people-merge/merge.ts`.

**Code:** `src/modules/forms/` — pure `rules.ts` (answer checks, templates, alert text), `schema.ts`, `actions.ts`, `queries.ts`, `notify.ts`, `components/` (`form-fill.tsx`, `field-inputs.tsx`, `copy-form-link.tsx`). Public page in `src/app/(public)/forms/[id]` (`/forms/` is a public prefix in `src/proxy.ts`).

Tests: `__tests__/rules.test.ts`, `__tests__/forms.integration.test.ts`.

**Tip:** once the Connect card is open, set `CONNECT_CARD_URL` in Vercel to its link so the members app Home button opens it.

## 65. Forms, part 2: follow-up workflows and the Tasks tab (Dec 12, 2026)

Second of three parts of "forms and follow-up". Part 3 adds birthday/anniversary emails and email to a list.

**What a workflow is:** a list of steps a person moves through, e.g. "New guest welcome". Each step is either:
- a **task** for someone (call, text, invite) with a due date, or
- an **automatic email** to the person, sent when it's due.

Each person on a workflow has a **card**: which step they're on, who has it, when it's due, and its history and notes.

**Who:**
- `workflow.manage` (admin + staff) builds workflows.
- `workflow.work` (admin, staff, and leaders with People: Edit) works cards.
- Children (18 and under): their cards show only to admins and staff, only admins/staff can be given one, and **workflow emails never go to a child**. Task alerts never name a child.

**Leader app:**
- People → **Workflows** (`/people/workflows`): list with people / overdue / yours counts. Make one from a starter: **New guest welcome (6 weeks)**, **Next steps**, or **Blank**.
- Board `/people/workflows/<id>`: one box per step with its cards (name, due chip, who has it); Everyone / Mine; **Add someone** (search by name); "Finished recently".
- **Steps & settings** `/people/workflows/<id>/settings`: name, description, "New people go to"; steps with add / edit / move / remove (a step with people on it can't be removed); delete workflow (forms stop adding people to it).
- Card `/people/workflows/cards/<id>`: tap-to-call / email, current step and what to do, **Mark step done**, who's following up, move to step, notes & history, remove / put back.
- **Tasks tab** (`/tasks`): your task steps, soonest first, with a Done button; then "Nobody has these yet". Home shows a **My tasks** card (count + overdue).
- Profile gets a **Workflows** card (their cards + Add to workflow).
- Forms (§ 64) get **Start a follow-up workflow**: everyone who sends the form (when there's a record) is added.

**How steps move:**
- Added → first step. Already on that workflow → nothing changes.
- Due date = days after reaching the step.
- Who has it: the step's person → else whoever had it → else the workflow's "New people go to".
- The new person gets an app notification + email (task steps only; not when you give it to yourself).
- Last step done → the card is finished; they can be added again later.

**Emails:**
- Sent by the daily job (`/api/cron/group-reminders`, needs `CRON_SECRET`) and right away when a step with 0 days is reached.
- Need `RESEND_API_KEY`. Until it's set, cards wait on the email step.
- `{first_name}` / `{last_name}` fill in. Each card is locked while sending, so an email never goes twice.
- Children and people with no email: skipped, noted in the history, and the card moves on.

**Guest welcome template:**

| Day | Step |
| --- | --- |
| 0 | Welcome email |
| 2 | Personal call or text (task) |
| 7 | Week 1 email: next steps |
| 14 | Invite to a group (task) |
| 28 | Week 4 email: serving |
| 42 | Week 6 check-in (task) |

**Schema:** migration `20270130000000_workflows` (additive): `workflows`, `workflow_steps`, `workflow_cards`, `workflow_activities`, enums `WorkflowStepKind` / `WorkflowCardStatus` / `WorkflowActivityKind`, `forms.workflow_id`; RLS on all four. `workflow_cards.person_id` is handled in `people-merge/merge.ts`: both on the same workflow → the other card is marked removed.

**Code:** `src/modules/workflows/`:
- pure `rules.ts` (next step, assignee, due dates, email text, templates);
- `engine.ts` (`addCard`, `advanceCard`, `moveCardTo`, `applyEffects`, `runWorkflowEmails`);
- `actions.ts`, `queries.ts`, `notify.ts` (`sendTaskAlert`), `workers.ts`;
- `components/` (`due-badge`, `step-inputs`).

Tests: `__tests__/rules.test.ts`, `__tests__/workflows.integration.test.ts`.

## 66. Serve teams layout: team table and a position menu (Dec 12, 2026)

The pastor asked for the serve team screens to follow the Planning Center layout (our own name, colors and icons). No new tables, permissions or settings.

**Manage teams (`/services/teams`)**: "Heart City Church" over the title, **Actions** (Requests to join, Schedule matrix, Plans) and **Add team** (a small pop-up form) top right. One wide table: **Name, Leaders, Members, Positions, Last scheduled, Created**; tap a row to open the team. Members = different people on any active position (children only for people with `people.read_minors`). Last scheduled = the latest service anyone on the team was put on (one grouped query over assignments → positions → plans → events). On a phone the table becomes rows. Archived teams stay below with Restore.

**One team (`/services/teams/[id]`)**: team name, the service types that use it as chips (a type with no teams ticked uses every team), Actions. Tabs **Members** (default) and **Settings**.
- Members: a left menu — **All team members** (count), **Team leaders** (count), **Positions** each with its count, **Add position** (opens the new position), and archived positions with Restore. The right side shows a people table for what's picked (`?view=leaders` or `?view=<positionId>`; anything else = everyone): round picture or initials, **First name ▲ / Last name** (tap to sort, `?sort=last`), **Positions** (links, `|` between), **Preferences** (how often they serve; tap to change — "As often as needed" replaces "No limit").
- A position shows "Add someone to …", an × per person, and a ⚙ menu to rename or archive it. Team leaders shows "Add a leader…" and × to remove.
- Settings: scheduling defaults, "When someone can't serve", rename / archive — the same forms as § 63. Old `?tab=leaders` links open Team leaders.
- Photos only show for people allowed to read People (`people.read`); everyone else sees initials.

Code: `listTeams` adds `leaderCount`, `memberCount`, `lastScheduledAt`, `createdAt`; `getTeam` adds `serviceTypes` and per-person `firstName`, `lastName`, `photoKey`, and each member's `positions`. Pure helpers in `src/modules/scheduling/team-format.ts` (dates in church time, initials, sort, which view is open) with `__tests__/team-format.test.ts`.

## 67. Forms, part 3: birthday and anniversary emails, and email to a list (Dec 12, 2026)

Last of three parts of "forms and follow-up". Everything goes out from info@heartcitychurch.net through Resend, so nothing sends until `RESEND_API_KEY` is set in Vercel (greetings also need the daily job, `CRON_SECRET`). **Children (18 and under) never get these emails.**

**Email a list** (People → Email → New email, or **Email** on a saved list): pick a saved list → see how many addresses it reaches and who's skipped (children, no email, turned emails off) → write subject + message (`{first_name}`) → **Send me a test** → **Send to N** (asks to confirm). People sharing one address get one email ("Hi Ann & Bob"). Sent in batches of 100 (Resend batch API) right after sending; a daily safety net finishes any that a deploy cut short. Each sent email has a page with the message and every address (Sent / Waiting / Didn't go). Limits: 3 list emails per person per hour, 2,000 addresses per email. Audited `email.list_sent`.

**Birthday & anniversary emails** (People → Email → Birthdays & anniversaries): each is written once (starting words provided, with a verse), **off until turned on**, with Send me a test and a "coming up this week" list. The daily job sends on the morning of the day (church time); Feb 29 people get theirs on Feb 28 in other years. Placeholders `{first_name}` and, for anniversaries, `{years}` ("20th"). A couple sharing an email gets one anniversary email. Once per person per year (`greeting_sends` row claimed before sending). Audited `email.greeting_changed`.

**Stop these emails:** every list or greeting email ends with a link to `/email-settings/<token>` (public, no sign-in; a long random `people.email_token`). It turns church emails off — or back on — for everyone sharing that address (`people.email_opt_out_at`). Sign-up, serving, workflow and form emails still go. Staff see "Turned off church emails" on the profile. A merge keeps emails off if either record had them off.

**Tables:** `greetings` (kind, enabled, subject, body), `greeting_sends` (person, kind, year — unique), `list_emails` (list + name snapshot, subject, body, sender, counts skipped, finished), `list_email_recipients` (address, names, first person, pending/sent/failed); `people.email_opt_out_at`, `people.email_token`. RLS on all. Both person-linked tables are in `merge.ts`.

**Permissions:** `email.send` (email a list; also needs `lists.read`) and `email.greetings` (birthday/anniversary settings) — admin + staff.

**Code:** `src/modules/church-email/` — pure `rules.ts` (`planRecipients`, `fillEmail`, `matchingDays`, `anniversaryYears`, `skippedText`), `schema.ts`, `tokens.ts`, `send.ts` (`deliverListEmail`, `runPendingListEmails`, `runGreetings`), `queries.ts`, `core.ts` (`_sendListEmail`, `_sendTestEmail`, `_saveGreeting`, `_setEmailSetting`), `actions.ts`, `components/compose-form.tsx`; `sendEmailBatch` in `src/lib/email/send.ts`. Pages `/people/email` (+ `/new`, `/[id]`, `/greetings`) and `(public)/email-settings/[token]`. Tests: `__tests__/rules.test.ts`, `__tests__/church-email.integration.test.ts`. **Forms and follow-up complete.**

## 68. Check-ins & attendance, part 1: headcounts and attendance reports (Dec 12, 2026)

First of four parts of kids check-in (next: check-in stations + rooms + security codes; then name tags + allergy notes; then parents checking in ahead from the members app). The pastor wanted **check-ins and attendance kept apart**: Browse → **Check-Ins** opens two tabs — **Check-ins** (the events you count and their settings) and **Attendance** (numbers, charts, downloads). Our own look and names; the layout follows Planning Center's.

**Check-in events** (`/checkins`): something the church counts. Starting setup (made once by the seed, then the church's to change; never overwritten): **Sunday Morning** — follows every **Sunday Service** plan in Services, groups Sanctuary (adults), Kids, Preschool, Nursery (kids), Kids Workers (volunteers), counted by the **Ushers** team (made if no team named "Usher…" exists); **Heart City Youth** — dates added when counted, groups Youth and Leaders. These match the church's Planning Center headcount groups (read through the Planning Center connector). An event follows one of:
- **every plan of a service type** — each plan is a date to count, and the plan page in Services shows an **Attendance** card (total, or "Enter counts") that opens that date;
- **a calendar event** — each date it happens (repeating events too);
- **dates added when counted** — pick a date + time.

Event page: left menu **Dates & counts** / **Settings** (kids check-in pieces shown as "Soon"). Dates & counts lists the last 4 months (show more: 1 or 2 years), newest first, with each total; **Count another date**. Settings: name + which dates + usual time; **Headcount groups** (name, part of adults / youth / kids / volunteers / other, chart color from 8 fixed colorblind-checked colors, order, stop counting / bring back — past numbers stay); **Who can count** (serve teams; their roster and team leaders); **Archive**.

**Counting** (one screen in both apps): each group with big − / + buttons and a number box, a running total, optional note, Save. Blank = not counted (not zero). Saving makes the `checkin_sessions` row the first time (a plan or calendar date becomes one session, never two; one writer at a time per session). Last saved by whom is shown. Dates more than a day ahead can't be counted. Removing a date's numbers needs manage and is audited.

**Members app — Headcounts** (`/my/serving/headcounts`): a "Headcounts" card on Serving for anyone on an event's counting team (e.g. Ushers) — and staff. Lists that person's events with dates from the last week through tomorrow (counted ones show the total ✓); tap to count. Ushers can count but can't see the reports.

**Attendance** (`/attendance`): left panel — **Events** (tick any; none = every event not archived) and **Dates** (Last 8 weeks, Last 6 months, Last year, Last 2 years, This year, Everything, or your own From/To). **Show by** Day / Week / Month / Year (weeks start Sunday; day view lists only days with counts). With one event ticked: **Each group** or **Adults / youth / kids**; with several: always adults / youth / kids / volunteers. Tiles: average per week, total counted, biggest week, second half vs first half. Stacked bar chart (tap/hover a bar for its numbers), then a table (newest first). Month/year can show **Weekly average** (default) or **Total**. **Table (CSV)** and **Every session (CSV)** downloads for Excel/PowerPoint, and **Print** (prints light, controls hidden).

**Tables:** `checkin_events` (name, service type or calendar event link, usual time, order, archived), `attendance_categories` (group name, age group, color 1–8, order, active), `checkin_sessions` (event, start, plan / calendar event, note; unique per event + start), `headcounts` (session × group total, who saved), `checkin_counter_teams` (event × serve team). No person columns (nothing for `merge.ts`). RLS on all. New module grant **Check-ins** (`checkins`) at Admin → Users.

**Permissions:** `attendance.view` (admin, staff; leaders/volunteers with a Check-ins grant), `attendance.count` (admin, staff, leaders with Check-ins edit; anyone on that event's counting team — scoped), `attendance.manage` (admin, staff, leaders with Check-ins manage).

**Code:** `src/modules/attendance/` — pure `report.ts` (ranges, weeks/months, `buildReport`, `trend`, `axisTicks`, CSV rows) and `sessions.ts` (session keys `s_/p_/e_/d_`, `mergeSessions`, `cleanCounts`); `queries.ts` (`counterPersonIds`, `listCheckinEvents`, `getCheckinEvent`, `eventSessions`, `getCountScreen`, `myHeadcountEvents`, `attendanceData`, `planAttendance`); `core.ts` (`_saveHeadcounts`, event / group / counting-team changes, `_deleteSession`); `actions.ts`; components `attendance-chart.tsx` (client, stacked bars), `count-form.tsx`, `download-buttons.tsx`, `checkins-tabs.tsx`, `event-form.tsx`, `event-nav.tsx`. Chart colors `--viz-1…8` in `globals.css` (light + dark, print forces light). Pages `/checkins` (+ `/new`, `/[id]`, `/[id]/settings`, `/[id]/sessions/[key]`), `/attendance`, `/my/serving/headcounts` (+ `/[eventId]/[key]`). Tests: `__tests__/report.test.ts`, `__tests__/sessions.test.ts`, `__tests__/attendance.integration.test.ts`, permission rows.

**Not yet:** bringing past Planning Center attendance over (a CSV import can be added if wanted); kids check-in itself (parts 2–4).

## 69. Check-ins part 2: kids check-in stations, rooms and security codes (Dec 12, 2026)

**Asked for:** check kids in from an iPad at the kids desk; rooms Nursery (birth to about 2–3), Preschool, Elementary (1st–5th); a kid tag and a parent tag with matching codes; kids numbers fill in the weekly attendance automatically. Printer model unknown for now — labels for a specific printer come later.

**Decisions (defaults, changeable in settings):**
- **Rooms** (`checkin_rooms`) belong to a check-in event, with optional age range (months) and/or grade range (-1 pre-K, 0 K, 1–12). Seeded for Sunday Morning: Nursery (birth – under 3), Preschool (3 and up through **Kindergarten** — the pastor said Elementary is 1st–5th), Elementary (1st–5th). Grades come from the birthday with the Texas rule (kindergarten the school year a child is 5 by Sept 1; school years start Aug 1). The room is only a suggestion; the volunteer can change it.
- **Check-ins** (`checkins`): one row per child per session (unique). Siblings checked in together share a 4-character **security code** (letters/numbers that can't be confused: no 0/O, 1/I/L, 2/Z, 5/S, 8/B), unique among children still checked in that session. Pick-up is by code; checking out keeps the attendance number.
- **Auto counts:** each room can add to a headcount group. After every check-in/undo, those groups are re-counted for the session and saved with `headcounts.from_checkins = true`; ushers' count screens show them as "from kids check-in" and can't type over them. If check-in isn't used that day, ushers count those groups by hand as before.
- **Station** at `/station` (outside the leader shell, full screen): pick the event (skipped when there's one), then tabs Check in · Pick up · Rooms. Today's session = today's plan/calendar date nearest now, else today at the event's usual time. Check-in only works for today.
- **Search** needs 4+ phone digits (matches the end of a number) or 2+ letters of a last name; too-short searches return nothing, so the station can't list families. Results show household name, adults' names and children's first names only.
- **Tags:** an on-screen code plus printable child tags and one parent tag (about 4 × 2 in each, one per page when printed) using the iPad's Print / AirPrint. Exact label sizes and designs wait for the printer model (part 3).
- **New family** at the station: grown-up (name + mobile) and children (name + birthday) become Visitor records (`created_via = "checkin"`) in a new household, audited `checkin.family_added`.
- **Privacy:** check-in volunteers necessarily see the searched family's children (first names, age/grade, room). Nothing else (no birthdays, notes, addresses, phone numbers); room lists show first name + last initial.
- Merge: `checkins` move to the kept record; when both were checked in to the same session the kept record's row wins (`merge.ts`).

**Permissions:** new `checkin.run` — admin, staff, leaders and volunteers with Check-ins **edit**. Rooms are part of event settings (`attendance.manage`).

**Code:** `src/modules/attendance/checkin-rules.ts` (pure: ages, `gradeFor`, `suggestRoom`, `roomRuleText`, codes, `parseFamilySearch`, `shortName`), `checkin.ts` (station reads, `_checkIn`, `_checkOut`, `_undoCheckin`, `_addFamily`, `_addRoom`, `_updateRoom`, `syncHeadcounts`), `checkin-actions.ts`; components `checkin-form.tsx`, `station-tabs.tsx`, `print-tags.tsx`, `new-family-kids.tsx`, `room-fields.tsx`. Pages `src/app/station/` (`/station`, `/[eventId]`, `/family/[householdId]`, `/tags/[sessionId]?code=`, `/pickup`, `/rooms`, `/new-family`); Rooms card in `/checkins/[id]/settings`. Tag styles `.hc-tag` / `.hc-no-print` in `globals.css`. Tests: `__tests__/checkin-rules.test.ts`, `__tests__/checkin.integration.test.ts`, permission rows.

**Next:** part 3 — labels sized for the church's printer + custom label designs, allergy/medical notes (extra protection); part 4 — parents pre-check from the members app; volunteer check-in; Planning Center attendance history import (last).

## 70. Check-ins part 4: parents pre-check kids from the members app (Dec 12, 2026)

**Asked for:** "Part 4" — parents pre-check their kids from the members app so the kids desk is faster on Sunday.

**Decisions:**
- **Who:** a grown-up (role head / spouse / adult, and 18+) in the child's household. New scoped permission `checkin.precheck` (every role, only for their own household — same rule as `household.family_edit`). Children 18 and under can't pre-check anyone.
- **When:** from **36 hours before** a service until **1 hour after** it starts, for check-in events that follow a service type's plans or a calendar event and have at least one active room. Events counted "by date" only aren't offered (no set dates).
- **What it does:** the child gets a **pending** check-in row (room suggested from age/grade, the family's 4-character code). Pending children are **not counted**, get **no tags** and **can't be picked up**. A child with no room for their age (e.g. a teen) must be checked in at the desk.
- **At the desk:** the station home lists "Pre-checked in the app — tap to confirm when they arrive"; on the family page pre-checked kids are already ticked in their room. Tapping **Check in** confirms them (same code), prints tags and fills in the kids counts.
- **Cancel:** "Not coming? Cancel pre-check" removes only still-pending rows of the parent's own children; children already confirmed at the desk stay.
- **Code shown to the parent** is a reminder to tell the desk; the printed parent tag is still what's needed at pick-up.

**Tables:** `checkins` gains `pending` (default false), `prechecked_at`, `prechecked_by_user_id` (→ users, set null). No new person columns (merge already moves `checkins`).

**Code:** `src/modules/attendance/precheck.ts` (`getMyPrecheck`, `_precheck`, `_cancelPrecheck`), `checkin-rules.ts` (`PRECHECK_OPENS_HOURS`, `PRECHECK_CLOSES_MINUTES`, `precheckOpen`, `GUARDIAN_ROLES`), station reads in `checkin.ts` skip pending rows for counts / tags / pick-up / room lists; actions `precheckFormAction`, `cancelPrecheckFormAction`; page `/my/check-in` (was "coming soon"); component `precheck-submit.tsx`. Tests: `__tests__/precheck.integration.test.ts`, `checkin-rules.test.ts`, permission rows.

**Next:** part 3 — labels for the church's printer, allergy/medical notes; volunteer check-in; Planning Center attendance history import (last).

## 71. Check-ins follow planned services; attendance chart first (Dec 12, 2026)

**Asked for:** ushers should only count services that are planned in Services and set up for check-ins — not add a Wednesday or a Sunday by hand. Every plan gets a check-in switch: on for every Sunday by default, but it can be turned off for a one-off service. On Attendance, a colorful bar chart should be the first thing you see; tapping a week shows that week's numbers.

**Decisions:**
- **Per-plan switch** `service_plans.checkins_on` (default **on**, so every existing and new Sunday plan has check-ins). The New plan form shows "Take check-ins & headcounts" (ticked) when a check-in event follows that service type; the plan page has a **Check-ins** card (On / Off + "Turn check-ins off/on", perm `serviceplan.update`). With no check-in event for the type, staff see "Set up check-ins for <type>" → `/checkins/new`.
- **Check-ins off** = that plan drops out of the check-in event's dates (usher headcounts, kids station, parent pre-check, plan Attendance card); counting it is refused. Turning it off also cancels parents' pre-checks the desk hasn't confirmed. Numbers already counted stay (the session still shows in lists and reports).
- **Ushers (counting teams)** only see events that follow Services plans (or calendar dates), only those dates, and can't count a date typed in by hand (`ForbiddenError`; the members-app "Count this date" box and route are gone). Admins, staff and leaders with Check-ins edit can still add a date by hand in the leader app (`canCountAnyDate`).
- **Kids station:** for an event that follows plans, no plan with check-ins on today → "No check-in today" banner and check-in is refused (`TodaySession.closed`). Events with dates by hand only keep today at the usual time.
- **Attendance page** (`/attendance`): date pills + "Bars by" Day/Week/Month/Year on top, then the **stacked bar chart** (taller, totals over the bars when ≤ 16 bars). Tap a bar → panel with that period's total and a colored bar per group with its number. Then the tiles; events + your own dates in "Choose events or your own dates"; the table is folded into "See every number as a table" (CSV downloads inside).

**Code:** migration `20270207000000_plan_checkins_on`; `attendance/queries.ts` (`eventSessions` filter, `canCountAnyDate`, `checkinEventsForType`, `planCheckins`, `myHeadcountEvents` plan/calendar events only), `core.ts` (`ensureSession` refuses off plans, `_saveHeadcounts` date rule), `checkin.ts` (`todaySession().closed`, `_checkIn` date-key rule); `service-planning/plans-actions.ts` (`_setPlanCheckins`, `setPlanCheckinsFormAction`, `_newPlan` `checkinsOn`); `attendance-chart.tsx`; pages `/attendance`, `/services/new`, `/services/[id]`, `/my/serving/headcounts`, `/station/[eventId]`. Tests in `attendance.integration.test.ts` and `checkin.integration.test.ts`.

## 72. Attendance filters + simpler Check-ins (Dec 12, 2026)

Asked for: the attendance page laid out like Planning Center's (a date drop-down instead of a row of pills, filters on the left), and a much simpler Check-ins page.

- **Attendance** (`/attendance`):
  - **Date drop-down** (`components/range-select.tsx`): Last 7 days, Last 30 days, Last 8 weeks, This month, Last 6 months (default), This year, Last 12 months, Last 2 years, All time, Custom dates (from/to boxes appear). Ranges of a month or less group by day.
  - **Day / Week / Month / Year** switch next to it.
  - **Filters on the left** (iPad and wider; folded "Filters" button above the chart on a phone):
    - *Events*: tick one or more to chart them; none ticked = every event; "Include archived events".
    - *Headcounts*: one tick per group (Sanctuary, Kids, Preschool, Nursery, Youth…) with Select all / Clear all — e.g. just kids. Address bar `groups=a,b` (`none` = cleared). The CSV download follows the same filters.
    - *Colors* (one event): a color per group, or adults / youth / kids.
  - Chart card shows "Average attendance: N a week"; tiles and the folded table below.
  - `report.ts`: new presets `7d`, `30d`, `month`; `ReportParams.groups`. `queries.ts` `attendanceData`: `groupChoices` + group filter.
- **Check-ins** (`/checkins`): big tiles — **Check kids in** (station; only with `checkin.run`), **Enter headcounts** (and, from § 73, Stations, Labels, People) — then "What we count": one card per event (name + last count), **Open**, and a ⚙ for settings (managers). The "Coming next" box is gone.
- **One event** (`/checkins/[id]`): tabs across the top — **Dates**, **Settings** (managers), **Kids station** (`checkin.run`); the stale "Soon" items are gone. Dates not counted yet show an **Enter count** button. "Add a date by hand" is folded at the bottom and only for people who can count any date (staff).
- No new permissions, no schema change.

## 73. Check-ins: Stations, Labels, People + allergy notes (Dec 12, 2026)

Asked for: Check-ins tiles for **Stations** (set up the iPads and the label printer), **Labels** (what tags say, like allergies) and **People** (who was checked in and how often), instead of "See attendance" (that's the Attendance tab). Answers: probably a Brother QL printer; allergies seen by staff, the family and the volunteer checking the child in; typed by parents + staff.

- **Check-ins home** tiles: Check kids in · Enter headcounts · Stations · Labels · People (each only for people who can use it).
- **Stations** (`/checkins/stations`, `/checkins/stations/[id]`): `checkin_stations` (name, event it opens to or "choose each time", printing AirPrint/off, label size, last used). **Launch** marks it used, remembers this iPad (`hc-station` cookie) and opens the station; the tags page prints at that station's size (`@page` from `label-rules.ts`). Sizes: Brother QL 62 × 100 mm (DK-1202, default), Brother QL 29 × 90 mm (DK-1201), regular paper. A setup guide for the Brother printer is on the page. Managers (`attendance.manage`) add/change/remove; `checkin.run` sees + launches.
- **Labels** (`/checkins/labels`): `checkin_labels` (one row per kind, `child` / `parent`; no row = everything on): last/family name, room, event, date, allergies (child), a short message; live preview at each size. Shared `components/tag.tsx` (ChildTag / ParentTag) prints the real tags too. `attendance.manage`.
- **People** (`/checkins/people`): `people-report.ts` `checkinPeople` — everyone checked in (not pending) in the last 30 days / 3 / 6 / 12 months, per event, with a name search: times "x of y services", rooms, last here, **New** (first check-in ever is in the range). Admins + staff only (`attendance.view` + `people.read_minors`).
- **Allergies & medical notes**: `person_medical` (one row per person; `src/modules/medical/`). New perms `medical.read` / `medical.edit`: admin + staff anyone; everyone else only people in a household where they're a grown-up (18+, head/spouse/adult), or themselves with no household. Check-in grants never give these. The station gets notes only for the children of the family on screen (`medicalForCheckin`) — warning on the check-in screen and on the child's tag (when the label has allergies on). Edited on the leader profile ("Allergies & medical" card) and by parents in the members app (My family → Allergies & medical, `/my/family/[id]/medical`). Audit: `medical.updated` on every change (no note text), `medical.viewed` when staff open someone else's family (≤ once per person per 30 min). Merge keeps both records' notes.
- Migration `20270208000000_checkin_stations_labels_medical` (RLS on all three); `person_medical` is in `merge.ts`.

## 74. Bigger Home dashboard cards (Dec 13, 2026)

Asked for: Home cards as big as Planning Center's — easier to see and tap.

- `DashboardCard` (`src/components/shell/dashboard-card.tsx`): taller cards (min 19–22rem), bigger padding, 48 px icon, title `text-xl`/`text-2xl`, body `text-base`, a big **View more** link at the bottom (44 px tap height), thicker color band. Container queries (`@container`) let lists use two columns when the card is wide.
- New `PersonGrid` + `PersonRow`: people (birthdays & anniversaries, new profiles) shown with a 48 px round initials badge, name, and "Dec 15 · Birthday".
- Bigger numbers (stats `text-4xl`, counts `text-5xl`), schedule Accept / Decline buttons 44 px tall, rows at least 48 px tall, bigger quick-link pills in the greeting.
- Grid: one column on phones, two on iPad (portrait and landscape), three on wide screens.
- No data or permission changes.

## 75. Full-width leader app, big tabs, round back button, People overview (Dec 13, 2026)

Asked for: the leader app should use the whole screen like Planning Center (not a narrow middle column on the iPad); big tabs instead of small ones; a big round back button everywhere; People should open on a dashboard with bar graphs.

- **Full width.** The leader shell (`src/app/(app)/layout.tsx`, `shell-header.tsx`) no longer caps width (`px-4 sm:px-6 lg:px-8`). Page roots under `src/app/(app)` dropped their `mx-auto max-w-*` wrappers (the print page keeps its width). The profile page puts its cards in two columns on `lg`.
- **Round back button.** `src/components/back-link.tsx` `BackLink` — 48 px circle with an arrow, then the label; the whole thing is one tap target, hidden when printing. Every old "← …" link in the app (leader app, members app, station) now uses it.
- **Big tabs.** `src/components/big-tabs.ts` (`bigTab(on)`, `bigTabsRow`, `bigTabSoon`): 48 px rounded tabs, the current one filled teal. Used by Registrations, Check-ins (Check-ins / Attendance and an event's Dates / Settings / Kids station), Services (plan Order / Teams, service type tabs, team Members / Settings). Group and Configuration left tabs (`GroupTabs`) are 48 px too. `src/components/section-tabs.tsx` `SectionTabs`: a row of big tabs plus a **More** menu (on phones the extra tabs just continue the swipeable row); best-matching link lights up, else the `fallback` tab.
- **People tabs.** `src/app/(app)/people/layout.tsx`: Overview · People · Lists · Workflows · Forms, **More**: Stats, Tags, Email, Fields, Duplicates, Import, Export — each only when the viewer has its permission. The old row of small tool buttons on the People list is gone.
- **People overview** `/people/overview` (the Browse → People tile goes here): 
  - **Ages** — stacked columns per age group (0–5 … 65+) split Female / Male / Not set, with a legend of totals and a screen-reader table (`ageByGender`, `genderTotals` added to `computePeopleStats`; `gender` added to `StatsPerson`).
  - **Membership types** — donut of statuses with a legend that links to the filtered People list (`statusSlices`: first four statuses get the chart colors in order, extras fold into "Other", "No status" is gray).
  - **Recently created profiles** (6, "about 8 hours ago"), **My workflow cards** (your task cards, "You're all caught up!" when none), **Potential duplicates** (links straight to the merge page).
  - Code: `src/modules/people/overview.ts` (`getPeopleOverview`), pure `overview-rules.ts` (`timeAgo`, `niceScale`, `statusSlices`, `arcPath`, `CHART_COLORS`), `components/overview-charts.tsx`.
  - Chart colors teal `#0197B2`, gold `#E0A023`, plum `#8A5A9E`, coral `#F26B4F` (checked for color-blind separation); every number is also printed, so nothing relies on color alone.
- **Permissions:** no new ones. The page needs `people.read`; charts need `people.stats`; duplicates need `people.merge`; workflow cards need `workflow.work`. Children (18 and under) are counted and listed only for viewers with `people.read_minors`.

## 76. Big buttons everywhere, no small "text →" links (Dec 13, 2026)

Asked for: no small print with arrows; every button big and easy to tap, like the Order / Teams tabs.

- **Buttons** (`src/components/ui/button.tsx`): every size is bigger and pill-shaped — default 44 px, `sm` 40 px, `lg` 48 px, `xs` 36 px, icon buttons 36–48 px; text `text-base` semibold; icons 20 px.
- **Text boxes and drop-downs** are 44 px tall with `text-base` (`Input`, and the shared select class strings).
- **Menus:** `menuButton` / `menuButtonPrimary` in `src/components/menu-item.ts` — the 48 px pill that opens Actions / ⚙ / Add menus; menu rows 44 px.
- **No more "text →" links.** The plan page's "Matrix →" / "Serve teams →" are gone (the big Matrix and Manage teams buttons at the top do the same). "See attendance", "Open the check-in station", "Manage in the leader app" and the team-requests banner are big buttons now. `pillLink` (`src/components/big-tabs.ts`) turns other small text links (Edit, Manage, Add a child, Done, Email everyone, Show archived …) into 44 px pill buttons.
- Plan page Teams board: "Change number" / "Add someone extra" are pill buttons, remove is a round ✕ button, and the board no longer spills sideways on a phone.
- Checked at phone and iPad width: no page scrolls sideways. No data or permission changes.

## 77. Section buttons in the top bar; Browse leaves the bottom bar (Dec 13, 2026)

Asked for: switch between Calendar, People, Services, Groups … from buttons along the top instead of Browse at the bottom; remove the three buttons under the name on Home.

- `src/components/shell/section-bar.tsx` `SectionBar`: one 44 px pill per section, in `SECTIONS` order (`nav-config.ts`: Calendar, People, Services, Groups, Check-ins, Registrations, Settings), the current one filled teal (`activeSection`). Only sections the person may open (`allowedModules` in `src/components/shell/module-access.ts`, shared with `/browse`).
- Wide screens (`lg`, iPad sideways): the buttons sit in the top bar in place of the page title. Narrower (iPad upright, phones): their own swipeable row under the top bar.
- Bottom bar is Home · Tasks · Notifications · Search (Browse removed; `/browse` still works).
- Home: the Calendar / People / Services quick links under the greeting are gone.
- No data or permission changes.

## 78. Calendar arrows stay put (Dec 13, 2026)

Asked for: the month arrows jumped from the right (December) to the left (January) because they sat after the month's name.

- `src/modules/calendar/components/toolbar.tsx`: first row is Today · ‹ · › then the title, Create on the right — the arrows no longer move with the length of the month's name. On phones the title sits on its own line above them.
- Toolbar buttons are 44 px (Today, arrows, Share, Rooms, Approvals, Requests, views) to match § 76.
- No data or permission changes.

## 79. Registrations stand on their own + Connections (Dec 13, 2026)

Asked for: make a registration without making a calendar event first, then tie a calendar event, registration, service plan and check-in together from a "Connections" tab on each.

- **Registrations stand alone.** `registrations.event_id` is now optional; a registration has its own `name`, `description`, `location`, `starts_at`/`ends_at`/`all_day`, `show_in_app` and `guests_allowed` (migration `20270215000000_registration_connections`, additive). `/registrations/new` asks only for the registration's own details; Configuration's first page is "About". When connected, the calendar event supplies dates, picture and approval; the registration's own name/description/location win when filled in. Pure `when.ts` (dates form ↔ stored times), `info.ts` (`regInfo`, `liveRegistration`).
- Guests can sign up for a standalone registration only when "Guests can sign up" is ticked; members see it in the app only when "Show in the members app" is ticked.
- **Connections** (`src/modules/connections/`): `actions.ts` (connect/disconnect event ↔ registration, registration ↔ check-in, check-in ↔ calendar event, make a check-in or a service plan for an event), `queries.ts`, `core.ts` (`detachRegistration` copies the event's name/dates into the registration before letting go). Screens: event page Connections section + button, registration Connections tab, plan page Connections tab, check-in event Connections tab.
- New calendar event: the "Take sign-ups" box became a Registration choice — None / Make a new registration / connect one already made. "Make a calendar event" from a registration prefills the event form.
- Deleting a calendar event keeps its registration (it becomes standalone with the event's dates). Services can take registrations now.
- One registration per event (unchanged). No new tables, no new permissions — reuses `registration.manage`, `attendance.manage`, `serviceplan.create`.
- Known limits: a standalone registration has no picture (pictures come from the calendar event); editing a repeating event replaces its rows, so a registration on a replaced date is hidden (as before).

## 80. Delete and archive registrations (Dec 13, 2026)

Asked for: deleting a test registration "wouldn't work", and a way to archive one with a place to see everything archived.

- Delete worked on the server, but the Actions menu item only jumped to the bottom of a long Settings page, so on the iPad it looked like nothing happened. It now opens its own page, `/registrations/[id]/delete`, which offers **Archive** first (keeps everything) and **Delete registration** (or **Turn off sign-ups** when connected to a calendar event) below. After deleting you land on the list with "Registration deleted."
- **Archive:** `registrations.archived_at` (migration `20270216000000_registration_archive`, additive). Archiving also closes sign-ups; it drops off the leaders' list, the members app and the Connections pickers. Leaders see archived ones at **Registrations → Show → Archived** (newest first). An archived registration shows a yellow banner with **Bring back**; bringing it back leaves it closed (reopen from Settings).
- `_archiveRegistration` (perm `registration.manage`, audit `registration.archived` / `registration.unarchived`); `listRegistrations(user, now, { archived })` — the archived list is leaders only.
- No new permissions.

## 81. Add many plans at once (Dec 13, 2026)

Asked for: add about 12 plans at a time, all copying one template (like Planning Center's Add Plans quantity box).

- `/services/new` is now **Add plans**: **How many** (1–52), one a week, **Starting on**, time, template, series and title — all copied into every plan. "This week's topic" only applies when adding one plan.
- A date that already has a plan of the same service type **at the same time** is skipped (so a 9 AM and an 11 AM service on one day both work, and running it twice doesn't make duplicates). Adding several lands on Services with "Added 12 plans." (plus how many were skipped); adding one still opens the plan.
- Pure `planDates` in `plan-rules.ts`; `_newPlans` in `plans-actions.ts` (perm `serviceplan.create`, each plan made by the existing `_newPlan`, so audit and calendar rows are unchanged). No schema change, no new permissions.

## 82. Giving through Planning Center, inside the app (Dec 13, 2026)

Decided: stay with **Planning Center Giving** (lower fees than Tithe.ly, "cover the fee" box, givers keep their recurring gifts). Asked for: giving that feels built in — then, simpler: just one big **Give now** button (no verse banner, no fund list, no extra options).

- `/my/giving` = title + one big **Give now** button + "Secure giving through Planning Center." It opens the church's Church Center giving form (`heartcitytx.churchcenter.com/giving`) in a window **over the app** using Planning Center's own Church Center modal script (`js.churchcenter.com/modal/v1`, link with `data-open-in-church-center-modal`). Givers pick fund, amount and "cover the fee" there; card/bank details go straight to Planning Center. If the script can't load, the link opens in a new tab.
- Look (pastor, Dec 13 2026: "bigger… more lively", history/statement links removed for now): a Deep Water → Teal card with soft drifting Coral and Sunshine glows, the HC mark, "Giving", a one-line thank-you, and a 96 px white **Give now** pill with a gentle pulse (`animate-hc-float` / `animate-hc-glow` in `globals.css`, `motion-safe:` only). Same look in light and dark.
- **No setting needed:** `src/lib/giving.ts` `churchGivingUrl` falls back to the Church Center page; `GIVING_URL` in Vercel still overrides it. `isChurchCenter` decides whether the in-app window is used.
- App Store note: Apple usually wants donations to open in a browser view; when we wrap the app for the stores the Give button may need to open Church Center in Safari's in-app sheet instead.
- No schema change, no new permissions.

## 83. Members app tab icons (Dec 13, 2026)

Pastor: Giving and Serving looked the same; then picked a **solid (filled) icon style** from another church app's screenshot (style only — we don't copy their artwork). Each bottom-bar tab now has its own solid shape: Home = HC mark, **Groups = three people**, **Serving = handshake**, **Giving = hand holding a heart**. Shapes come from the open-source Phosphor Icons "fill" set (MIT), inlined in `src/components/brand/tab-icons.tsx` (`GroupsIcon`, `ServingIcon`, `GivingIcon`) — no new package. The same icons show in the page-title chips (`PAGE_TITLES`) and the Serving page headers; the Give now button keeps a coral heart; Prayer keeps the outline hand-and-heart. No schema change, no new permissions.

## 84. Members app on iPad + computers, prayer group as a full group (Dec 13, 2026)

Pastor: the iPhone view looks good, but on tablet and computer everything was small; remove the "account isn't linked" note on Home; feature the prayer group on Home (joined → open it, not joined → Join) and make it a real group with group settings.

- **Wide screens:** `globals.css` scales the whole members app up (`html:has(.hc-warm)` → 112.5 % from 768 px, 118.75 % from 1280 px; everything is in rem). The page, header and bottom bar widen (`md:max-w-6xl`, bar `md:max-w-xl`). On Home the latest message and the prayer group sit side by side (`lg:grid-cols-[3fr_2fr]`), and the swipe rows (quick links, events, past sermons; also Events and Media pages) become grids from `md`. Giving's card stays `max-w-2xl`. Phones unchanged.
- **Home:** the "Your account isn't linked to your church record yet" note is gone (other pages still explain it where it matters).
- **Prayer group card** (`church-chat-card.tsx`): bold Deep Water → Plum → Coral card. Joined: newest two messages (tap → chat), **Open group** (its group page) and **Chat**. Not joined: **Join the prayer group** (one tap; no church record → the group page asks their name).
- **Full group page:** `/my/groups/church-prayer` no longer jumps to the chat. It's the normal group page (events, chat, resources, leaders' tools and settings) with its own adults-only Join / Leave (`ChurchJoinPanel` in `src/modules/groups/components/church-join-panel.tsx`, shared with the chat page). `getGroupForMember` lets adults (and accounts with no record yet) see this group so they can join; **children never** (server check, `isAdultWithRecord`), staff always. Joining lands on the group page; the chat's Back goes to the group page. Staff see a **Group settings** button (leader app `/groups/<id>/settings`), where name, picture, description, member-list privacy etc. are changed like any group.
- No schema change, no new permissions. Test: `church-chat.integration.test.ts` "is a full group page".

## 85. Featured events on the members Home

The members app Home no longer lists every upcoming event or "You're serving" (both still have their own tabs). Instead a **Featured** row shows only what a leader chose:

- **Calendar event form** → "Featured event" box (`events.featured`). For a repeating event, Home shows only the next date.
- **Registration → Configuration → About** → "Featured" box (`registrations.featured`). A registration whose calendar event is featured counts as featured too.
- An event with sign-ups opens its sign-up page; otherwise the event page. Closed, archived and past items drop off. Up to 8, soonest first; the row is hidden when nothing is featured.
- Pure picker `src/modules/congregation/featured.ts` (`pickFeatured`); `listPublicEvents(..., { featured: true })`; `RegistrationRow.featured`. "Your sign-ups" stays.
- Migration `20270217000000_featured` (two boolean columns, default false). No new permissions — the boxes sit on forms that already need `event.update` / `registration.manage`.

## 86. Bigger pages on iPad and computer (members app)

Home was laid out big in § 84; the other members pages (Groups, Serving, Events, Media, Prayer, Giving, group pages, sign-ups…) looked small beside it. From 768 px wide every page except Home gets `zoom: 1.15` (1.2 from 1280 px) — `.hc-content > :not(.hc-home)` in `globals.css`; the layout's content wrapper is `.hc-content` and Home's root is `.hc-home`. Text, icons, buttons and spacing all grow together and still fill the width. Phones unchanged. No schema or permission change.

## 87. Events page: tickets, posters, calendar (members app)

The members Events page (`/my/events`) is now three parts, chosen from three mock-ups (Option B plus a Month view):

1. **You're going** — a Deep Water → Teal band (coral/sun glows) with the family's sign-ups as tear-off tickets (coral / sunshine date stub, dashed edge). Nothing yet → "You haven't signed up for anything yet" and a button down to Sign up now.
2. **Sign up now** — open registrations the family isn't in, as big swipe cards (grid on iPad/computer): picture or a gradient in the calendar's colour, name, date, and a coral spots-left bar when there's a limit ("Full · join the waitlist" when full).
3. **Church calendar** — `ChurchCalendar` (client component, `src/modules/congregation/components/church-calendar.tsx`): **Week** = a swipe strip of days (coral dot = events), **Month** = a month grid (teal dot; ‹ › within the next 120 days). Tap a day to list its events (multi-day events show on each day). Then the **Add to my calendar** button (the webcal feed, unchanged).

Pure `src/modules/congregation/event-days.ts` (`groupByDay`, `monthsBetween`, `daysBetween`) + tests. No schema or permission change.

## 88. Serving page — big tiles + team icons

Members app `/my/serving` follows mock-up Option C (no category filters on Join a team).

- **Three tiles** (`serving-tabs.tsx`): Join a team (`/my/serving/join`, everyone), My schedule (`/my/serving`), Leaders (`/my/serving/team`). Leaders is unlocked for anyone `leaderTeams(user)` returns: every active team for users with unscoped `team.lead` (admin, staff, Services editors), otherwise the teams they lead. Everyone else sees a lock.
- **Join a team:** one card per team: icon/logo, name, description, "Led by …", and **Ask to join** (`teamJoinState` in `request-rules.ts`). Tapping it opens the team's positions and an optional note. Requests are still per position and adults only. **Requests now alert the team's leaders** (email + push) with a link to `/my/serving/team?team=<id>&view=team`. Teams without leaders still alert schedulers.
- **My schedule:** a coral "N shifts need someone" banner (→ `/my/serving/open`), a timeline of your weeks (`AssignmentList timeline`, status "Can't make it" for declined), and days off as removable chips plus "Add days", which returns here. Headcounts and How often links sit below.
- **Leaders:** a team picker and a Schedule / Team switch.
  - Schedule shows week cards (pure `lead-weeks.ts`: filled/total, bar, who is on each position, Fill → `/my/serving/team/[planId]`), or the Full grid (`?view=grid`).
  - Team (`getLeadTeam`) shows Asking to join (Accept / Decline via `_decideServeRequest`, which now also accepts that team's leaders, audited `via: team_leader`). Requests from people 18 and under are counted, never shown. It also has **Add someone**: a name search of adults (name only, at least 2 letters, 8 results) → `_leadAddVolunteer`. The roster's Remove calls `_leadRemoveVolunteer`. Children show as "Youth volunteer" and only staff change them.
  - These use the existing resource-scoped `team.lead` (no new permission). Audit actions: `team.volunteer_added/removed`.
- **Team look:** `ministries.icon` (built-in key, `team-look.ts` `TEAM_ICONS`, lucide icons in `components/team-badge.tsx`), `ministries.color` (brand colours) and `ministries.icon_image_key` (optional uploaded square logo through storage; object key only).
  - Edited in the leader app: team → Settings → **How this team looks**, which also sets the description shown on Join a team. Uses perm `team.manage`, `look-actions.ts`, and `WideImagePicker square`.
  - With no choice saved, a team shows its first letter on a colour picked from its name.

## 89. Groups page — My groups up top, one-page group (members app)

Members app Groups follows mock-up Option B. No category or tag filters.

- **`/my/groups`:** **My groups** as big swipe cards (a grid on iPad/computer, `components/member-cards.tsx` `MyGroupCard`): the group picture, or a steady brand gradient picked from the group id; the name and "schedule · place" over it; a chip on top — coral for the leader's update or a cancelled next meeting, a calm white chip for the next meeting, sunshine for "Asked to join"; underneath, the last chat message ("You: …", time ago) or "No messages yet — say hi!". Then the church-wide prayer group card, then **Join a group**: every other listed group as picture cards, two across (`JoinGroupCard`: type, name, schedule, Join / Ask to join / Full for now).
- **`/my/groups/[id]` for people inside** — one scrolling page, no tabs: picture hero (round back button, type, name, "schedule · place", You lead / You're in), the leader's **update** (coral card), **Chat** (last 3 messages, the message box when they may post, Open chat ›), **Resources** (first 4; leaders get "Add or change ›"), **About** (when, where, leaders, contact, tags, description), Coming up, membership (join/leave for the family), then the leader tools as before (requests, roster, group details, welcome & requests). Outsiders see the hero, About and Join only.
- **Leader updates:** `groups.update_text`, `update_posted_at`, `update_until` (church date, last day shown), `update_by_user_id` (migration `20270219000000_group_updates`; no person column, so nothing for `merge.ts`). The group's own leaders post, change or take down an update on the group page (`update-actions.ts`: `_postGroupUpdate`, `_clearGroupUpdate`, resource-scoped `group.lead`, so staff with `group.edit` too; audited `group.update_posted` / `group.update_removed`). The last day defaults to the next meeting day (or a week) and may be today to 60 days ahead (pure `update-rules.ts`). Posting also puts "📌 Update: …" in the group chat, so the usual chat alerts go out (members and grown-ups of children in the group; not the author, not people who muted the chat). It hides itself after its last day.
- **Reading:** `highlight-queries.ts` — `getMyGroupHighlights` (only groups the user is active in: update, last message, next group event), `getGroupUpdate` and `recentChatMessages` (only people who can read the chat; the preview is skipped for staff oversight, who read in the full, logged chat page).
- No new permissions.

## 90. Home — "This Sunday" first (members app)

The pastor picked Option A from the Home options page, with changes: the Sunday card's buttons are Watch live · **Serve** · Check kids in; the card can show a photo or a silent video; the quick-link bubbles stay; Past sermons go; Latest message gets **See all**.

- **Order on `/my`:** Sunday card → **Your week** → quick links (Ask for prayer, service time / directions, **Invite a friend**, Connect card, Merch, Rent our building — the same sideways row, a grid on iPad/computer) → Featured → prayer group card → **Latest message** (one card, "See all" → `/my/media`). Removed: the big page title, the Watch/Invite/Prayer/Check-in pills, Your sign-ups (they're in Your week) and Past sermons.
- **Sunday card** (`congregation/components/sunday-card.tsx`): the next service plan (`home-queries.ts` `getNextService` — the first plan from 90 minutes ago on, so it stays up during the service), its day ("Today", "This Sunday · Dec 20", "Sunday · Dec 27"), time, "Series: X · Week N" (or the topic), a countdown (`countdown.tsx`, ticks every 20 s, "Live now" in the first 90 minutes) and the three buttons. With no plans it shows the usual service times. Full width on a phone, rounded on bigger screens.
- **Photo / video behind it:** one-row table `home_hero` (`image_key`, `video_key`, `updated_by_user_id`; migration `20270220000000_home_hero`, RLS on; no person column, nothing for `merge.ts`). Set at **Settings → Home picture** (`/admin/home`), new perm **`home.manage` (admin only)**. Photo: cropped on the device to a JPEG ≤ 1.5 MB like event pictures. Video: MP4 / MOV ≤ 30 MB, uploaded from the browser straight to private storage with a signed link, then checked (key shape, size, type) before it's used — a bad upload is deleted. Replacing or removing deletes the old file. Every change is audited `home.hero_changed`. Code: `home-actions.ts`, pure `home-rules.ts`, `components/home-hero-forms.tsx`. Needs the `STORAGE_*` settings.
- **Playing the video:** muted, looping, inline, no controls, the photo as its poster; it isn't loaded when the phone asks to save data (`Save-Data`) and is hidden when the phone asks for less motion. A dark shade keeps the words readable. Neither set → the teal card.
- **Your week** (`components/your-week.tsx`, `getMyWeek`): the next 7 days of the person's serving (not declined; unanswered ones say "Can you serve?" with an **Accept** button), their groups (a leader's update or a cancelled meeting in coral, otherwise the next meeting) and their sign-ups, in date order with Today / Tomorrow / weekday. Nothing → "Nothing on your calendar this week. See you Sunday!"
- **Always a date + countdown (follow-up):** with no service plan made yet, the card uses the next regular Sunday at 10 AM church time (`SUNDAY_SERVICE` in `calendar/share/church.ts`, pure `nextSundayService`, keeps today's for 90 minutes after it starts). The series chip comes from the plan's own series; else a series used by a week in the last 21 days (counting on: "Week 4"); else the newest active series in **Services → Series** (name only). Labels read "This Sunday · Dec 20", or "Next Sunday · Dec 20" when it's a week away. The card is shorter on iPad / computer.

## 91. Members app: one-tap joins, no leader-app button, Leaders tile locked

- **Groups:** the "Manage in the leader app" button is gone from members-app group pages (staff use the leader app directly). The prayer group's "Group settings" link stays for staff.
- **One-tap joins:** people with a church record already joined with one tap. Signed-in people **without** a record used to type their name; now the name on their account is filled in and folded away ("Joining as Casey Lane · Change"), so Join / Ask to join is one tap (`people/components/my-name-fields.tsx`; shown with boxes only when the account has no full name). Same for the prayer group.
- **Serve teams:** a team with one spot to ask for has an **Ask to join** button that sends the request straight away (the note is optional, folded away); teams with several spots still let you pick. Signed-in people with no record can now ask too: `_requestToServeAsNewPerson` makes their Visitor record from the account name (`people.create_self`, only while unlinked), then asks (`serve.self`), still adults only. `getMyServeOverview` shows the teams to them.
- **Leaders tile** on Serving is now really locked — not a link, grey with a lock and "Team leaders only" — for anyone who doesn't lead a serve team (staff and admins, who may schedule every team, keep it). The Leaders page itself still refuses anyone else.
- No new permissions.

## 92. Pick anyone in your household (groups, serve teams, events)

Like choosing attendees in Planning Center: a grown-up in a household (head, spouse, adult — `familyFor`) can sign up anyone in it.

- **Shared picker** `congregation/components/household-picker.tsx`: each person is a big tappable row (initials, name, "(you)", "Child"), you're ticked by default; people who can't be picked are greyed out with the reason. "Add a child to my family" goes to `/my/family/add-child?back=…` (household grown-ups only, `household.family_edit`) and comes back to the sign-up (`safeMyReturn`).
- **Groups:** "Who's joining?" uses the picker (it already joined the whole family; now it always shows and has Add a child).
- **Serve teams:** "Who's asking to serve?" when the household has more than one person. One request per ticked person. `_requestToServe` takes an optional `personId`: only someone in a household where you're a grown-up (else Forbidden), adults only (children greyed out: "Under 18 — a team leader adds them"). Audit `serve.requested` records `forPersonId`.
- **Events:** the attendee step already had "Choose…" per spot from your family; it now also has **+ Add a child to my family** (and on "Everyone in your family is already registered").
- No new permissions or tables.

## 93. Services Overview — "This Sunday first" (leader app)

The pastor picked Option A from the Services mock-ups. `/services` now opens on an Overview; the old Plans home (month calendar + service types) is **All plans** at `/services?view=plans` (month arrows keep `view=plans`; "See all plans" links there).

- **Header:** big "Services" title; Matrix · Teams · Series pills, coral **+ New plan**, ⚙ menu (serve teams, requests, service types) as before.
- **Next service card** (`components/services-overview.tsx`): teal band with "This Sunday · Dec 20 · 10:00 AM", the series name (or plan title), service type · Week N · "topic", chips "5 days to go" and "Order: 62 min", and a **spots filled ring** (schedulers only). Under it the first 6 items of the order of service with their start times (no section heading left hanging) and **Open plan**.
- **Open spots** (schedulers): from the schedule matrix (`getScheduleMatrix`, so type teams, needs and children rules all match), summed by pure `overview-rules.ts` (`planCoverage`, `spotNote`, `percentFilled`). Each spot says who declined (grown-ups only; children never named) with **Find someone** → the plan's Teams tab at that position (`#need-<id>`); **Fill all** → the existing Fill open spots preview for that plan.
- **Haven't answered:** count of people still waiting + "N people asked to join a team" (→ requests). **Remind** (`overview-actions.ts` `_remindWaiting`, perm `serviceplan.assign`) re-sends the "you've been scheduled" email + app alert to everyone still waiting on that plan; each spot at most once a day (`service_plan_assignments.nudged_at`, claimed before sending so a double tap never double-sends); audited `plan.reminded`.
- **Coming up:** the next 3 plans with a fill bar (teal ≥ 80%, sun ≥ 50%, coral below) and "11 of 20 filled", plus **+ Add weeks** (→ New plan).
- Non-schedulers see the card and order without coverage. No services planned → a friendly empty card with New plan.
- No new permissions. Migration `20270221000000_assignment_nudge` (additive column).


## 94. Matrix, Serve teams and Plan page — Option A look (leader app)

The pastor picked the dark "This Sunday first" mock-ups for the other Services pages.

- **Matrix** (`/services/schedule`): **4 weeks · 8 weeks · Month** switch (default is now the next 4 plans, `DEFAULT_COUNT` prev 0; "Show last week" adds one back; Month has ‹ › arrows). Each week is a card — weekday, date + time, series · week N (tap to change series/topic), a fill bar (teal ≥ 80%, sun ≥ 50%, coral below); the next service's card is teal. Rows grouped by team with the team's colour dot (`ScheduleMatrix.teams[].color/icon`). Cells are big pills: accepted = solid teal, waiting = sunshine outline, said no = crossed out on coral, open = dashed coral "+ Add" (tap opens the same pick/remove box). Legend underneath; "Pick exact weeks" folded below. The old Previous/Next number boxes are gone. Service-type pills only show when there's more than one type.
- **Serve teams** (`/services/teams`): a card per team — badge (§ 88), name, "N people · N positions", leader initials, how full it is for the next service ("5 of 6 · 1 open", `teamCoverage` over the matrix; schedulers only), leaders + last scheduled. Teal banner with initials and "Kara → Worship · …" when people asked to join (schedulers only), **Review** → requests. Coral **+ Add team**; Actions menu (Requests, Matrix, Services). `listTeams` adds `icon`, `color`, `iconImageKey`, `leaderInitials` (adults only — leaders are adults).
- **Plan page** (`/services/[id]`): teal header — back button, series art, "Sunday, Dec 20 · 10:00 AM", series title (or plan title), chips Week N · “topic”, Order length, Kids check-in on, Draft/Completed; ‹ › previous/next plan, **Print**, white **Actions** (Matrix, Serve teams, Edit details, Save as template, Delete). Tabs **Order · Team · Connections**. The Order tab is only about the plan: roomy rows (start time, title, coloured kind chip, length, ↑ ↓ edit remove), one add bar; beside it the series card (week N of M), minutes / items / songs, Times, Notes, Check-ins, Attendance, Change series or topic. No open spots or people on the Order tab — those stay on the Team tab, as the pastor asked.
- `series-weeks.ts` (pure `weekNumbers` + `seriesWeeks`) gives "Week N of M". No new permissions, no migration.

## 95. Services access levels — no access, team member, team leader, staff

The pastor set four levels for Services:

1. **No access** — sees nothing in Services. In the members app they can only ask to join a serve team (`serve.self`, § 61).
2. **Team member** (on a position's roster) — members app only: their schedule, accept / can't serve, days off (blockouts), open shifts to pick up (`assignment.claim`). Unchanged.
3. **Team leader** (added to a team's **Team leaders**, `team_leaders`) — everything for **their own team**, in both apps:
   - **Members app** Serving → Leaders as before (§ 63 / § 88), plus a card "Positions, settings and the full schedule" that opens the team in the leader app.
   - **Leader app**: a member-role leader may open `/services/*` pages (`isServicesPath` exception in `(app)/layout.tsx`; every other leader-app address still goes to `/my`). The Services section appears because team leaders now have `serviceplan.read` (every plan). On the Services Overview, Matrix, Serve teams, a team's page and a plan's Team tab they see **only the teams they lead** (`AppUser.ledTeamIds`; `scopedTeamIds`/`teamScope` in queries, `getScheduleMatrix` skips other teams), adults on those rosters to pick from, and never anyone 18 or under by name ("Someone (hidden)"; children's spots can't be removed — staff only).
   - They can: schedule and unschedule (`_assignPerson` / `_unassignPerson` route non-schedulers through `_leadAssign` / `_leadUnassign`: roster adults, future plans), set how many are needed (`_setPlanNeed`), add / rename / archive positions, add or remove adults on a position, set someone's "how often", change the team's settings, scheduling defaults and look (`src/modules/scheduling/team-access.ts`: `requireTeamAccess` / `requirePositionAccess` — the usual permission, or **really leading that team**; the Services "edit" tick alone does not count).
   - They can't: make or archive teams, add or remove team leaders, "Fill all open", Remind, change series, templates or plan details.
   - **Order of service:** new permission `serviceplan.edit_order` (add / change / reorder / remove items). Staff have it; so do leaders of a team with **Team leaders can edit the order of service** ticked (team Settings, staff only; `ministries.edits_plans`, `_setTeamEditsPlans`, audited `team.settings_changed`) — e.g. Worship adds the songs. `AppUser.ledPlanEditor`.
4. **Staff** — everything in Services without any Settings → Users ticks (staff block in the matrix: all Services rows ✅, plus `team.lead` and `assignment.respond`). Admin-only settings (users, roles, two-step, exports) stay admin.

- The Settings → Users **Services view / edit / manage** ticks still work as an extra for leader and volunteer accounts.
- `getCurrentUser()` loads the teams someone leads (`person.teamLeads` → `ledTeamIds`, `ledPlanEditor`); the dev stub does too.
- Migration `20270222000000_team_edits_plans` (additive). Tests: `permissions.test.ts` ("Services access levels"), `scheduling/__tests__/access-levels.integration.test.ts`.

## 96. Services access follows teams automatically, and can be set by hand

**Automatic (nothing to click):** access is worked out from the team lists every time someone opens a page — never copied or stored — so it can't get out of step:

- Added to a position on a team (roster) → **team member** access (their schedule, days off, open shifts).
- Added under a team's **Team leaders** → **team leader** access for that team (§ 95).
- Taken off the roster / team leaders → that access is gone on their next page load.
- Covered by `identity/__tests__/services-access.integration.test.ts` ("automatic access").

**By hand (admins):** Settings → Users & roles → **Services access** on any account (`/admin/users/[id]/services`):

- *What they can do now* — one plain sentence (pure `identity/services-access-rules.ts` `accessSummary`).
- *Access level* — `users.services_access` (`auto` default / `none` / `member` / `full`; migration `20270223000000_user_services_access`, additive):
  - **Automatic** — follows their teams (above).
  - **No Services access** — sees no schedules; can still ask to join a team (`serve.self`).
  - **Team member only** — own schedule, days off, open shifts; team-leader rights switched off even if listed as a leader (`ledTeamsOf` returns none, `myLedTeams` empty, `requireTeamAccess` refuses).
  - **All of Services** — the staff rules for every Services permission (a member account with this may open leader-app `/services`). Children's names still need `people.read_minors`.
  - Applied centrally in `can()` (`SERVICES_PERMISSIONS`; `full` → staff rules, `member` → member rules without leadership, `none` → only `serve.self`). Admins are never limited. Other areas (People, Calendar…) unchanged.
- *Team leader of* / *Serves on* — add or remove them as a team leader or on positions right there (reuses `_addTeamLeader` / `_removeTeamLeader` / `_addVolunteer` / `_removeVolunteer`).
- `_setServicesAccess` (`identity/services-access-actions.ts`) — perm `user.role_change` (admin only); audited `user.services_access_changed`. `appUserById` loads an account the way sign-in does (tests).

## 97. Registrations — "Set up" steps, drafts and Publish (leader app, Option A)

The pastor picked Option A of three looks. Leader app only; the members app is unchanged.

**List (`/registrations`):** one card per registration (matching the Option A mockup): its picture (wide tile; a coloured tile with the first word of the name until a picture is added), name, "date · price" (Free / $85 / $25 – $40 from the ticket types, else the one cost), a "12 of 40 signed up" bar (coral when full, "+N waiting"), and a status pill: **Draft** (sun), **Open** (teal), **Full** (coral), or the closed reason (grey). Drafts show **Setup N of 7** and open straight into Set up. Show → **Drafts** filter (managers).

**Drafts:** `registrations.published_at` (migration `20270224000000_registration_published_at`, additive; existing rows backfilled to `created_at`). Null = draft. Every new registration (New registration, an event's "Take sign-ups", Connections "Make a new registration") starts as a draft.
- `regInfo().draft`; `signupWindow` returns reason `draft` first ("Sign-ups haven't opened yet.") so nobody can sign up, guests included.
- Hidden from members, guests and the public: `getSignupPage` (non-leaders), `getGuestSignupPage`, `getEventSignups` (leader event page passes `includeDrafts`), `listRegistrations` for non-leaders, public event pages (`sharing/public.ts`).
- Leaders see a sun **Draft** banner with **Go to Publish** on every tab.

**Set up tab** (`/registrations/[id]/configuration`, first tab for `registration.manage`): seven steps on the left (swipe row on a phone), each with a tick and a one-line summary (pure `setup-rules.ts`: `setupSteps`, `stepForPath`, `STEP_PAGES`, `price`; data from `setup-queries.ts` `getSetupOverview`, cached per request). A members-app phone preview sits under the steps (iPad and up) with **Open the real page**. Each step has "Step N of 7", small pills for its pages, and **Next: …** at the bottom.
1. **Basics** — name, description, location (`AboutForm parts=["basics"]`).
2. **Date & calendar** — connect an event, make one, or stay off the calendar with its own dates; check-in / service plan connections (`RegistrationConnections back=…`).
3. **Tickets & prices** — Spots & dates, Ticket types, Add-ons, Discounts, Scholarships, Rooms & groups.
4. **Questions** — About each person, Once per sign-up.
5. **Forms & waivers.**
6. **Messages** — Confirmation, Reminders, Automations (moved under Set up; the old Automations tab redirects).
7. **Publish** — what's not finished yet (you can still publish), coral **Publish to the members app**; once live: Close / Reopen sign-ups and **Back to a draft** (only while nobody has signed up); Who can see it (show in app, guests, featured); Delete at the bottom.

`_publishRegistration` (`registration.manage`): sets/clears `published_at`; unpublishing with people signed up → Conflict ("Close sign-ups instead"); audited `registration.published` / `registration.unpublished`. `_updateRegistrationAbout` takes `parts` so each step saves only its own fields. No new permissions.

**Pictures:** every registration can have its own picture (`registrations.image_key`, migration `20270225000000_registration_image_key`, additive; object key only). Set in Set up → Basics (`image-actions.ts` `_setRegistrationImage` / `_removeRegistrationImage`, `registration.manage`, JPEG ≤ 1.5 MB checked on the server, audited `registration.image_changed` / `registration.image_removed`; `RegistrationImagePicker`). `regInfo` uses its own picture first, then the connected event's — so it shows on the leader list, the preview, members' sign-up pages and guest pages.

Tests: `setup-rules.test.ts`, `rules.test.ts` (draft window), `registrations.integration.test.ts` ("drafts and publishing", "its own picture").

## 98. Leader calendar — planner layout with a side panel (Option A)

Pastor picked Option A from three looks. Every feature stays; only the layout changes. Leader app only.

- **Toolbar (one row):** Today · ‹ · › · **Month ▾ Year ▾** · Month/Week/Day/List · coral **+ Create**. The month and year are drop-downs (`components/month-year-jump.tsx`): picking one jumps straight there. Week/Day views keep the same day of the month (clamped, e.g. Jan 31 → Feb 28) and show the week or day under the title. The year list runs from 2 years back to 5 years ahead.
- **Side panel** (`components/side-panel.tsx`), on the left on wide screens and folded into a "Calendars & tools" button on phones and small iPads:
  - a mini month with dots on busy days;
  - **Calendars** tick boxes. Several can be ticked: `?cal=id1,id2`, where none means all and "Show all" clears it. This replaces the single-pick chips;
  - **Needs you:** Approvals (count, shown when there's something waiting) and Facility requests (shown to `facility.review`);
  - **Tools:** Rooms & equipment, Share the calendar, Manage calendars (`calendar.manage`).
- **Month:** a clean card (no sand, no Sunday shading or teal Sunday circle), with today in coral. Tapping a day picks it (`?date=`); its events list underneath (`components/day-panel.tsx`) with time, place, calendar, sign-ups and pending, plus Day view and **Add on this day**. Long events are thin bars. Phones show coloured dots instead of cut-off names.
- Week/Day (drag to move, now line) and List keep working, now on the same clean card.
- Pure helpers in `nav.ts` (`calendarHref`, `viewHref`, `jumpHref`, `parseCalParam`, `toggleCal`, `yearOptions`, `sameDayIn`) with tests in `__tests__/nav.test.ts`. No schema change, no new permissions.

## 99. Members Sermons page — series library (Option B)

The pastor picked Option B from three layouts. Members app only; the route stays `/my/media`, but the page is now called **Sermons** (title, nav, back links).

- **Order of the page:**
  1. Live banner: "Live Sundays · 10 AM" (`LIVE_TIME`), "Next: Sun, Dec 20" or "Today", and **Watch live**.
  2. **Latest:** the newest message (never a livestream replay), with its picture and a **Play** button. The video loads only on its own page, so there's no black player box on the list.
  3. **Series:** covers for each series, newest first. The newest series is shown big, with a "Current series" pill if it ran in the last 28 days. Other series and "Single messages" follow.
  4. **Full services:** the livestream replays ("Heart City Live | 10AM").
  5. **Older messages:** a link to YouTube.
- **Series page** `/my/media/series/[slug]`: the cover, "N messages · Nov 8 – Dec 6", and the parts in order (Part 1 first, "New here? Start with the first one."). The `messages` slug shows single messages and `services` shows full services.
- **Message page:** links to its series with "Part N · Series", has "More in <series>" with the current one marked Playing, plus Share / Open in YouTube.
- **Titles are tidied** by `displayTitle`: "The Table | pt 5" → "The Table, pt 5"; "Culture setters pt 10 | Excellence" → "Culture Setters, pt 10: Excellence".
- **Dates:** when a message is posted twice, the newest copy is kept but dated by the **first** upload, which is closest to the Sunday it was preached (`dedupeByTitle`).
- **Other pages:** members Home "Latest message" and the Invite page use the same "latest" (no replays) and the tidy title. The podcast "coming soon" card is gone.
- **Code:** pure `src/modules/media/library.ts` (`buildLibrary`, `displayTitle`, `partNumber`, `isFullService`, `findCollection`, `collectionOf`, `nextSunday`, `spanText`) and `components/library-ui.tsx`. Tests are in `__tests__/library.test.ts` and run against the real feed fixture.
- **Limit:** YouTube's free feed lists only the newest 15 videos. Older series parts show only while they're in that feed, so the "Older messages" link covers the rest. Showing every part of older series would need a YouTube API key (later, if wanted). No schema change and no new permissions.

## 100. Polish round — both apps (quick fixes)

From a page-by-page review on phone and iPad.

**Leader app**
- **Home "Needs you today"** (`src/components/shell/needs-you.tsx`): one tile per list with something waiting — new prayer requests (`prayer.read`), form responses, events to approve (`event.approve`), building requests (`facility.review`), follow-up tasks (coral when overdue). Only tiles with a count show; otherwise "You're all caught up." Replaces the tall one-number cards (Prayer requests, Form responses, Waiting for approval, My tasks).
- **My schedule** shows only when you're scheduled; **My profile** card removed (it's in the account menu).
- **Sundays with no plan:** Plans forecast warns "N Sundays have no plan yet" for the next 10 Sundays (pure `unplannedSundays` / `shortYmd` in `dashboard/dates.ts`, `listUnplannedSundays` in `dashboard/queries.ts`), linking to `/services/new`.
- **Tap targets:** remaining small links grown to 44 px (Services overview links → `pillLink`, matrix "Open the plan", attendance Select/Clear all, groups table names, prayer inbox names/emails, header logo, Home registration rows).
- **Matrix pop-ups** in the last two columns open toward the left (`alignEnd`) and never exceed the screen width.

**Members app**
- **My profile:** bigger Add photo, contact rows, "My family" card (who's in it, or a nudge to add them), "Where I belong" (groups + serve teams; `listMyTeams` in `congregation/queries.ts`, own record only), Settings (Notifications, password, leader app, Sign out).
- **Your week:** titles and notes wrap to two lines instead of cutting off.
- **Featured cards without a picture** get a colored panel the same shape as a picture with the date large, so a row lines up.
- **Faster Home:** the latest message (YouTube feed + thumbnail check) and the prayer group stream in with `<Suspense>`, so the Sunday card and your week show first.

No new tables or permissions.

## 101. Sunday run sheet

`/services/run` (`?plan=` for another service): one iPad screen for whoever runs the service. Opens on today's / the next plan (still "today's" for 3 hours after it starts) and refreshes every 30 seconds (`src/components/auto-refresh.tsx`).

- Teal header: plan, date, "in 2 hr 5 min" (`untilText`), **Now** and **Up next** items.
- **Order of service** with each item's start time; the item on now is teal, finished ones fade (`currentItemIndex`, headers never "on").
- Tiles: team accepted (n/total), open spots (→ plan Team tab), kids checked in (+ pre-checked not at the desk), headcount so far by group; kids per room.
- **Team** grouped by team, people who said no first, then waiting, then accepted (`groupByTeam`); a call button beside anyone not accepted.
- Children on a team show as "Youth volunteer" with no phone unless the viewer has `people.read_minors`.
- Code: `service-planning/run-sheet.ts` (`getRunSheet`), pure `run-rules.ts`. Perm `serviceplan.assign` (existing). Buttons: plan page header and the Services overview card.

## 102. Monday staff email

Every Monday morning (the existing daily cron, 8:17 AM Central) every admin and staff account gets one plain email: new people in the last 7 days (adults named, up to 10; children only counted), this week's services (people scheduled, waiting, said no), Sundays in the next 4 weeks with no plan, sign-ups in the last 7 days by registration, and what's waiting (prayer requests — count only, never the words — form responses, events to approve, building requests, overdue follow-up tasks), with a link to the leader app.

- `src/modules/staff-digest/` — pure `rules.ts` (`digestWeek`, `digestEmail`), `send.ts` (`collectDigest`, `runStaffDigest`).
- New table `staff_digests` (one row per week, unique `week_key`; claimed before sending so it can't go twice). RLS on.
- Off until `RESEND_API_KEY` is set. No new permissions.

## 103. All sermons (optional YouTube key)

The free YouTube feed only gives the newest 15 videos. With `YOUTUBE_API_KEY` set in Vercel, `getSermons()` lists every upload instead (the channel's uploads playlist through the YouTube Data API, up to 500 videos, cached 30 minutes; pure `uploadsPlaylistId` + `parsePlaylistPage` in `media/youtube.ts`, skipping private/deleted videos). With no key, or if YouTube refuses, it falls back to the feed. The key stays on the server.

**Getting the key (free):** Google Cloud console → new project "Heart City app" → APIs & Services → Library → *YouTube Data API v3* → Enable → Credentials → Create credentials → API key → Edit key → API restrictions: *YouTube Data API v3* only → Save. Paste it into Vercel as `YOUTUBE_API_KEY` (Production) and redeploy.

## 104. First-time welcome (members app)

Linked members see a "Welcome to the Heart City app!" card at the top of Home until they finish or tap **Not now** (`users.welcomed_at`). **Get started** opens `/my/welcome`, three steps with ticks for what's already on file (pure `congregation/welcome-rules.ts`):

1. **You** — the own-profile form (phone, birthday, address…), Save and continue / Skip.
2. **Family** — who's in the household, Add a child (grown-ups only, comes back here), Open my family.
3. **Alerts** — turn on app alerts on this phone (when VAPID keys are set).

**Finish** / **Not now** → `finishWelcomeFormAction` → `_finishWelcome` (`congregation/welcome.ts`; sets your own `welcomed_at` once). New perm `account.welcome` (every role). People without a church record never see it.

## 105. Claude connector (leader app)

Admins and staff can add the leader app to Claude (Claude app or claude.ai → Settings → Connectors → **Add custom connector**) and ask for jobs in plain words. Claude acts **as that person**, with their own permissions, minus a blocked list. The members app is not connected.

**How it works**
- Remote MCP server at `POST /api/mcp` (`@modelcontextprotocol/sdk`, stateless, JSON responses). This is a deliberate new kind of route handler: it is not CRUD for the app's own pages, but every tool calls the same `_verbNoun` functions and permission checks as the screens do.
- Sign-in is the **Supabase Auth OAuth 2.1 server**. Claude finds it through `/.well-known/oauth-protected-resource`. The person signs in to the leader app as usual and sees our consent page `/oauth/consent` ("Let Claude use the leader app?", with Allow / Don't allow). Only accounts with `assistant.connect` (admin + staff) can Allow. Each answer is audited as `assistant.connected` / `assistant.declined`. When two-step is turned on, the consent page needs it like every other leader page.
- Each call checks the bearer token with Supabase (`/auth/v1/user`), loads the `users` row and marks it `via: "assistant"`. `can()` then refuses everything in `ASSISTANT_BLOCKED`: children (18 and under), medical/allergies, imports, exports, merges, deletes of people, chat oversight, check-in station, approval/publish settings, home settings, roles, invites, the audit log, password and two-step.
- Every tool call is audited as `assistant.tool_used` (tool name + ok). Limit: 60 calls a minute per person.

**Tools (28):** who_am_i; find_people, get_person (adults only; household children counted, never named), get_person_notes, add_person_note; list_calendars_and_rooms, list_events, get_event, check_rooms, create_event, update_event, cancel_event (room clashes are refused unless the person agrees and Claude sends `book_anyway`); list_services, get_service, remind_unaccepted, schedule_volunteer (adults only); list_registrations; list_prayer_requests; list_saved_lists, preview_email, send_email; list_my_tasks, list_workflows, add_to_workflow, complete_task; list_groups, add_group_type, add_group (`assistant/groups.ts`; needs `group.manage`; a type or group whose name already exists is reused, never doubled; every detail is checked before anything is saved; members are added in the app).

**Email is always two steps.** `preview_email` saves a draft (`assistant_email_drafts`: who, list, subject, body, recipient count) and returns the exact text and how many people it will reach. `send_email` sends only that draft: it must be yours, unsent and under 1 hour old, and is claimed once so it can never go twice. Sending uses the normal list email (`_sendListEmail`: 3 an hour, children never emailed, opt-outs respected) and needs `RESEND_API_KEY`.

**Code:** `src/modules/assistant/` (`auth.ts`, `consent.ts`, `consent-actions.ts`, `tools.ts`, `server.ts`, `queries.ts`, `email-drafts.ts`, pure `format.ts`); `src/app/api/mcp/route.ts`; `src/app/.well-known/oauth-protected-resource/`; `src/app/oauth/consent/`; setup page `/claude` (account menu → **Connect Claude**, and Admin). New perm `assistant.connect` (admin + staff). New table `assistant_email_drafts` (RLS on, no `person_id`).

**One-time setup (admin, about 2 minutes):** Supabase dashboard → your project → **Authentication → OAuth Server** → turn on **Enable the OAuth server** → **Authorization path** `/oauth/consent` (site URL = the leader app's address) → turn on **Allow dynamic client registration** → Save. The `/claude` page shows ✅ once it's on.

**Each person:** Claude → Settings → Connectors → Add custom connector → name "Heart City", URL `https://<leader app address>/api/mcp` → Add → Connect → sign in → **Allow**. In a chat, turn on Heart City from the tools menu.

## 106. Home picture: choose what shows

The Sunday card is a different shape on a phone (about square) and on an iPad / computer (about 3:1), so it always crops the picture. Before this, the photo was also cut to 16:9 around its middle when uploaded, which could cut off a head.

- The Home photo upload now keeps the **whole picture** (`WideImagePicker keepWhole`: shrunk to 2,000 px on its longest side, JPEG ≤ 1.5 MB, still redrawn on the device so hidden data like GPS is stripped).
- `home_hero.focus_x` / `focus_y` (0–100, default 50 / 50): the spot that stays in view. The card uses it as `object-position` for the photo and the video.
- Settings → Home picture → **Choose what shows**: tap or drag on the whole picture (arrow keys work too), with Phone and iPad/computer previews, then Save. "Back to the middle" resets. A new photo starts centred.
- `_setHomeFocus` (`home.manage`, admin only), audited as `home.hero_changed` ("focus moved"). No new permissions.

## 107. Serve teams: hide from the members app

Some teams (Preaching, Hosts) shouldn't be offered to the congregation at all.

- `ministries.show_in_app` (default on). Team Settings → **Show this team in the members app**. Off: the team isn't listed in Serving → Join a team, and asks are refused (`_requestToServe` needs `showInApp` and `acceptsRequests`). People already on the team still see it in their own schedule and My team. The migration turns it off for teams that had "Let people ask to join" off, since those were hidden before.
- **Let people ask to join** is now separate: off (with the team shown) lists the team with "Talk to a leader to join" instead of a button.
- Join a team cards: Ask to join is one tap only when nothing needs typing. When an account has no church record and no name yet, the name boxes fold behind the button like on every other card (before, one-position teams showed the boxes open).
- No new permissions; `team.manage` / team leaders save it with the other team settings (audited `team.settings_changed`).

## 108. Private / Link only / Public everywhere

One control (`src/components/visibility-choice.tsx`: `VisibilityChoice`, `VisibilityPill`, `PreviewBanner`) for everything members can see:

- **Private** — leaders only. Works as a draft: leaders can open it in the members app (with a sun-colored banner) and test it.
- **Link only** — not listed anywhere; anyone with the link can open it (and sign up, where that applies).
- **Public** — listed in the members app (events also on the website and calendar feeds).

Where it applies:

- **Events** — new `events.visibility` (enum `Visibility`; `hide_from_public` kept in step as `visibility <> 'public'`). The migration made events Private where they were hidden, or their calendar wasn't public. New events follow the calendar: public calendar → Public, otherwise Private, until someone picks. Making an event Public on a calendar that isn't public needs `calendar.publish` (admin + staff) unless it was already Public; Link only is open to anyone who can edit events. `publicEventWhere({ byLink })`: lists and feeds show Public only; `getPublicEvent` (event pages, guest sign-ups) also opens Link only; `getEventPreview` lets people with `calendar.view` open a Private event at `/my/events/<id>`. Service plans' events follow the Services calendar. Calendars page: Make public / Make private sets what new events start as; the box beside it also changes the calendar's upcoming events (Private → Public, or Public → Private; Link only left alone; audited with the count).
- **Registrations** — no new columns: Private = draft (`published_at` null), Link only = published + `show_in_app` off, Public = published + listed (`regVisibility` in `info.ts`). Set up → Publish has the three choices (`_setRegistrationVisibility`, `registration.manage`, audited `registration.visibility_changed`). Leaders with `registration.view` can sign up while it's Private to test; back to Private only while nobody has signed up (remove test sign-ups on the roster first). Members' lists now leave out Link only registrations on calendar events too.
- **Forms** — Private (closed, `is_open` off) / Link only (open). Forms aren't listed in the members app, so there's no Public. Staff with `forms.manage` can open a Private form's link and send a test.
- **Groups** — already had public / link / private (§ 38); the group form uses the same control.
- **Serve teams** — Private / Public only (§ 107's `show_in_app`), same control.

No new permissions.

## 109. No Giving tile in the leader app

Giving stays in Planning Center, so the leader app's Browse page no longer shows a "Giving — coming soon" tile. The members app keeps its Give now button (§ 82), which opens Planning Center Giving.

## 110. News & pages (no Publishing) + page views

Planning Center's Publishing section isn't needed: sermons come from YouTube (§ 34/§ 99) and the look of the app changes through code. The "Publishing — coming soon" tile is gone; in its place:

**News & pages** — announcements and simple pages staff write themselves, so weekly content doesn't need a developer.

- Table `church_pages` (title, web address `slug`, short line, plain-text words, picture `image_key`, optional button, `visibility` Private / Link only / Public (§ 108), `on_home` + optional first/last day, order, soft delete). `src/modules/pages/` (pure `rules.ts`: `slugify`, `freeSlug`, `parseBody` — blank line = paragraph, http(s) addresses become links, no HTML; `isSafeLink` for buttons).
- Leader app `/announcements` (top-bar section **News**, Browse tile **News & pages**): card list with Private/Link/Public + "On Home" + 30-day views, `/announcements/new`, `/announcements/[id]` (editor, picture via `WideImagePicker`, Open in the members app, Link to share, Delete). New pages start Private.
- Members app: **News** on Home (Public + Home ticked + inside its dates, up to 6), `/my/news` (all Public), `/my/news/<slug>`, menu link. Website `/news/<slug>` (no sign-in; Link only pages aren't indexed). Signed-out `/my/news/<slug>` goes to `/news/<slug>`. Staff see Private pages with the preview banner.
- Perm `pages.manage` (admin + staff). Audited `page.created/updated/deleted/image_changed`. Deleting renames the address so it can be reused.

**Page views** — how often members app pages are opened, like Planning Center's analytics but simpler.

- Tables `page_view_days` (day + page key → count) and `app_visit_days` (day + account, only to count unique people — never listed). No record of who looked at what.
- `ViewBeacon` in the `/my` and website layouts calls `recordViewAction(path)` on every page change; `page-views/keys.ts` maps a path to a key (home, events, event:<id>, groups, group:<id>, signup:<id>, sermon, news, page:<id>, …). Unknown paths aren't counted; events, groups and sign-ups must exist; pages are counted by id.
- Report at `/announcements/views` (tab **Page views**): last 7 / 30 / 90 days, total with change from the period before, people who opened the app, daily bars, by part of the app, most opened (events, groups, sign-ups, pages). Perm `views.read` (admin + staff).

## 111. Invite links + QR codes everywhere

Everything people can be invited to has the same **Invite** card: a branded QR code, a short link with Copy, **Share** (the phone's share sheet — Messages, AirDrop, Facebook…; shown where the browser offers it), **Download poster** (letter size: HC mark, kicker, title, date line, code, short link) and **QR code only** (for slides). Leaders also see how many times the link was opened.

- **Short links:** table `invite_links` (code, kind, target id, opens; one per thing). `my.…/i/<code>` → `src/app/(public)/i/[code]` looks it up, counts the visit and redirects. Codes are 6 letters with no 0/o/1/l/i. The address is worked out on each visit (News pages by their current web address), so a renamed title or address keeps old posters working. Leader-app addresses point at the members app (`membersOrigin`).
- **Where links open** (`invitePath`): events → `/my/events/<id>`, sign-ups → `/my/signups/<id>`, groups → `/my/groups/<id>`, serve teams → `/my/serving/join?team=<id>` (that team first, opened, highlighted; sign-in needed), forms → `/forms/<id>`, News → `/my/news/<slug>`, Sundays → `/sunday/<planId>`. Signed-out visitors are sent to the guest page by the proxy (`guestPathFor` now also maps `/my/events/<id>` → `/events/<id>`).
- **Private things are never shared:** the card shows why instead (Private event / draft or archived registration / Private group / hidden, archived or no-requests team / Private form / Private News page).
- **Join us Sunday:** public `/sunday` (next service) and `/sunday/<planId>` (falls forward to the next one once it's passed): date, time, series art/title, topic, Plan your visit (`PLAN_VISIT_URL`), directions, kids note, Watch live. Only date/time/series/topic come from the plan (`src/modules/invites/sunday.ts`) — never the order or team.
- **Leader app:** Invite tab on groups (was "QR code"), registrations, service plans (`?tab=invite`) and serve teams (`?tab=invite`); Invite section on the event's "Invite & share" page, forms and News pages.
- **Members app:** "Invite a friend" sheet (`InviteButton`) on events, sign-ups, groups (anyone who can see a non-Private group), News pages ("Share") and the Home Sunday card ("Invite"); group leaders' Invite page at `/my/groups/<id>/qr`.
- Code: `src/modules/invites/` (`rules.ts` pure; `links.ts` `getInvite` / `memberInvite` / `openInvite` / `qrGrid`; `components/invite-card.tsx`, `invite-section.tsx`, `invite-button.tsx`, `sunday-page.tsx`). Replaces `groups/qr.ts` and `group-qr.tsx`. Page views count `/sunday` as "Join us Sunday". No new permissions: the card is only shown to people who can already see the thing, and the link only opens pages that do their own checks.

## 112. Group event connections + sharing

A single group event (e.g. a Contend Men's breakfast) can do everything a church event can. Its leader-app page (`/groups/<id>/events/<eventId>`) now has **Connections** and **Invite** sections.

- **Church calendar** (optional): "Put on calendar" (pick a calendar) makes a one-time calendar event with the same name, description, place, date and time; it follows that calendar's Private / Public setting and approval. `group_events.calendar_event_id`. Kept in step both ways (`src/modules/groups/event-links.ts`): editing the group event updates the calendar event (a clash with rooms booked on it stops the save; a calendar that needs approval goes back to pending for non-approvers), and editing or dragging the calendar event updates the group event (`carryFromCalendar` in `_updateEvent` / `_moveEvent`). Deleting the calendar event, or turning it into a repeating one, just unlinks the group event. "Take off the calendar" deletes the calendar event; deleting the group event takes it off the calendar too. Perms: `group.lead` + `event.create` (put on) / `event.delete` (take off).
- **Registration:** "Make a registration" creates a draft registration (`registrations.group_event_id`) with the group event's details copied in and kept in step, also tied to the calendar event when there is one (now or later); or connect one you already made. Members see a **Register** card on the group event. Deleting the group event leaves the registration on its own. Perm `registration.manage` + can see the group.
- **Check-in:** "Make a check-in" (`checkin_events.group_event_id`): on the calendar it follows the calendar event; otherwise it gets one date (a stored session at the event's time) that moves when the group event moves, and switches to the calendar event when it's put on the calendar. Pre-check by parents only works once it's on the calendar. Perm `attendance.manage` + can see the group.
- The calendar event's, registration's and check-in's own Connections show a **Group event** card.
- **Sharing follows the group** (`isShareableGroup`): Public and Link only groups' events get an Invite card (short link kind `groupevent` → `/my/group-events/<id>` → the group event page). People outside the group can open it and RSVP for themselves or their family (they show as "(invited)" under Who's coming; children follow the usual roster rules). Signed out, the proxy sends them to `/group-events/<id>`: picture, name, when, how many are coming, then Log in or Continue as guest (Visitor record, adults only, spam limits — `_guestRsvpGroupEvent`). The place is never on the public page (it may be a home); a guest sees it after answering yes or maybe. Private groups show why there's no link. Members get an "Invite a friend" button on shareable group events.
- Code: `event-links.ts` (sync), `event-connect-actions.ts`, `event-connect-queries.ts`, `components/event-connections.tsx`, `components/guest-rsvp-form.tsx`. Migration `20270309000000_group_event_connections`. No new permissions.

## 113. Connections like Planning Center + connect once + drag the order

- **Connections look:** every Connections screen (calendar event, registration, check-in) is one grid of cards — Calendar · Registrations · Services · Check-ins · Groups. A card shows what's connected (tap to open; the icon turns solid teal) or one **Connect …** button that opens the ways to connect (make a new one, or use one already made). Registration Set up → Date & calendar uses the same grid. `ConnectMenu` in `connections/components/parts.tsx`.
- **Connect once:** a registration that's connected (to a calendar event, a service plan or a group event) is never listed as a choice anywhere else, and `_connectEventRegistration` / `_connectRegistrationToGroupEvent` refuse one that's already connected elsewhere ("Disconnect it there first") instead of quietly moving it. Pickers show the name plus its date (or the day it was made). Disconnecting frees it again.
- **Registrations → Services:** a registration's Services card makes a service plan (`_makePlanForRegistration`: on the registration's own date, which also puts it on the calendar, check-ins off by default; or on its calendar event's date) or connects an upcoming plan that has no registration (`plansWithoutRegistration`). Then serve teams are scheduled from the plan as usual. Perms `registration.manage` + `serviceplan.create`.
- **Groups card on a registration:** staff who look after groups (`group.edit`) can connect a registration to an upcoming group event that has none.
- **Members Home Featured:** a featured event with no picture of its own shows its registration's picture (`sharing/public.ts`, `pickFeatured`).
- **Drag the order of service:** each plan item has a grip on the left — press and drag (finger or mouse) to any spot; the up/down arrows stay. `_movePlanItem` (perm `serviceplan.edit_order`, plan row-locked, renumbers 1..n, audited `serviceplan.item_reordered`), pure `moveInOrder` in `plan-rules.ts`, `items/components/sortable-order.tsx`. No new permissions.

## 114. Registrations: approval, QR tickets, age limits, more question types, More options

Card payments online were offered and **turned down** (payments stay recorded by hand, § 57).

- **Set up is six steps** (Basics · Date & calendar · Tickets & prices · Questions · Messages · Publish) plus a dashed **More options** link under them (`/configuration/more`: tiles with what's on). Add-ons, discounts, payments & scholarships, rooms & groups, forms & waivers, automations and leader approval live there; none is needed to publish. Forms moved out of the numbered steps. `setup-rules.ts` `moreStep` / `moreBits`.
- **More question types:** short answer, long answer, pick one, pick several (checkboxes), yes / no, number, date, phone, email, mailing address. Checked server-side (`answerProblem` in `rules.ts`); several picks are stored one per line; answers read back in plain words everywhere (`answerText`: roster, registration page, CSV).
- **Age / grade limits per ticket type:** youngest / oldest age (on the event's first day) and lowest / highest grade (Texas cut-off from the birthday, K = 0; same rule as kids check-in). Members and guests can't pick a type they're outside of (no birthday on file → only types without limits); leaders adding people can. Shown on the ticket ("Ages 12–18", "6th grade – 12th grade"). `registration_selection_types.min_age/max_age/min_grade/max_grade`; pure `options-rules.ts` (`limitProblem`, `parseLimit`).
- **Leader approval** (More options → Leader approval, `registration.manage`): sign-ups are placed as usual (spots held) but marked `registration_submissions.awaiting_approval_since`; they get "Registration received" instead of the confirmation, no confirm tag, and can't be checked in. The Registrations tab shows **Waiting for your OK** with Approve / Decline (`registration.edit`, audited). Approve → confirmation email + ticket + tag (`approved_at`, `approved_by_user_id`). Decline (optional note) → everyone on it cancelled, the waitlist moves up, a kind email (`declined_at`). Leaders adding people skip approval; people moved up from the waitlist while still waiting get no tag or email until approved.
- **QR tickets:** each registration (#1042) gets an 8-character code (`registration_submissions.ticket_code`, no 0/O/1/I/L; older ones get one when the family's page opens). Members see **Your ticket** (QR + code) on the event page once confirmed; the code is in the email and on the done screen. The QR opens `/t/<code>`: leaders with `registration.edit` get the people on it with **Check in** / **Check in all** (`_checkInTicket`, audited); the family sees their ticket; anyone else "not found". The Check-in tab has **Scan or type a ticket** (iPad camera app → link, or type the code). Children's names are hidden there without `people.read_minors`, as on the roster.
- Code: `options-rules.ts`, `tickets.ts`, `ticket-actions.ts`, `approval-queries.ts`, `components/{ticket-card,approval-queue,approval-setting}.tsx`, approval actions in `actions.ts`. Migration `20270316000000_registration_extras` (additive; new `QuestionKind` values). No new permissions.

## 115. Send a message (News tab) + group chat extras

Ideas taken from looking at how other church apps communicate (pastor picked these two, Dec 20, 2026). No SMS, no topics/subscriptions, no inbox.

**Send a message** — leader app, News → **Messages** tab (`/announcements/messages`, perm **`messages.send`**: admin + staff).
- Write a **title** (≤ 80) and **message** (≤ 1,000); optionally attach a **News page, event, sign-up or sermon** (shows as a button that opens it in the members app).
- **Who:** everyone · a saved list · a group · a serve team (roster + team leaders) · the people signed up for a registration (not cancelled). Children (18 and under) never get one; for a group, team or registration a child's household grown-ups get it instead. The composer shows how many people it reaches (with the app / by email / children left out) before you send, plus a phone preview.
- **How:** app notification and/or email. Email skips people who turned church emails off, sends one per address, has the "stop these emails" link, max 2,000 addresses. Email needs `RESEND_API_KEY`; app notifications need the VAPID keys (§ 43). Everyone it went to also sees it under **Notifications → From the church** in the members app, and the bell counts unopened ones.
- **When:** now, or scheduled (church time, up to 60 days ahead; cancel any time before). Vercel Hobby runs crons once a day, so scheduled messages go out the next time anyone opens either app after that time (layouts call `kickDueMessages`, at most once a minute per server, then send after the page) and at the latest at the morning cron. Vercel Pro would make it exact.
- The **people are worked out when it's written** (saved with the message), so the count you see is the count it goes to.
- **Results:** each message page shows people, how many got an app notification, how many got an email, and **% opened** (tapped the notification, opened it in the app, or tapped the email link `/m/<id>`). Counts only — never who.
- Limits + audit: 3 sends an hour per person (scheduled ones don't count); audited `message.sent` / `message.scheduled` / `message.canceled`.
- Code: `src/modules/messages/` (`rules.ts` pure, `audience.ts`, `core.ts`, `deliver.ts` incl. `runDueMessages` in the daily cron, `queries.ts`, `components/composer.tsx`); pages `/announcements/messages` (+ `/new`, `/[id]`), `/my/messages/[id]`, `/m/[rid]` (public: marks opened → sign in). Tables `church_messages`, `church_message_recipients` (in `merge.ts`).

**Group chat extras** (both apps; who can do what follows the § 42 chat rules — youth groups are leaders-only posting, parents read along, staff oversight is logged, no private messages):
- **Reactions** 👍 ❤️ 🙏 🎉 — tap to add or take back. People who can post, plus the students in a youth group (they react and vote, still can't post). Parents reading along and staff reading for oversight don't.
- **Quick polls** — "Poll" under the message box: a question and 2–6 answers, optionally "pick more than one". Same people vote (change your vote any time); results bars show once you've voted. The asker, a group leader or staff can close it.
- **Photos** — "Photo" under the message box (when storage is set up): the phone shrinks it to a JPEG ≤ 1600 px, uploads it straight to storage with a signed link, and the server checks it (this group's key, JPEG, ≤ 5 MB, not used before) before posting. Posting rules unchanged (youth groups: leaders). Removing the message hides the photo.
- **Prayer tab** — each group (not the church-wide prayer group) has **Prayer** (leader app tab `/groups/<id>/prayer`; members app card → `/my/groups/<id>/prayer`): share a request (people who can post), **I prayed** (people who can react), mark **answered** with a short note or remove (the person who shared it, a leader or staff). Notifications say who shared one, never what it says. Private requests still go to the pastors via Ask for prayer.
- Code: `chat-rules.ts` (`react`, `cleanPollOptions`, `pollResults`, `reactionSummary`, photo keys, `canChangePrayer`), `chat-extras-actions.ts`, `chat-queries.ts` (`getGroupPrayer`), `components/{chat-view,chat-client,group-prayer-view,prayer-share-form}.tsx`, `notifyGroupPrayer`. Tables `group_message_reactions`, `group_polls`, `group_poll_options`, `group_poll_votes`, `group_prayer_requests`, `group_prayer_marks`; `group_messages.image_key`. Migration `20270320000000_chat_extras_church_messages` (additive, RLS on).

## 116. Sermons page (Option A) + Sermons in the leader app

Researched other church apps (Subsplash's Media tab rows, Life.Church, Elevation reviews: people get lost finding the next part of a series). Pastor picked **Option A** exactly (Dec 20, 2026). Weekly Watch → Read → Discuss → Pray steps are for later. No livestream, no Shorts, no "new message" alert, speakers are a detail (not a row).

**Where sermons come from.** `sermons` table, filled by `syncSermons` (`src/modules/media/sync.ts`) from the channel (YouTube Data API when `YOUTUBE_API_KEY` is set, else the free feed of the newest 15), read fresh (no cache). It runs at the morning cron and whenever someone opens Sermons, members Home or the leader Sermons page — at most every 10 minutes (`claimSync` row lock in `media_settings`), after the page is sent (`after()`); the very first visit with no sermons waits for it. So a video shows within about 10 minutes of being **published** on YouTube, whatever day that is.
- **Kept out automatically:** livestream replays ("Heart City Live | 10AM", "… livestream", "Live service | …") and Shorts (feed `/shorts/` link or `#shorts`) — saved as `kind` livestream / short, never shown. A **second upload of the same message** (same title within 14 days) → the newer copy is shown, dated by the first, and keeps any leader edits; the older one becomes `duplicate`. Pure rules: `sermon-rules.ts` (`classifyVideo`, `isSameMessage`).
- **Series:** from the title ("The Table | pt 5" → The Table, part 5). Matched by name to the Services **series library** (§ 62) — or added to it — so series art set there is used everywhere. A title with no series takes the series planned for the Sunday before it, if any. YouTube title fixes update the copy unless a leader already set the series.

**Members app — Sermons (`/my/media`):** search button; the newest message big at the top ("New this week" for 7 days, series · part, speaker, Watch / Keep watching); **Continue watching** (your own progress, side-scrolling); **Series** (art or the part 1 picture, count and dates; See all → `/my/media/series`); **Topics** chips (only once topics are added); **Recently added**; a link to older messages on YouTube. Only the **newest few series** show (leader setting, default 4, or every series) plus single messages from the same stretch; older links still open.
- **Message page** `/my/media/<youtube id>`: plays in the app (YouTube player, privacy-enhanced) and **saves your place** every 15 s, on pause, when you leave and at the end (`sermon_progress`, perm **`media.watch`**: every signed-in account, own progress only); reopening starts a few seconds back. Shows series · part (link), date, **who preached**, **Bible passage**, topics, description, share / open in YouTube, **Up next** (next part) and the whole series in order (or other single messages). Old links to a second upload open the kept copy.
- **Series page** `/my/media/series/<id>`: art, parts in order with ticks for watched, "Start at the beginning" / "Continue with part N". Old name-based links redirect. **Topic** `/my/media/topics/<topic>`, **Search** `/my/media/search?q=` (title, series, speaker, passage, topics).
- Home "Latest message", the Invite page and message attachments (§ 115) now read the same table.

**Leader app — Services → Sermons (`/services/sermons`, perm `serviceplan.update`, same people as the series library):** every upload with its status (In the app · Older, not shown · Hidden by you · Livestream / Short / Second upload, not shown), tabs In the app / Not shown / Everything, **Check YouTube now**, last checked time, and **Show in the app: the last N series / every series**. Tap one (`/services/sermons/<id>`) to change the title, series (or New series…), part, who preached (suggests ones used before), Bible passage, topics (comma separated, ≤ 8) and **Show in the app** (ticking it on a livestream / Short / second upload makes it a message). Series art stays in Services → Series. Buttons from Services home and the Series page.

Code: `src/modules/media/` (`sync.ts`, `sermon-rules.ts` pure, `queries.ts`, `actions.ts`, `schema.ts`, `components/{sermon-ui,progress-player,series-picker}.tsx`); the old feed-only `library-ui` / `video-player` are gone. Tables `sermons`, `sermon_progress`, `media_settings` (migration `20270401000000_sermons`, additive, RLS on). New perm `media.watch` (all roles). No person-linked tables.

## 117. Side menu + Home launchpad (leader app)

Replaces the row of section buttons across the top (§ 77) and the floating Home · Tasks · Notifications · Search bar.

- **iPad and computer (`md`+):** a side menu (`src/components/shell/side-nav.tsx`) with Home and every section the person may open (`leaderSections(user)` in `module-access.ts`, in `SECTIONS` order). iPad upright (`md`) shows icons only; wide screens (`lg`) show names and have **Fold menu** (cookie `hc-nav`, per device). The logo lives in the menu; the header keeps the page title.
- **Header:** Search (pill on `xl`, round button below), My tasks with a count (`workflow.work` only; phones reach it from More), Notifications, account menu.
- **Phones (< `md`):** bottom bar Home · 3 sections · More (`phone-bar.tsx`). Defaults to the first three sections; **Choose your bar** in More picks up to 3 (cookie `hc-bar`, per phone; pure `phoneBarKeys` / `parsePhoneBar` / `toggleBarKey` in `nav-rules.ts`). More = tiles for the other sections + My tasks.
- **Coral numbers** (`section-badges.ts`, React `cache` per request, counts only, each gated by the permission to act on it): Calendar = events to approve + building requests; People = new form responses; Services = people asking to serve; Groups = join requests (`group.edit`); Registrations = sign-ups waiting for approval (`registration.edit`). The layout passes the promise unawaited, so menus fill in without slowing the page.
- **Home:** "Next service" on the welcome banner, then **Jump to** (`launchpad.tsx`): a tile per section with its colour, a short line, or the waiting count in coral. Then Needs you today and the cards as before. Header title on `/` is now "Home".
- Removed `leader-nav.tsx`, `section-bar.tsx`, `PRIMARY_NAV`. `/browse` still works. Print CSS hides `.hc-chrome`. No new tables or permissions.

## 118. Set up your profile (accounts with no person record)

**Why:** an account is only tied to a person record when sign-in finds exactly one adult with the same email (§ 21), or when the account already has a first and last name. An account that signed up by email only, with no matching record (or with an email shared by a couple), had no record, so joining a group or serve team, signing up, family, check-in and blockouts all stopped at "ask the church office".

- **`/my/start`** (`src/app/my/start/page.tsx`): first name, last name, optional mobile, the email shown, and a required "I'm 18 or older" box. **Save my profile** calls `_setUpMyProfile` (`src/modules/people/profile-setup.ts`), which reuses `_createMyRecord` (§ 45): it makes a Visitor record linked to the account (audit `person.self_created`, via `profile-setup`) and fills the account's first/last name only where they're blank. Then it goes back to `?back=` (safe path; default `/my/welcome`).
- Perm `people.create_self` (only while the account has no record); no new permissions or tables. Children can't use it: the 18+ box is required, and parents add children from Family.
- **`NoRecordNotice`** (`congregation/components/no-record.tsx`) replaces the dead ends on sign-ups, profile, family, serving preferences, join a team (when the no-record ask isn't offered), blockouts and check-in; it links to `/my/start?back=<this page>`.
- **Home prompts:** a members Home card and a leader Home banner appear while the account has no record.
- **Shared email (couples):** a new record is made; staff join it to the existing one in People → Duplicates (§ 46).
- Test: `people/__tests__/profile-setup.integration.test.ts`.

## 119. Families build their own household

People set up their family from the members app; the office only steps in for odd cases.

- **Own household on first need:** `_createMyRecord` (every self-made record, § 45/118) now makes "<Last name> Household" with the person as head (`startHouseholdFor`). An adult who has a record but no household gets one the first time they add a child or invite someone (`_ensureMyHousehold`, perm `household.start` = has a record; not for minors).
- **Add a child:** `/my/family/add-child` → `_addMyChild` (household grown-ups, `household.family_edit`). No household yet → one is made.
- **Invite a grown-up:** `/my/family/invite` → `_createFamilyInvite` (spouse / another grown-up; `household.family_edit`). `household_invites`: 10-character code, single use, 14 days, ≤ 10 open per household, cancel from Family. Link + QR + share sheet; link is `/my/family/join/<code>` (signed-out → sign in, then back).
- **Join:** `/my/family/join/[code]` → `_joinFamily` (perm `household.join` = has a record; adults only; invite row-locked). "Spouse" becomes "adult" if the household already has a spouse (`joinRole`). Leaving an old household: children come along only when no grown-up is left there; an emptied household is closed (`leavingPlan`, `moveIntoHousehold`). Audit `household.joined`.
- **No record yet:** `_joinFamilyAsNew` (`people.create_self`): if the household has an **unlinked grown-up with the same first + last name** (e.g. imported from Planning Center without an email), the account is tied to that record (`person.claimed`, via family-invite) — no duplicate. Otherwise a Visitor record is made in the household. Anything else that looks doubled shows in People → Duplicates.
- **Optional staff OK:** `family_settings.require_approval` (off by default), set at **People → More → Family requests** (`/people/family-requests`, perm `household.requests` = admin + staff, audited). On: joins and new children wait in `household_requests` (child details kept as JSON; record made only on approval); members see "Waiting for the church office". Staff/leaders with `household.manage` never wait. Count shows in the People coral badge.
- Pure rules: `households/family-rules.ts`; code: `family-self.ts`, `family-self-queries.ts`, `family-self-actions.ts`. New tables are in `merge.ts` and RLS. Tests: `family-self.integration.test.ts`, permission tests.

## 120. Add spouse by name + Edit my info fix

**Fix — "Edit my info" error page (members app).** Admins and staff saving their own info at `/my/profile/edit` (or Welcome step 1) hit the full staff edit, which needs church-side fields (campus, status, join date) the members form doesn't have, so the save crashed. The members form now uses `updateMyInfoFormAction` → `_updatePerson(…, { ownOnly: true })`: always the own-profile path, own record only (anyone else's → not found). Problems come back to the form as a friendly note (`?error=check|access|unknown`, `SaveError`) instead of an error screen. Church-side fields stay editable only in the leader app.

**Add spouse.** Family page buttons: **Add spouse** · Add a child · Another grown-up. `/my/family/add-spouse` (`?role=adult` for another grown-up) first asks **"Does your spouse already have an account?"**
- **Yes** → type their first name (`_findAdultsWithAccounts`, new perm `household.find` = has a record; grown-ups only). Results: only people **with an app account**, 18+ (or no birthday), not already in your household, not you; shown as **first name + last initial** ("Lauren O.") — no email, phone, address, picture or age. Needs 3+ letters of a **first** name (a last name alone finds nobody, so nobody can list a whole family); last name narrows; ≤ 6 results; 30 searches/hour per account (`family_searches`, no search words stored).
- **Add** sends a request (`_sendFamilyRequest`): a `household_invites` row with `invited_person_id` (no link shown). Nobody moves until **that person** taps **Accept** on their Family page (card: "X wants to add you to … as their spouse") — otherwise anyone could pull a stranger in and see their details. Push alert + bell count + Notifications row. **No thanks** cancels it. Only the asked person can accept, even with the code (`joinWith` / `_joinFamilyAsNew` refuse). Accepting reuses `_joinFamily` (staff-OK setting, children rules, audit). The sender sees "Waiting for Lauren O. to accept" with Cancel. Audit `household.request_sent` / `household.request_declined`.
- **No** → the invite link / QR (§ 119), unchanged.
- Code: `households/family-find.ts`, rules `parseNameSearch` / `privateNameLabel` in `family-rules.ts`. `invited_person_id` is in `merge.ts`. Tests: `family-find.integration.test.ts`, `family-find-rules.test.ts`, `people/actions.integration.test.ts` (ownOnly), permission tests.
- How Planning Center does it (for comparison): Church Center lets a person add household members by typing their details; it doesn't offer a name search of other people. Ours adds the privacy-safe search the pastor asked for, with the other person's OK.

## 121. Households only when shared · Merge duplicates on People · Staff status

- **No automatic households.** § 119 gave every self-made record a household of its own, so people looked "already in a household" when someone tried to add them. Now nobody has a household until they add a child or a grown-up, or join someone else's (`_createMyRecord` and `_joinFamilyAsNew` no longer call `startHouseholdFor`; `_ensureMyHousehold` still makes one on first need). Migration `20270412000000_households_only_when_shared` closes (soft-deletes) every existing household with only one person in it — unless it has an open invite or a waiting family request — and leaves that person in no household. Families with 2+ people are untouched.
- **Leader app: move between households.** `/households/[id]` → Add someone: a person already in another household shows "adding moves them here" and a **Move here** button; `_addHouseholdMember` uses `moveIntoHousehold` (children follow only if no grown-up is left behind; an emptied household is closed; audited `household.joined`).
- **Merge duplicates:** the Merge button is off each person's profile; the People list header has **Merge duplicates** (perm `people.merge`) → `/people/duplicates`, the list of likely duplicate pairs, most likely first (§ 46).
- **Staff** membership status (4th, after Serve Team; Deep Water badge), added by the seed on the next production build (`seed-fixtures.ts` upserts by name). CSV import column label lists it.

## 122. Leader app look C — Deep Water menu, light pages (Dec 21, 2026)

The pastor compared four looks (calm dark, bright office, Deep Water menu + light pages, Sunday warm) and picked **C**.

- **Light pages by default.** `src/app/layout.tsx` adds `.dark` only when `hc-theme=dark` (was: dark unless `hc-theme=light`). Anyone who already chose dark in the account menu keeps it; everyone else gets light. The members app (`.hc-warm`) is unchanged.
- **Side menu is always Deep Water** (`side-nav.tsx`: `bg-hc-deep` + the `dark` class so its own tokens are dark in both modes); the active section is a white pill with Deep Water text.
- **No HC watermark behind pages.** `.hc-app-bg` is a plain background; the pattern stays on the sign-in screens only.
- **Light tokens** moved from sand toward near-white: background `#faf8f4`, border `#e6e0d5`, muted `#f3efe8`; cards stay white.
- **Home welcome card** is a solid teal (`#016E82`) card — the one teal card on the page.
- Not done yet (suggested): one page-header layout everywhere (title left, main button right) and one colour per meaning (teal = go, coral = needs you, sunshine = heads-up).

## 123. One page header + one colour per meaning (Dec 22, 2026)

- **`PageHeader`** (`src/components/page-header.tsx`) on every leader page: round back button on top, big title (`PAGE_TITLE`) with a line about the page on the left, the page's main buttons on the right (they wrap underneath on narrow screens). Small facts/badges go in `meta`. Pages with a picture header (group, registration, plan, series, sermon, profile) keep their layout but use `PAGE_TITLE` for the title. The Check-ins sub-header wraps it. Public and members-app pages are unchanged.
- **Colours mean one thing:** teal = go (start/create buttons, today, selected), coral = needs you (waiting counts, open spots, declined, errors, unpaid), sunshine = heads-up (half-filled, haven't answered, Full).
  - Create / New plan / New registration / Add team / Publish buttons are teal (were coral).
  - Calendar "today" circles and the now-line are teal.
  - Section icon chips are one calm teal style (`SECTION_CHIP` in `nav-config.ts`) instead of a colour per section; Home cards use teal / Deep Water tones only.
  - "Full" registrations are sunshine; group/registration picture placeholders are teal; role badges are Deep Water (admin) / teal (staff).
  - Plan item kinds use sage (media) and plum (scripture) so they don't read as warnings.
- No new tables or permissions.

## 124. Workflow automations — start a workflow on its own (Dec 22, 2026)

Until now workflows only started from a form or by hand. Now each workflow can **start automatically** when something happens.

- **Where:** People → Workflows → a workflow → Steps & settings → **Start automatically** card (perm `workflow.manage`, admin + staff). Pick one of:
  - **Someone new signs up** — they make their own profile: a guest sign-up or form (`guests/record.ts`), the members app (`people/self-record.ts`), joining a family by invite as a new person (`_joinFamilyAsNew`), or a new family at the kids desk (`_addFamily`; the grown-up only). Records staff make are not counted.
  - **A child is checked in for the first time** — after `_checkIn`, for each child whose only confirmed check-in is this one, one grown-up from the family is added (household main person if a grown-up, else head → spouse → adult; pure `familyContact`). Never the child. One card per family.
  - **Someone gets a tag** — any time the tag is newly given: by hand/bulk, from a form, group join tag, or registration confirm tag. All those paths now go through `src/modules/tags/add.ts` `addTagToPeople`, which works out who didn't have it yet.
  - **Someone joins a group** (one group or any) — fired from `welcomeLater` (the same "newly active" moment as the welcome), plus joining the church prayer group.
  - **Someone joins a serve team** (one team or any) — when they're first put on any position of that team (`scheduling/roster-add.ts` `addToRoster`, used by staff adds, leader adds and approved requests).
- **Rules:** each person is only ever added **once** to a workflow by an automation (anyone who has ever had a card there — active, done or removed — is skipped). Two automations on one workflow never make two cards. A workflow with no steps can't have automations; deleted workflows never fire. Up to 10 per workflow; the same one twice is refused. Children follow the existing rules (staff-only cards, never emailed).
- **How it runs:** hooks call `fireLater(event)` (`src/modules/workflows/triggers.ts`), which runs after the response (`later`), so sign-ups and check-ins never wait or fail because of it. `fireTriggers` finds matching rows (pure `trigger-rules.ts` `triggerMatches`) and calls `addCard` with `sourceTriggerId` and a history note like "Automation: Someone gets the tag “Baptism class”". The card list shows how many people each automation has added.
- **Data:** table `workflow_triggers` (kind enum `tag_added | group_joined | team_joined | first_checkin | new_profile`, optional `tag_id` / `group_id` / `ministry_id`; removing a tag, group or team removes its automations) + `workflow_cards.source_trigger_id` (kept as history; set null if the automation is removed). RLS on. Migration `20270413000000_workflow_triggers`. Adding/removing is audited (`workflow.trigger_added` / `workflow.trigger_removed`).
- No new permissions.

## 125. Heart City Present, step 1 — the church's own slides app (Dec 23, 2026)

Our own presentation app for Sundays, tied to the service plans. ProPresenter stays in use for now; this replaces it step by step.

- **Two places:**
  - **Leader app** (building slides during the week, from any device): plan page → **Slides** tab (`/services/[id]/slides`), **Songs** library (`/slides/songs`, `/new`, `/[id]`), **Backdrops** library (`/slides/backdrops`).
  - **Present app** (running Sunday, on the Mac): `/present` — its own full-screen dark app, no leader-app menus. Later at **present.heartcitychurch.net** (the proxy already sends `present.*` → `/present`; needs a Vercel domain + GoDaddy DNS record like `my.`).
- **Songs:** `songs.lyrics` (part names in brackets — `[Verse 1]`, `[Chorus]` — or a bare "Verse 1"/"Chorus:" line; a blank line starts a new slide; blocks over 4 lines split in pairs) and `songs.sequence` (usual order, e.g. "V1, C, V2, C, B"; short names work). Song page shows the slides it makes and warns about order parts with no matching lyrics. First slide shows a small credit (title · writer · CCLI Song #).
- **Slides tab, per plan item** (`present_items`, one row per plan item): songs link to the library (or "New song called …" from the item's title) and can have **this week's order**; scripture gets **ESV / NIV** and pasted verses (caption "John 1:1-14 (ESV)" from the item's passage); other items get "Words on screen" (sermon points, announcements…; empty = backdrop only); every item can have its own backdrop, a **note for the band** (shown on the back wall) and "Leave this item out of Present". Section headings show as dividers.
- **Backdrops** (`present_backdrops`): pictures (JPG/PNG/WebP) and looping videos (MP4/MOV/WebM, silent, looped), ≤ 50 MB. Upload straight from the browser to private storage with a signed link (`present/backdrops/<uuid>.<ext>`), checked with `headObject` (size + type) before saving; bad uploads are deleted. Web motion graphics: download, then upload (no hotlinking). Order of choice: item → service (`service_plans.present_backdrop_id`) → church default (`present_settings.default_backdrop_id`) → plain black. Removing an unused backdrop deletes it and its file; one still used by a plan/item/default is archived instead. Signed links last 12 hours so a Sunday morning never runs out.
- **Running Sunday:** `/present` lists coming services first. The operator screen (`operator.tsx`): order on the left, the picked item's slides in the middle (tap = on screen, coral outline), On screen now / Up next / Back wall previews on the right, big **Back · Next · Clear words · Logo · Black** buttons; keys → / space / PageDown = Next, ← / PageUp = Back (clickers work), C / L / B. Next walks the whole service; an item with no slides is one stop (backdrop only). **Projector** and **Back wall** buttons open their windows (`/present/[planId]/screen/projector|stage`) — drag each to its display, tap Full screen. "Update slides" pulls in edits made in the leader app (keeps your place).
- **Back wall** (built for singers): the words now (big), **Next** (sunshine label, with the part / next item), the band note (coral bar), the item + part, and a clock.
- **Offline:** the windows talk through `BroadcastChannel` on the same computer (`channel.ts`), so a dropped connection never stops the screens; backdrops for that service are preloaded (count shown next to Online/Offline).
- **Code:** `src/modules/present/` — pure `slides.ts` (`parseLyrics`, `parseSequence`, `songSlides`, `bodySlides`), `deck.ts` (`buildDeck`, `songCredit`), `frame.ts` (`positions`, `step`, `frameFor`, `fitClass`), `backdrop-rules.ts`; `actions.ts`, `queries.ts` (`getDeck`, `getSlidesEditor`, `listPresentPlans`, `listSongs`, `listBackdrops`); components `screens.tsx` (`ProjectorScreen`, `StageScreen`, sized in container units so previews match), `operator.tsx`, `screen-window.tsx`.
- **Permissions:** new module grant **`present`** (Settings → Users → "Heart City Present": No access / Viewer / Editor). Perms `present.view` (open Present, see slides; admin, staff, Viewer, Editor) and `present.edit` (songs, slides, backdrops; admin, staff, Editor). Members never. Viewers can run a Sunday (click through) but not change anything. Backdrop add/remove and song removal are audited.
- **Data:** `songs.lyrics/sequence`, `service_plans.present_backdrop_id`, tables `present_backdrops`, `present_items`, `present_settings` (RLS on), enum `PresentBackdropKind`, `AppModule` + `present`. Migration `20270414000000_heart_city_present`. No person data.
- **Next steps (not built):** announcements video + countdown + graphics during the sermon, download for offline use, YouTube lower thirds (waiting on the switcher info), ESV auto-fill (needs an ESV API key in Vercel), Claude connector tools, church CCLI licence number on the credit line.

## 126. Heart City Present step 2: media library, announcements loop, Ready → Show

The things used every week now live in one place, and pictures and videos get **ready** before they go on screen (like ProPresenter's library + preview, but simpler).

- **Media library** (`/slides/media`, Services → Media): folders down the left — **Announcements, Graphics, Videos, Backdrops** (built in, fixed ids `folder-*`, made on first visit) plus folders you add (rename; remove only when empty). Upload into the open folder (same signed upload + `headObject` check as backdrops), rename, move to another folder, remove (archived if a service uses it, otherwise deleted with its file). Only the Backdrops folder is offered behind words; old backdrops were filed there. `/slides/backdrops` now redirects to the Backdrops folder. Upload limit 50 MB (Supabase Free); set `PRESENT_MAX_UPLOAD_MB` in Vercel once the storage plan allows bigger files (e.g. a long announcements video).
- **Announcements loop** (`/slides/media/announcements`): pick announcement slides/videos, put them in order, give each an optional last day (church time; ended ones grey out and stop playing), and seconds per picture (3–60, default 8). Videos play to the end, then the next comes up. Removing a file takes it out of the loop.
- **Slides tab → "What shows on screen"**: the lyrics / verses / words, **a picture or video from the library**, or **the announcements loop**. Picture/video/loop items are skipped by Next/Back — they go up with Show.
- **Present app**:
  - Left side has two tabs: **Service** (the order) and **Library** (Announcements loop + folder picker + thumbnails).
  - Tapping a library file, the loop, or a picture/video item puts it in **Ready** (sunshine box at the top right + a Ready bar at the bottom). Nothing changes on screen until **Show** (coral; or Enter). "×" = not now.
  - While a video is up: **Pause/Play, jump bar, big time left, volume, At the end** (go to the logo — default for library videos, go to black, stay on the last frame, play again). Backdrops-folder videos loop silently.
  - **Clear video / Clear picture / Stop loop** (or Esc) takes it down and goes back to the slide. Next/Back take it down and move on. Logo and Black still cover everything.
  - The back wall shows "2:13 left" (or "Announcements playing") instead of words while something is up.
  - **Lobby** button opens a third window that plays the announcements loop silently all the time.
  - Only the projector window plays sound. Browsers may hold sound back until that window has been clicked once — tapping **Full screen** there counts; the operator shows "No sound yet — click once on the projector window" if it's needed.
  - The service's videos and the loop are preloaded with the backdrops ("loaded n/m").
- **Code:** `src/modules/present/` — pure `library-rules.ts` (built-in folders, `playStyle`, `activeAnnouncements`, `churchToday`, `maxUploadBytes`, `moveInOrder`, `clockText`, `VIDEO_ENDS`), `folders.ts` (`ensureMediaFolders`, server-only), `deck.ts` (`MediaPlay`, `asMediaPlay`, cue `media` / `loop`), `frame.ts` (`Showing`, `isShowCue`, `projectorLayer`, `loopIndex`, frame `showing` / `announcements` / `loopSeconds`), `channel.ts` (`seek` + `status` messages); actions `_createFolder`, `_renameFolder`, `_deleteFolder`, `_moveMedia`, `_addAnnouncement`, `_removeAnnouncement`, `_moveAnnouncement`, `_setAnnouncementUntil`, `_setAnnounceSeconds`, `_saveItemSlides` (`mediaId`, `announcements`); query `getMediaLibrary`, `getDeck` (`library`, `announcements`, `loopSeconds`); components `screens.tsx` (`LoopPlayer`, `LobbyScreen`, shown video/picture), `operator.tsx` (`LibraryPanel`, `ShowCueCard`, `VideoBar`).
- **Permissions:** no new perms. Everything that changes the library is `present.edit` (admin, staff, Present editors); viewing and running is `present.view`.
- **Data:** tables `present_media_folders`, `present_announcements` (RLS on), enum `PresentFolderKind`; `present_backdrops.folder_id`, `present_items.media_id/announcements`, `present_settings.announce_seconds`. Migration `20270415000000_present_media_library`. No person data.
- **Next (waiting on the pastor's pick from the list):** Clear all + countdown, stage timers, check-in code messages, props, themes, offline download, stream lower thirds, phone remote, sermon notes, CCLI report.

## 127. Heart City Present step 3: tools, looks, sermon notes, iPad preaching and remotes

Everything left on the Present list, plus preaching from the iPad.

- **Operator Tools tab** (third tab beside Service / Library):
  - **Countdown** — minutes or "Count down to service start" (shown within 3 hours of the plan's time), words above, **big in the middle** or **small in the corner**, at zero: show the logo / start the first item / just come down. It sits over whatever is showing (loop, backdrop).
  - **Sermon timer** — start N minutes, pause / go on, reset. Shown on the **back wall** and the **iPad**: teal, then sunshine for the last 2 minutes, coral and counting up ("-1:05") when over.
  - **Message bar** — type a line (≤ 120 characters, e.g. "White Ford, lights on") → bar along the bottom of the projector (and the livestream window); the back wall shows "On screen: …". **Take down** removes it.
  - **Nursery calls** — on the kids station's Rooms tab each checked-in child has **Call parent** → "Parent of A4K7, please come to the kids area — Nursery". Only the 4-character security code and room are sent, never a name. A coral "Nursery call waiting" button appears in the operator; Show / Done. One call per child per 2 minutes; picked-up children can't be called. Audited `present.parent_called`.
  - **Props** — a new built-in **Props** folder in the Media library for see-through PNGs ("Welcome", "Give at …"); tap to lay one or more over everything. **Small logo in the corner** switch.
- **Clear all** (footer, key X) — words, picture/video/loop, countdown, message and props all come down; the logo shows.
- **Slide looks** (`/slides/looks`, from the Media library / Present home): one look each for **Song lyrics, Scripture, Sermon points & other words** — text size 70–140 %, middle / lower third / top, soft shadow / dark band / none, Montserrat / Inter / Source Serif, all capitals. Previews use public-domain words. Saved in `present_settings.themes` (pure `themes.ts`, `normalizeThemes`).
- **CCLI** — licence number on the same page (`present_settings.ccli_license`) → "· CCLI License #…" on every song's first slide. **CCLI report** (`/slides/songs/report`, default last 6 months): songs in services in the range whose item isn't hidden in Present, times used, last used, missing song numbers flagged; CSV download (formula-safe).
- **Paste from SongSelect** (`/slides/songs/import`): paste the whole lyric copy → title (first line), parts (bare "Verse 1"/"Chorus" lines), writers (line after "CCLI Song #"), song number; licence/copyright lines dropped. Same CCLI number twice is refused. Pure `songselect.ts`.
- **Sermon notes** (Slides tab → "Sermon notes" card on any non-song item → `/services/[id]/slides/[itemId]/notes`): steps, each = one press of Next: **On screen** (may be blank = backdrop only), optional **Bible reference** with **Get the ESV words**, and **My notes** (only for the preacher). Saved as `present_items.sermon` JSON; they replace that item's typed words. Pure `sermon.ts`.
- **ESV auto-fill** — "Get the ESV words" on scripture items (fills the verses box) and on sermon steps. Server calls `api.esv.org` with `ESV_API_KEY` (Vercel env var; the key never reaches the browser). Without the key the button says to ask an admin.
- **Preach from the iPad** (`/present/[planId]/preach`; also from the Present home and the notes editor): left = the notes for the step (big serif, A−/A+, light/dark paper) with the screen words above them; right = **Everyone sees** (live copy of the projector), **Up next**, big **Back / Next**, and every step to look ahead or **Show**. It follows the Present computer; looking ahead shows "Back to what's on screen". Timer button (start 25–40 min, pause, reset). Bluetooth clicker / arrow keys work.
- **Apple Pencil** — the Pencil draws, a finger scrolls ("Draw with finger" switch). Pen or highlighter, 4 brand colours, Undo, Clear marks. Marks stick to that step, are saved a moment after each stroke (`present_annotations`, one row per person per item, own only) and come back next time.
- **Phone remote** (`/present/[planId]/remote`): what's on screen, what's next, Words / Clear / Black / Logo, huge Back / Next, timer.
- **How the iPad/phone reach the Mac:** different devices can't share `BroadcastChannel`, so the Present computer posts its screen to `present_live` (only on change + an 8 s heartbeat) and polls `present_commands` every 0.8 s; remotes poll `present_live` every 0.7 s and add commands. About a second behind; needs the internet (the projector itself never does). The operator header shows **Remote connected** / **No remote**. Commands older than 10 minutes are thrown away; a newly opened Present computer ignores old ones. Server actions (no new route handlers): `syncOperatorAction`, `syncRemoteAction`, `sendCommandAction`.
- **Livestream words** window (header **Livestream** → `/present/[planId]/screen/stream`): the words in a Deep Water lower third over solid green (`?bg=black` for black) for the switcher's keyer; videos/pictures/loop are left to the cameras; the message bar shows at the top. Waiting on the switcher details to fine-tune.
- **Get ready for Sunday** (operator header): downloads every backdrop, video, loop file and prop for the service into the browser's cache on that computer (`offline.ts`, Cache API by file id) and plays from those copies — the service then runs with no internet. Shows "Saving n/m…" then **Ready offline**; copies are reused next time the page opens.
- **Code:** `src/modules/present/` — pure `overlays.ts`, `themes.ts`, `sermon.ts`, `songselect.ts`, `live-rules.ts` (`commandSchema`, `normalizeAnnotations`); server-only `live.ts` (`_syncOperator`, `_syncRemote`, `_sendCommand`, `_setMessageStatus`, `_addMessage`, `_callParent`, `_saveSermon`, `_saveAnnotations`, `getMyAnnotations`, `_saveThemes`, `_setCcliLicense`, `_importSong`, `_lookUpEsv`, `getCcliReport`, `_ccliReportCsv`); `live-actions.ts` / `live-schema.ts`; components `overlays.tsx`, `operator-tools.tsx`, `live-link.ts`, `offline.ts`, `use-remote.ts`, `preach-view.tsx`, `ink-layer.tsx`, `remote-view.tsx`, `sermon-editor.tsx`, `esv-fill.tsx`, `ccli-download.tsx`; `StreamScreen` in `screens.tsx`; frame gains `countdown`, `timer`, `message`, `props`, `logoBug`, `themes`, `cueKind`.
- **Permissions (no new perms):** `present.view` = run Sunday, Preach / Remote, send commands, show/dismiss messages, own Pencil marks. `present.edit` = sermon notes, looks, CCLI licence + report, song paste, ESV look-up. `checkin.run` = Call parent. Members never.
- **Data:** tables `present_messages`, `present_live`, `present_commands`, `present_annotations` (RLS on; marks cascade with the user/item); `present_items.sermon`, `present_settings.ccli_license/themes`; enum `PresentMessageStatus`, `PresentFolderKind` + `props`. Migration `20270416000000_present_step3`. No names of children anywhere.
- **Bigger uploads:** on Supabase Pro set `PRESENT_MAX_UPLOAD_MB` (e.g. `500`) in Vercel **and** raise Supabase → Storage → Settings → upload file size limit to match.
- **Still to do:** fine-tune the livestream window once the switcher model is known; `present.heartcitychurch.net` DNS (CNAME → Vercel, add the domain in Vercel); Claude connector tools for Present.

## 128. Present as its own section + one-window operator (Dec 24, 2026)

The pastor asked for Present to work "all in one place" like other presentation apps, and for its pages to move out of Services ("it's making services have too much going on… they still need to be tied together"). He picked **Option A — everything in one window — with a Simple view switch**.

- **Own leader section — Present** (`/slides`): side menu / phone bar entry "Present" (module access `present.view`; `nav-config.ts` section `present`). Home = **Coming up** services (Run · Slides · Service plan; Preach + Remote on the next one) and **Library** tiles (Songs, Media library, Announcements loop, Slide looks, CCLI report). Pages moved: `/services/songs|media|looks|backdrops` → `/slides/…`, a plan's slides `/services/[id]/slides` → `/slides/plans/[id]` (notes: `/slides/plans/[id]/[itemId]/notes`). Old addresses redirect (`next.config.ts`, temporary). Still tied both ways: the plan page has a **Slides** button (no Slides tab), the slides page has **Service plan**, Services home has one **Slides** button.
- **Operator = one window** (`/present/[planId]`):
  - **Middle:** the whole service in one scroll, plan headings as sticky teal bars, each item a header row (icon, key, band note, missing parts, "Auto every Ns", **Edit**) over its slides. Tap any slide = on screen. Pictures/videos/loop items get ready first (Ready → Show, Enter). **Size** slider (small / medium / large, remembered on that computer). The live slide stays scrolled into view.
  - **Coloured song parts:** Verse teal, Chorus coral, Pre-chorus purple, Bridge sunshine, Tag green, Intro/Ending slate (pure `parts.ts`). **Jump keys** inside the live song: **V** next verse, **C** chorus, **P** pre-chorus, **B** bridge, **T** tag, **I** intro, **E** ending, **1–9** verse N; the key shows on each part's first slide.
  - **Left:** find box (titles + words), service order (tap = scroll there, LIVE badge), and for editors **Add to service** (Song / Scripture / Words / Heading) + quick **Bible** look-up (ESV; **Show now** without saving, or **Add to service**).
  - **Right (always open):** Ready, On screen now, Up next, **Take down** grid lit while something is up — **F1 Clear all, F2 Words, F3 Video/picture, F4 Props, F5 Message, F6 Countdown** — then the Tools (countdown, sermon timer, message bar + nursery calls, props, corner logo) and a folded back-wall preview.
  - **Bottom:** media strip — announcements loop + each Media library folder (not Props), tap = Ready.
  - **Footer:** Back / Next, **Logo (L)**, **Black (.)**; X still clears all; Esc stops a video. B and C now jump to song parts (they used to be Black / Clear words).
  - **Header:** online, remote, Get ready for Sunday, Update slides (↻), **Simple view**, Projector, Back wall, More screens (Lobby, Livestream).
  - **Simple view** (remembered per computer): no side panels, big slides, big Back / Next; the right column keeps the previews and Take down.
- **Edit in place** (Edit on an item; `present.edit` only, viewers never see it): songs — pick/link the library song or make one from the title, the **words** (saved to the song, so every service gets them) and **this week's order**, with live slide preview in part colours; scripture — passage, ESV/NIV, **Fill in ESV**; words — text with preview; sermon-note items link to the notes editor; all items — backdrop, band note, **auto-advance**, hide. **Earlier / Later** and Add need `serviceplan.edit_order` (staff; worship leaders with plan editing). Saves refresh the slides and keep the operator's place.
- **Auto-advance:** `present_items.advance_seconds` (3–600, blank = off) — while that item is live it moves to the next slide every N seconds, looping inside the item (pre-service slides), until someone moves elsewhere or takes the words down. Leader-app saves keep it.
- **Code:** `src/modules/present/` pure `parts.ts` (`partKind`, `partJump`, `PART_STYLE`); `editor-actions.ts` (`saveItemAction`, `saveSongWordsAction`, `linkSongAction`, `newSongForItemAction`, `addItemAction`, `moveItemAction` → existing `_saveItemSlides`, new `_saveSongWords`, `_linkItemSong`, `_createSongForItem`, `_addPlanItem`, `_movePlanItem`); `getOperatorEditor` in `queries.ts`; components `service-scroll.tsx`, `media-strip.tsx`, `operator-panels.tsx` (`OrderPanel`, `TakeDown`, `TAKE_DOWN_KEYS`, `useDeviceSetting`), `item-editor.tsx` (`ItemEditor`, `AddItem`, `BibleLookup`). Leader page `src/app/(app)/slides/page.tsx`.
- **Permissions (no new perms):** `present.view` runs; `present.edit` edits slides and song words; `serviceplan.edit_order` adds / moves items. Tested in `one-window.integration.test.ts`.
- **Data:** `present_items.advance_seconds` (migration `20270417000000_present_one_window`, additive; table already has RLS). No person data.

## 129. Present: next four services + quick show

- **Coming up** on the Present home (`/slides`) and in the Present app (`/present`) shows only the next **4** services, with **Show all (N)** (`?all=1`) and "Show the next 4 only" to fold back. `listPresentPlans` now returns up to 60 upcoming plans; the cut is pure `comingUp` in `src/modules/present/quick.ts`.
- **Quick show**: an always-there on-the-fly presentation with no service plan, for special events or when nothing is planned. It opens at `/present/quick` (the fixed id `QUICK_SHOW_ID`, which can't clash with real plan ids) and uses the normal operator with no plan items: media strip (pictures, videos, announcements loop), tools (countdown, message bar, logo, props), Take down, Projector / Back wall / Lobby / Livestream windows, plus **Type words to show** (blank line = new slide, nothing saved) and the ESV look-up (Present editors, when `ESV_API_KEY` is set). No iPad/phone link for the quick show (Preach and Remote need a plan), so `present_live` / `present_commands` are untouched.
- **Name**: Present editors rename it on the Present home ("Rename it"); blank goes back to "Quick show". Stored in `present_settings.quick_title` (migration `20270418000000_present_quick_show`, additive). `getQuickDeck`, `getQuickTitle`, `_setQuickTitle` (`present.edit`), `setQuickTitleFormAction`.
- No new perms: viewing/running = `present.view`, renaming = `present.edit`. Tests: `quick.test.ts`, `quick-show.integration.test.ts`.

## 130. Present: big videos from a folder on this computer

- **Why:** videos of a few GB don't belong in cloud storage (Supabase Free = 1 GB total, 50 MB a file, and streaming them on Sunday depends on the Wi-Fi). ProPresenter keeps media on the computer's own disk; Present now can too.
- **How:** in the operator's media strip a **This computer** tab → **Choose folder** (Chrome / Edge on the Sunday Mac; File System Access API, read-only). The folder handle is kept in IndexedDB on that computer only (`hc-present` → `handles` → `media-folder`). Files play straight from the disk through `blob:` links, which the projector / back-wall / lobby / livestream windows already accept (same path as offline copies). Next visit Chrome may ask once: **Open my folder**. **Check for new files** picks up downloads dragged in; **Change folder** picks another.
- **What shows:** pictures (jpg, png, gif, webp, avif) and videos (mp4, m4v, mov, webm); files straight in the folder are one tab, each sub-folder (one level) its own tab, names in number order; hidden files and documents skipped; up to 2,000 files. Videos play once with sound then go to the logo (same as the Videos folder).
- **Privacy / server:** nothing is uploaded and the server never sees file names; no database change, no new perms. Safari / iPad show a note to use Chrome or Edge.
- Code: pure `src/modules/present/local-folder.ts` (`localKind`, `groupLocal`, `localId`), browser hook `components/local-folder.ts` (`useLocalFolder`), `MediaStrip` `computer` prop. Media library page points big videos here.
- Not yet: attaching a this-computer file to a service item ahead of time (items still use library media).

## 131. Present hidden from the leader app (for now)

- The church is focusing on launching the leader and members apps first, so Present is taken out of the leader app until it's polished: no Present section in the side menu / phone bar / Home tiles / Browse, and no Slides buttons on Services or a plan page.
- One switch: `PRESENT_IN_LEADER_APP` in `src/lib/features.ts` (false). It gates `allowedModules().present` (side menu, phone bar, launchpad, Browse tile) and `canPresent` on `/services` and `/services/[id]`.
- Still working: the Present site `/present` (operator, screens, quick show, Preach, Remote), the `/slides` pages by direct link, and the Present access row in Settings → Users. Nothing deleted; no database change; permissions unchanged.
- To bring it back: set `PRESENT_IN_LEADER_APP = true`. Test: `components/shell/__tests__/present-hidden.test.ts` (update it then).

## 132. Present: Show / Edit, Show buttons, screens + setups, stage layouts

Part 1 of "combine Churchfront Screens' ideas with ours" (layout ideas only, our own name and artwork; Present stays hidden from the leader app per § 131).

- **Show / Edit** switch in the operator header (replaces Simple view; device setting `hc-present-show`, default Show). Show = Show buttons, big slides, Back / Next; Edit = everything incl. editing.
- **Show buttons ("macros")** — `present_settings.macros` JSON, pure `src/modules/present/macros.ts` (`normalizeMacros`, `macroTarget`, `macroCountdown`, `describeAction`). Each button runs its steps in order: logo / black / background only, clear everything, announcements loop, countdown (to service start — falls back to 5 min when the start is past or > 2 h away — or N minutes), go to the start / first song / sermon (item with notes or "sermon/message" in the title) / next item, switch screen setup, message on screen, message to the stage, sermon timer. Starter set: Walk-in, Countdown, Worship, Prayer, Sermon, End of service. Editor `/slides/buttons`.
- **Screens + screen setups** — `present_settings.screens` JSON, pure `screens.ts`. Screens have a name and a kind (room / stage / livestream / lobby), stage layout, livestream background; opened from the header's **Open screens** menu (`screenUrl` → `/present/<plan>/screen/<kind>?s=&name=&layout=&bg=`). A setup lists, per screen, layers turned off (words, backgrounds, pictures & videos, messages & countdown, props & corner logo); the frame carries `screenOff` and each window applies `frameForScreen` (old links fall back to the kind's default screen id). Header **Screens:** picker; editor `/slides/screens`.
- **Stage layouts** — Singers (as before), Band (now / next song part, band note big), Pastor (huge timer or clock, words small). **Message to the stage** (`frame.stageMessage`, sunshine bar, quick picks "Repeat the chorus", "Wrap it up" …) shows only on stage screens.
- Saving: `_saveScreens` / `_saveMacros` (`present.edit`), viewers read via `getPresentShowSettings` / the deck. Migration `20270425000000_present_screens_macros` (two JSONB columns on `present_settings`, which already has RLS). No new perms, no new tables.
- Tests: `show-mode.test.ts`, `show-mode.integration.test.ts`.
- Next: part 2 (slides follow the band + imports), part 3 (Claude builds the Sunday, with undo).

## 133. Present: tracks link (multitracks → slides over MIDI)

The church runs MultiTracks / stems from a tracks computer (e.g. Playback) and used MIDI to make ProPresenter follow. Present now listens to the same MIDI in Chrome / Edge on the Sunday Mac (Web MIDI — nothing to install). Present stays hidden from the leader app (§ 131).

- Pure `src/modules/present/midi.ts`: `parseMidi` (note-on, program change, controllers; note-off / velocity 0 ignored), `midiAction`, `midiSlide`, `normalizeMidi`, `nthSong`, `noteName` (middle C = 60 = C3, as Playback / Ableton show it).
- Two ways a note works: **Cue list** (default) — each note means Next, Back, a song part (Intro, next Verse, Pre-chorus, Chorus, Bridge, Tag, Ending via `partJump`), Verse N, Words off / Logo / Black, Clear everything, or run a Show button; **Slide numbers** — the note number picks the slide in the song that's up (older ProPresenter style). Program change N = song N of the service (counting from 1 or 0). Optional channel filter. Starter cue list from C1 (36): Next, Back, Intro, Verse, Pre-chorus, Chorus, Bridge, Tag, Ending, Words off, Logo, Black, Verse 1–6.
- Saved in `present_settings.midi` (migration `20270426000000_present_midi`); `_saveMidi` (`present.edit`); read via the deck and `getPresentShowSettings`.
- Browser: `components/midi.ts` `useMidi` (which input is remembered per computer; comes back on by itself after the first OK). Operator header **Tracks** menu (status dot, input picker, last cue, link to set-up). Leader page `/slides/tracks` (Present tile "Tracks link"): Listen + live "what that cue did", **Learn** (press Learn, send the cue), mode / channel / numbering.
- No new perms, no new tables. Tests: `tracks-link.test.ts`, `tracks-link.integration.test.ts`; checked with a simulated MIDI input in Playwright.
- Next: song imports (ProPresenter, ChordPro, OpenLyrics, Keynote text), then Claude builds the Sunday.

## 134. Faster taps + whole-day calendar boxes

- **Tap feedback:** `src/components/shell/nav-progress.tsx` — a thin teal bar the instant an in-app link is tapped (both apps), finishing when the address changes (10 s cap). Pure `isInternalNav` decides (not new tabs, other sites, downloads or #jumps).
- **Back-and-forth is instant:** `next.config.ts` `experimental.staleTimes` = 30 s for dynamic pages (180 s static). Server actions that save still refresh the pages they change (`revalidatePath`).
- **Calendar month view:** the whole day box is the link (`month-grid.tsx`), not just the number; event bars sit on top and still open the event. Pressed / hover shading on the box.
- No new perms. Tip for speed: keep Vercel's function region next to the Supabase database region.


## 135. Forms v2 (builder, workflow questions) + blank workflows

The pastor asked for forms that "run good" and work hand in hand with workflows, with blank starts only. Layout ideas follow Planning Center's form builder; the look, names and wording are ours.

- **Blank starts only.** New forms start Private with first name, last name and email (required, locked — every answer must match a person). New workflows start with a name and no steps; the old pre-built templates are gone (a test-only copy lives in `workflows/__tests__/templates.ts`).
- **Forms list** (`/people/forms`): table with Name, Submissions (+ coral "N new"), Automations, Last submission, Created on, an Actions menu (Edit questions, Submissions, View form, Settings & sharing, Make a copy), search and an All / Link only / Private filter.
- **Form page** (`/people/forms/[id]` layout): View + Actions in the header; tabs **Submissions · Fields · Automations · Settings** (submissions-only users see just Submissions).
- **Fields = full-page builder** (`components/form-builder.tsx`): the form on the left (title + description edit in place, drag to reorder, tap a question to edit), **Add a field** on the right in three groups — **Profile fields** (phone, address, birthdate, gender, marital status, anniversary; each once; fill only blank details on the person's own record or a guest record without an account, never a child's), **Workflow questions** (single checkbox, checkboxes, drop-down — each answer can add the person to a chosen workflow), **Basic fields** (text, paragraph, single checkbox, checkboxes, multiple choice, drop-down, yes/no, date, number, section heading). Every question: Required, help text, and **Only show this when…** an earlier answer matches (hidden questions are skipped and not saved, even when required). A short "Tips for a great form" box (keep it 5–7 questions, ask for phone, one "I'd like to…" workflow question, say what happens next).
- **Workflow questions:** `form_fields.workflow_map` (answer → workflow id), checked against live workflows on save; on send the person is added once per workflow (union with the form's whole-form workflow), only to workflows that have steps; children get staff-only cards as before. The public page never receives workflow ids.
- **Automations tab:** tag + whole-form workflow, and a read-out of every workflow question and where each answer goes. Counted on both lists (`countAutomations`; workflows count triggers + forms + workflow answers).
- **Submissions tab:** table with first name, last name, email, submitted at and one column per question; search, From / To dates (church time), column picker (remembered on the device), **Download** CSV (formula-safe). Audited `form.submissions_listed` (≤ once / 30 min) and `form.submissions_exported`.
- **Workflows list** (`/people/workflows`): Name (+ steps), My cards, In it, Due today, Overdue, Unassigned, Automations, Actions (Open board, Edit steps & settings); New workflow asks only for a name, then opens settings to add the first step.
- Data: migration `20270427000000_forms_v2` — new field types `single_checkbox`, `dropdown`, `address`; person fields `gender`, `marital_status`, `anniversary`, `address`; JSONB `form_fields.workflow_map` + `show_if`. No new tables, no new perms (`forms.manage` builds, `forms.submissions` reads, as before).
- Pure rules in `forms/rules.ts` (`PALETTE`, `workflowsFor`, `isShown`, `conditionChoices`, `profileFill`, `countAutomations`); actions `_addPaletteField`, `_saveField`, `_reorderFields`, `_saveFormBasics`, `_copyForm`; queries `listSubmissionTable`, `submissionsCsv`. Tests: `builder-rules.test.ts`, `builder.integration.test.ts`.

## 136. Calendar share = one Facebook graphic

The pastor only needs one picture to post on social media, showing every event, with our logo — no headline or verse, and the month title must not tuck behind the calendar.

- `/calendar/share` now offers a single **Facebook post (1080 × 1350)** (the 4×5 size Facebook recommends; it fits Instagram too). Story (9×16) and Slide (16×9) are gone, as are the Headline and Verse boxes. Still: pick the month and calendars → Update preview → Download.
- New look (`share/render.tsx`): Deep Water background with a soft teal fade (no pattern behind the title), HC logo + "Angleton, TX" on top, the month and year in their own box tall enough for letters like the "y" in January, a sand calendar card, and a footer with service time, address and website.
- **Every event is shown** (`share/month-plan.ts`, pure): all-day / multi-day events are bars across the week (split at week ends, up to 3 rows); timed events — weekly ones included — are chips in their day (time on top, name wrapped to two lines, cut with "…" only when very long). A day that can't fit them all ends with "+N more". Text widths are estimated per letter so names wrap without clipping.
- Only approved events that aren't **Private** go on the picture (`listEventsInRange` option `notPrivate`).
- No new perms (still `calendar.view`). Tests: `share-month-plan.test.ts`. Two calendar tests now move the seed's "next Sunday" service out of their January window so they don't fail depending on today's date.

## 137. Permissions on each profile + share graphic shows Private events

**Permissions page.** The pastor asked to set, on a person's profile, what they can do in each area, like Planning Center's per-product permissions: staff have full access automatically, everyone else none until given.

- Profile → **Permissions** button (admins only, `user.role_change`) → `/people/[id]/permissions`.
- **Account type:** Member · Leader · Volunteer · Staff · Admin. Staff and admins have full access to every area (nothing to pick; the area cards hide). A member given any area becomes a Leader. Admins can't change their own role here.
- **Areas**, each with No access · Viewer · Editor · Manager and a plain line about what each lets them do: People, Calendar, Check-ins, Groups, Registrations, Services, Prayer requests (No access · Prayer partner · Manager), Heart City Present (No access · Viewer · Editor). These are the existing `module_grants` (§ 11); no new permissions. Services also links to the hand-set Services options (§ 96).
- **No account yet:** needs an email (otherwise "needs an email address" + Add an email). Saving makes or replaces a pending invite for that email holding the role and areas (`invites.grants`, migration `20270428000000_invite_grants`, additive); they start at first sign-in (`provision-user.ts`). The page shows the sign-in message to send. Back to Member cancels the waiting invite. An account with that email that isn't tied to the profile → merge the duplicates first.
- **Never for children** (18 and under, or a child in a household).
- Code: `src/modules/identity/access-rules.ts` (pure), `person-access-queries.ts`, `person-access-actions.ts` (`_setPersonAccess`, audited `user.role_changed` / `user.grants_changed` / `user.invited`). Tests: `access-rules.test.ts`, `person-access.integration.test.ts`.

**Share graphic fix.** Events on a calendar that isn't public are Private by default, so services and most events were missing from `/calendar/share`. The graphic now shows every approved event on the ticked calendars; a **Leave out Private (leaders-only) events** box (`hide=1`) brings back the old behaviour.

## 138. Two ways to check kids in: printer labels or stickers

The label printers are unreliable, so the pastor wants to try numbered stickers parents scan with their phone, without giving up the printer yet. Both now work, chosen per check-in event.

- **Choose:** Check-ins → the service → Settings → **How kids check in**: **Printer labels** (as before) or **Stickers**. `checkin_events.checkin_style` (`printer` default | `stickers`), `_setCheckinStyle` (`attendance.manage`, audited `checkin.style_changed`). Switch any week.
- **Stickers:** each sticker has a 4-digit number (1000–9999) and a QR code for `<members app>/k/<number>`. A parent sticks one on a child, scans it (sign-in first), picks which child → the child is checked in to their room at once (not pending, counted). One sticker per child; the number is that child's pick-up code (`checkins.sticker_code` = `security_code`). Open 90 minutes before to 90 minutes after a planned service (`stickerOpen`). Only the household's grown-ups (`checkin.precheck`, scoped); never a child too old for a room. A sticker already on another child still checked in is refused. `/k?code=` handles a typed number.
- **Parent's phone:** `/my/check-in` shows sticker services as "scan a sticker" with each child's room and pick-up code, plus a box to type the number.
- **Kids desk:** for a sticker event the station's family screen has a **Sticker #** box per child. All with stickers → no tags, back to search with a "Checked in" note; a child left blank gets the usual printed family code. Printed family codes are never all digits, so they can't clash with stickers. Pick-up works by sticker number on the same Pick-up screen.
- **Stickers page** (`/checkins/stickers`, `attendance.manage`, new Check-ins tile): how it works, **Download sticker list** (CSV of 1000–1999 with QR links, to send to a label company), and a **test sheet** (pick start + how many, Print sheet; only the sheet prints).
- Data: migration `20270429000000_sticker_checkin` (two columns + an index, additive). No new tables, no new perms. Code: `attendance/sticker-rules.ts` (pure), `sticker.ts` (`getStickerScreen`, `_stickerCheckIn`, `_setCheckinStyle`), `sticker-actions.ts`. Tests: `sticker-rules.test.ts`, `sticker.integration.test.ts`.

## 139. Kids take-home lessons + two ways to ask for prayer

**Prayer (members app).** `/my/prayer` (the menu's Prayer) now opens on two choices: **Private prayer request** (jumps to the form on the same page; only pastors, staff and prayer partners see it, as before) and the church-wide **prayer group** (the `everyone` group from `listChurchChats`, opens `/my/groups/<id>`; "Join to take part" until joined). Children never see the group card (same rule as Home). No data change.

**Kids lessons.** One lesson per week, Sunday to the next Saturday, for parents to do at home.
- **Leader app → Kids** (new side-menu section `/kids`, `kids.manage`): list of weeks (Week of Dec 27 – Jan 2, title, status, item count); **Add a week** (any day → that week's Sunday, suggests the first Sunday without a lesson; one lesson per week); week page: title, **Big idea**, **Memory verse** + verse, **For parents this week** (blank line = new paragraph), **Ready for parents** box, **Files & videos** (move up/down, remove), **Add a file** (PDF, pictures, Word, PowerPoint, audio, MP4/MOV up to 100 MB; browser → storage with a signed link, checked with `headObject` before saving), **Add a link or YouTube video**, **See it as a parent**, Delete this week (removes its files).
- **Status:** Draft (not Ready) → Ready, shows on its Sunday → Parents can see it. So a lesson can be set up weeks ahead and appears on its own Sunday (church time).
- **Members app → Kids** (`/my/kids`, in the Menu): "This week" card on top, then Earlier weeks. Week page: Big idea, Memory verse, This week at home, then each file/link — YouTube links and video files play on the page (youtube-nocookie), pictures show, PDFs open, others download. Files open through `/api/kids-files/<id>` (permission + Ready check, then a 10-minute signed link; `?view=1` opens in the browser).
- **Who:** everyone signed in reads (`kids.read`); admin, staff and leaders/volunteers with **Kids lessons: Editor** (new area on the Permissions page, Viewer/Editor) add and change (`kids.manage`). Curriculum only — no people or children's data.
- Data: migration `20270430000000_kids_lessons`: `AppModule` value `kids`, tables `kids_weeks` (one live row per Sunday, partial unique index) and `kids_week_items` (files keep only the storage key), RLS on both. No `person_id` (nothing for `merge.ts`). Audit: `kids.week_created`, `kids.week_deleted`.
- Code: `src/modules/kids/` (`rules.ts` pure: `sundayOf`, `weekRangeLabel`, `weekStatus`, `checkKidsFile`, `youTubeId`; `actions.ts`, `queries.ts`, `components/`). Tests: `kids/__tests__/rules.test.ts`, `kids.integration.test.ts`, permission matrix rows.

## 140. Ready for the App Store: delete my account, privacy + support pages, Giving in the browser

Apple checks three things the members app didn't have before the phone apps are built (pastor, Dec 28 2026).

**Delete my account** (Apple rule 5.1.1(v)). Members app → Profile → Settings → **Delete my account** (`/my/profile/delete`): a plain "what happens" list, an optional **Also remove my church profile** box, and type `DELETE` to confirm.
- What goes: the Supabase sign-in (`DELETE FROM auth.users` via the app's database login, which also ends their sessions and two-step factors; skipped where there's no `auth` schema — local/tests; a failure is logged + audited `account.signin_remove_failed` for the office to finish), and things only they use — app notifications (`push_subscriptions`), chat mutes, sermon progress, visit counts, private prayer requests, Claude email drafts, family-search history, area grants.
- What stays: the `users` row (other rows point at it) wiped to "Former member", `deleted-<id>@deleted.invalid` (frees their real email to sign up again), role member, `deleted_at` set; group chat posts (shown as "Former member"); their church record (Person) unlinked and kept — soft-deleted only if they ticked the box. Giving history lives in Planning Center.
- Admins and staff can't delete themselves here (`account.delete` false for them): another admin changes their role first, so the church can't lose its last admin by accident. Blocked for the Claude connector.
- After deleting: signed out → public `/account-deleted`. Audit `account.deleted`.
- Code: `src/modules/account/` (`rules.ts` pure, `delete.ts` `_deleteMyAccount` + `removeSignIn`, `actions.ts`). New perm `account.delete` (planner, leader, volunteer, member). No data change. Tests: `account/__tests__/rules.test.ts`, `delete.integration.test.ts`, permission matrix rows.

**Privacy policy + Help & support** (the two addresses App Store Connect and Google Play ask for): public `/privacy` and `/support` (no sign-in; in the proxy's public list), linked from the members Profile → Settings and the public page footer. Plain words: what we keep, who sees it, the services we use (Supabase, Vercel, Resend, Planning Center Giving, YouTube, Apple/Google push, Claude for staff — never children's or medical data), children, emails/notifications, deleting, contact `info@heartcitychurch.net` (`CHURCH_INFO.email`). Use `https://my.heartcitychurch.net/privacy` and `/support` in the store listings. The pastor should read the policy over; change `UPDATED` in the page when the words change.

**Giving in the phone app** (Apple rule 3.2.2: church donations happen in Safari, not inside the app). `src/lib/native-app.ts` `isNativeApp(userAgent)` looks for `HeartCityApp/<version>`, which the phone apps will add to their user-agent. In the app, Give now is a plain link that opens the browser (no Church Center in-app window) with "Opens Planning Center's secure giving page in your browser"; the website is unchanged.

## 141. Group sessions (Winter / Spring / Summer / Fall)

Pastor's ask (Dec 29, 2026): every small group follows four 8-week-ish sessions (2027: Winter Jan 17 – Mar 14, Spring Mar 28 – May 23, Summer Aug 1 – Oct 3, Fall Oct 17 – Dec 12). Show when they start and end in both apps; people **sign up for each session**, it should be easy to carry on into the next one, nothing a group made (resources, chat) may be lost, joining stays open the whole session, and each group (small groups, youth…) chooses its sessions. Picked **Option A: same group, new season** — the group carries on; only the member list is renewed.

- **Sessions** (`group_sessions`: name, first/last day, optional "ask from" day; blank = 3 weeks before). Leader app **Groups → ⚙ → Sessions** (`/groups/sessions`, `group.manage` to change, `group.view` to see): one tap "Add all four" for the 2027 calendar, add/change/delete (no overlaps), per session: groups, spots kept, meetings, **Add weekly meetings to every group** (`group.edit`), See its groups (`/groups?session=`).
- **Which groups**: on the Sessions page each session has **Choose groups** (`/groups/sessions/[id]`, `group.edit`): every group by type with search, Select all / Clear, Save (`_setSessionGroups` replaces that session's list; prayer group never offered). Each group can also tick its sessions (`group_session_groups`) — on New group, in group Settings → Sessions, or on the members-app group page for its own leaders (`group.lead`). Groups with no ticks meet all year and are untouched.
- **Keep your spot**: when a session's sign-ups open, the daily job sends every active member (not leaders) of each ticked group an app notification + email "Spring Groups start Sun, Mar 28. Keep your spot in …?"; children's go to their household grown-ups (one message per grown-up). A reminder goes a week before. Members tap **Yes, I'm in** on the Groups tab or the group page (`group_session_spots`; perm `group.join` = yourself + your own children, active members only, only while sign-ups are open). Leaders see "N kept · M haven't answered" with adult names (children counted, never named) and **Send a reminder** (once a day).
- **When the session starts**: members who were asked and didn't keep their spot leave the member list and become **Past members** (`group_past_members`, last session kept); people who joined after the ask stay; nobody is moved if no ask went out. Their tag from the group comes off as on leaving. Chat, resources, events and attendance stay with the group. Joining again (any week) clears the past-member row. Leaders can **Invite them back** once per session (notification + email).
- **Seeing it**: session strip on members Groups and leader Groups ("Winter Groups · Week 3 of 8 · Ends Mar 14 · Spring Groups start Mar 28" or "… start Sun, Jan 17"); Find a group puts groups meeting this session first with a chip, groups on a break last ("Not meeting this session"); group page chip "Winter Groups · Week 3 of 8"; leader Groups table session chips + Session filter.
- **On the church calendar** (Dec 29 ask): each session card has **Put on the church calendar** → pick a calendar (default: a new **Group Sessions** calendar, Sage) and "Also show when each group meets". Adds all-day "Winter Groups begin" / "… end" events (`group_sessions.start_event_id/end_event_id`, redone when the name or dates change, removed when the session is deleted) and puts every session meeting on that calendar (`group_sessions.calendar_id/show_meetings`; meetings added later go on automatically via `placeSessionMeetings`; tied with `group_events.calendar_event_id` so edits stay in step both ways, § 112). **Take off calendar** removes those events; meetings stay in Groups. Needs `group.manage` + `event.create` (+ `calendar.manage` to make the new calendar). Code: `src/modules/groups/session-calendar.ts`.
- **Meetings**: "Add Spring Groups meetings to Events" makes the group's weekly meetings (its meeting day/time) for every week of the session (`group_events.session_id`), skipping ones already there.
- Code: `src/modules/groups/session-rules.ts` (pure: weeks, status, invite window, reminder, `rolloverMoves`, messages, `SUGGESTED_2027`), `sessions.ts` (queries, `_saveSession`, `_setGroupSessions`, `_keepMySpot`, `_remindSessionSpots`, `_invitePastMembersBack`, `_addSessionMeetings(ForAll)`, daily `runGroupSessions` in `/api/cron/group-reminders`), `session-actions.ts`, `components/session-ui.tsx`. Merge moves spots + past memberships. No new permissions. Tests: `session-rules.test.ts`, `group-sessions.integration.test.ts`.

## 142. Sermons = regular videos only (never livestreams)

Pastor (Dec 30, 2026): Home still showed "Unto us a child is born" (a livestream) and the newest trimmed message ("Thus Far | Samuel 4") was missing. The church streams every Sunday, then uploads just the message as a separate video, and only those videos are the sermon library.

- The sync now reads YouTube's **regular-videos list** for the channel (`UULF…` playlist: no livestreams, no Shorts) through the Data API when `YOUTUBE_API_KEY` is set, otherwise through that list's public feed. The whole-channel feed is used only as a last resort.
- It also reads the **livestream list** (`UULV…`). Anything on it is never added, and rows already in the table that are on it are switched to `kind = livestream` on every sync, so streams that got in under a sermon-like title come back out. "Check YouTube now" reports how many were taken out.
- The leader Sermons list (`/services/sermons`, including "Everything") no longer shows livestreams or Shorts.
- Code: `youtube.ts` (`videosOnlyPlaylistId`, `livestreamsPlaylistId`), `sermons.ts` (`loadChannelVideos`, `loadLivestreamIds`), `sync.ts` (filter + clean-up). No schema change, no new permissions. Test: "livestreams never count, even with a sermon-like title".
- **Renamed uploads (follow-up):** a regular video first saved as a livestream or Short (uploaded under a file name or a "Heart City Live" title, then renamed) is switched to a message on the next sync once its title reads like a message, and it takes its series from the new title. This was why "Thus Far | Samuel 4" didn't show. Test: "a video renamed after upload stops being a livestream".

## 143. Gender: Male or Female only

Pastor (Dec 30, 2026): gender questions offer only Male and Female. "Prefer not to say" is gone from every picker: profile edit (both apps), Add a child (members Family page and leader household page). `GENDER_CHOICES` in `people/schema.ts` drives the pickers. The `unspecified` value stays in the database (no destructive migration) for older or imported records, shows as "Not given", and the edit form opens blank for them. Forms already offered Male/Female only.

## 144. Tags column on the Groups list

Pastor (Dec 30, 2026): the leader `/groups` table gets a **Tags** column after "Who can find it", showing every tag put on the group (group Settings → Tags) as small chips, or "—" when there are none. On phones the chips sit under each group. The data comes from `GroupCard.tags`, already loaded. No new permissions.

## 145. Group leaders in the members app: messages first, no settings

Pastor (Dec 30, 2026): in the members app a group leader's page is mainly for messaging the group (leader update + chat), then resources, then managing people. Settings belong to the church office in the leader app.

- **Removed from `/my/groups/[id]`:** the "Group details" settings form (meeting time and place, join rules, visibility), the "Welcome & requests" automations, and ticking which sessions a group meets in. All of these stay in the leader app.
- **Enforced on the server too:** `_updateGroupAsLeader` and `_setGroupSessions` now need `group.edit` (admin, staff, Groups editors), so a group leader can't change them by any route.
- **Leaders keep:** Post an update, chat, prayer, resources (add/change), events + attendance, approve/decline requests, Who's in this group (+ Remove), Invite link & QR (now beside the member list), session sign-up reminders and "add meetings".
- **Already in the group:** the "Ask to join / Who's joining?" box is gone once you're a member or leader. You see "You're in this group" + Leave instead. Family members can still be added by a leader or the office.
- No new permissions. The group tests (158) and the unit suite pass.

## 146. Schedule notices wait for the mail button

Pastor (Dec 30, 2026): "when I put somebody in the matrix… I need a mail button at the top where I can email all the people and send them a notification to accept or decline… and a little mail button next to each person."

- **Scheduling sends nothing now.** Putting someone in a spot from the leader app (matrix, plan page, Fill open spots) saves it as **Not sent**: `service_plan_assignments.notified_at` stays null. In the matrix the person shows with a dashed grey outline and a small mail icon. The legend explains it.
- **Big Send button** at the top of the matrix (`Send (N)`, N = spots not sent or not answered yet in the weeks shown, past services left out) → `/services/schedule/send?<same matrix params>`. It lists everyone by service with **Not sent** or **Reminder**, has an optional note (≤ 500 characters, printed in the email under the date and position), then **Send to N people**. People who already said yes or no are left out.
- **Small mail button** beside each person in a matrix box's pop-up sends just that person (again, if already sent). Not offered for someone who said no.
- **What they get:** the usual email + app notification to accept or decline (`scheduledEmail` / `confirmedEmail` for auto-confirm teams, now with `noteBlock`); grown-ups hear about a child's spot. `sendScheduled` stamps `notified_at`.
- **Hidden until sent:** volunteers don't see a Not sent spot. `listMyAssignments` (Serving, Home "Your week", decline page, alerts) and the alert count filter `notified_at IS NOT NULL`. Schedulers and team leaders still see it everywhere in the leader app.
- **Still sent straight away:** team leaders scheduling from the members app (`_leadAssign` keeps `sendNow`), the replacement a volunteer picks when declining, automatic asks after a decline, and Remind waiting. Someone claiming an open spot themselves is marked sent.
- **No double sends:** each spot is claimed with an `updateMany` before sending, and a second tap within 2 minutes is skipped. Audit `serviceplan.notices_sent` (count, plan ids, whether a note was added).
- **Permissions:** `serviceplan.assign` (schedulers); team leaders only for the teams they lead. No new permission.
- **Data:** migration `20270503000000_assignment_notified_at` adds the column and marks every existing spot as sent at its creation time, so nobody is sent anything again. The seed sets it too.
- Code: `scheduling/notices.ts` (`needsNotice`, `listNoticeTargets`, `_sendScheduleNotices`), `notice-actions.ts`, `assignSpot(…, { sendNow })` in `assignments/core.ts`. Tests: `notices.integration.test.ts`.

## 147. Serve teams: type a name to add people

Pastor (Dec 30, 2026): adding a leader or member to a serve team used a long pick-list that couldn't be typed into on an iPad. It now works like adding someone to a group.

- Team page → **Team leaders**: a **Type a name** box searches the whole church (adults only) with a **Make leader** button on each result.
- A **position** (e.g. Vocals): the same box, with **Add to Vocals** on each result.
- **All team members**: the same box, with a position drop-down + **Add** on each result.
- Every word must match a first name, nickname or last name ("sarah j" works). Up to 25 results. Children appear only for admins and staff (`people.read_minors`), never as leaders.
- `searchPeopleForTeam` in `scheduling/queries.ts` (team managers, schedulers, or leaders of that team). `getTeam` no longer loads up to 2,000 people for the old pick-lists, so the page opens faster. No new permissions.

## 148. Join a team: every card starts as just "Ask to join"

Pastor (Dec 30, 2026): on members Serving → Join a team, teams with one spot showed the family list ("Who's asking to serve?") right away, while others showed only Ask to join. Now when you have family to pick from, every card shows only **Ask to join**. Tapping it opens who's asking (you, your spouse, children 18 and under greyed out), the spot to pick if there's more than one, and the optional note, then **Ask to join** sends it. People without family still get the one-tap button. Cards are much shorter. No server change.

## 149. Members-app Leaders page tidy-up (Dec 30, 2026)

- The "Positions, settings and the full schedule" card at the top of Serving → Leaders is gone. A plain **Team settings** row sits at the very bottom instead and opens that team's Settings tab in the leader app (`/services/teams/<id>?tab=settings`); shown to the team's leaders and to `team.manage`.
- Schedule tab unchanged (4 / 8 / 12 weeks / full grid already covers the full schedule).
- Team tab: **Asking to join** and **Add someone** sit side by side on iPad/computer (stacked on phones); the roster is grouped like the leader app — **Leaders** first, then one box per position with a count. Each person in a position has an ✕ to take them off that position (adults only; children stay "Youth volunteer" and are changed by staff).
- `getLeadTeam` adds `leaders` and `byPosition`. No new perms.
- Headcounts (checked, no change): `attendance.count` is admin, staff, people on the event's counting team (e.g. Ushers), and leaders given Check-ins: Edit.

## 150. Dates I can't serve = pick Sundays (Dec 30, 2026)

- `/my/serving/blockouts`: choose a **month** from a drop-down (the next 12 months), then tap that month's Sundays (plus any other day with a service plan). Taps in several months are kept, the drop-down shows "(N picked)", one **Save** adds them all. Days already marked are crossed out.
- Each picked day is its own one-day blockout (`_addBlockoutDays`, perm `blockout.edit`; days already covered are skipped). The old first-day / last-day form stays folded under "Other dates or a longer trip".
- Pure `blockoutDayChoices` / `dayBlocked` in `scheduling/rules.ts`; `blockoutDayList` in `queries.ts`; client `scheduling/components/sunday-picker.tsx`. No new tables or perms.

## 151. Needed + / − on the members-app Leaders schedule (Dec 30, 2026)

- Serving → Leaders → Schedule has a **Needed** button beside Full grid / Week cards. Tap it and every position on every week gets **− N +** (week cards: "2 needed"; full grid: the number in each box). Tap **Done** to go back to normal (boxes open the fill page again).
- `_stepPlanNeed` (`service-planning/plans-actions.ts`): ±1 on `service_plan_needs` (no row = 1), kept 0–50, same check as `_setPlanNeed` (`serviceplan.assign`, or a leader of that position's team). `stepPlanNeedFormAction` may return to `/my/serving/...` pages. No new tables or perms.

## 152. Tap "open" to pick a name (Dec 30, 2026)

- In the members-app Leaders grid, a box with open spots shows an **"N open ▾"** bubble. Tap it to see everyone on that position's roster (adults only; people already in the box left out). Tap a name to schedule them without leaving the grid. "Away that day" (blockout) and "Already serving" (another spot that service) show under the name. **More options** opens the old per-service page.
- `getLeadMatrix` adds `roster`, `away`, `busy` and `cells[].personIds`; the pick uses `leadAssignFormAction` (scoped `team.lead`). No new perms.

## 153. Leaders schedule = grid only + Send (Dec 30, 2026)

- Week cards are gone: Serving → Leaders → Schedule is always the grid (old `?view=grid` links still work). The Full grid button is replaced by **Send (N)**, where N = spots not sent yet or sent and not answered.
- Picks from the members-app grid (and its More options page) now wait for Send, like the leader app (§ 146). Unsent people show ✉ in the grid.
- `/my/serving/team/send?team=&weeks=`: the same list as the leader app's Send page for this team and these weeks, with an optional note. `listNoticeTargets` / `_sendScheduleNotices` take an optional `teamId` (a leader may only name a team they lead; staff any). Replacements, auto-asks and Remind waiting still send at once. No new perms.

## 154. "Scheduler" + Plans button (Dec 30, 2026)

- The leader app no longer says "Matrix": the `/services/schedule` page, its buttons (Services, plan page menu, Serve teams, team page) and back links now say **Scheduler**. Code names (`matrix.ts` etc.) are unchanged.
- The Services header's main button is now **Plans** (→ `/services?view=plans`, where plans are added); on the Plans page itself it is **New plan**.

## 155. Send counts only spots not sent yet (Dec 30, 2026)

- **Send (N)** (leader Scheduler and members-app Leaders grid) now counts and lists only spots **not sent yet**. Once sent, a person shows "?" (waiting) and drops off Send; waiting people are nudged with Remind instead. `needsNotice` / `listNoticeTargets` = not declined + `notified_at` null. The small per-person mail button still re-sends on purpose.

## 156. Coloured answers, Needed in the Scheduler, Responses + Nudge (Dec 30, 2026)

- **One colour per answer, both apps** (`scheduling/status-look.ts` `spotLook` / `SPOT_CLASS`, `components/spot-chip.tsx`): white box + ✉ = not sent yet, **sunshine** = sent and waiting, **teal** = accepted, **coral** (name crossed out) = can't serve. Members-app Leaders grid and leader-app Scheduler boxes are filled with these; one `SpotLegend` under each grid.
- **Leader Scheduler Needed button** (`?needs=1`): − N + above every box, same `NeedStepper` (`scheduling/components/need-stepper.tsx`, moved out of the members page) and `stepPlanNeedFormAction`.
- **Responses card** under both grids (`components/responses-card.tsx`): Waiting · Accepted · Can't serve with counts and names (date + position); spots not sent yet stay with Send. Waiting → **Nudge** per person and **Nudge all waiting (N)**; Can't serve → **Replace** (members app: the service's pick page; leader app: the plan's Team tab).
- `_nudgeAssignments` / `nudgeFormAction` (`scheduling/notices.ts`, `notice-actions.ts`): only sent + waiting spots, at most once per 20 h per spot (`nudged_at`; sending counts as that day's ask → "Asked today"); schedulers any team, team leaders only their teams; audited `serviceplan.nudged`. `_remindWaiting` now skips spots never sent. No new perms, no migration.

## 157. Open spots in sand + members Team tab like the leader app (Dec 30, 2026)

- Open spots are no longer teal (teal = accepted): members-app "N open" bubbles are sand with a dashed edge, and the leader Scheduler's "+ Add" boxes are sand too (legend updated).
- Members-app Leaders → **Team** now matches the leader team page: a menu on the left (All team members · Team leaders · Asking to join (coral count) · Positions with counts) and that list on the right (`?view=team&pos=all|leaders|requests|<positionId>`). Type a name to add (on a position page it adds straight to that position); ✕ takes someone off a position; All team members shows each person's positions. On phones the menu is a row of chips. No data or permission changes.

## 158. People / Groups icons + "KIDS" word (Dec 30, 2026)

- People and Groups no longer share a look in the leader app: **People** = one person in a circle (`CircleUserRound`), **Groups** = the group-of-people icon (`Users`, already used on the Groups pages). Side menu, phone bar, Home Jump to tiles, Browse tiles and page headers.
- **Kids** shows the word "KIDS" in our heading font inside a thin rounded box (`KidsIcon` in `src/components/brand/tab-icons.tsx`) instead of a baby picture — same square box as other icons so menu names line up. Members app icons unchanged (its Groups tab keeps the three-people icon). No data or permission changes.

## 159. The church prayer group always exists (Dec 30, 2026)

- Production had no church-wide prayer group (`groups.everyone`), so Prayer only offered the private form and Home showed no prayer group. `ensureChurchPrayerGroup()` (`src/modules/groups/church-prayer.ts`) now runs inside `listChurchChats`: if no live `everyone` group exists it restores `church-prayer` or makes it again (first campus, owned by the first admin). Prayer page, Home and Groups pick it up with no other change; members tap Join, read and add requests, and get an alert on new posts (§ 50).
- `_deleteGroup` refuses the church prayer group (rename or edit it instead). Children still never see it. No new tables or permissions.

## § 160 — Heart City Prayer is a message board, not a group

The pastor asked for the church-wide prayer group to stop feeling like a group ("no regular group settings… when everybody goes to it, it just opens up as a message board", with a praying-hands button).

- **Members app `/my/prayer/board`:** opens straight to the board. "Share a prayer request" box at the top (no photos or polls), a privacy line pointing to private requests, an alerts on/off card, then requests newest first. Each request shows initials, name, time and text, with a big **🙏 I'm praying** button (turns teal "Praying"; the counts read "You and 2 others are praying" / "3 people are praying for you"). A ⋯ menu offers Report, and for staff/authors Remove and Mark report handled. Refreshes every 15 s.
- **Who takes part:** every adult with a church record reads, posts and taps 🙏 **without joining** (`chat-rules.ts` everyone branch = adult with a record). Accounts with no record type their name first (Visitor record, `ChurchJoinPanel`). Children see "for adults 18 and over".
- **Joining now means alerts only:** `_setPrayerAlerts` (`prayer-board.ts`): on = join if needed + unmute; off = mute. Sharing a request turns alerts on (auto-join in `postMessageFormAction`). New-request alerts open the board (`chatPayload` `url`).
- **Praying alert:** `prayFormAction` → `notifyPraying` after the response: "🙏 Someone is praying for you — Mike is praying for your request." Only to the author, never to yourself, never to a child, never with the request text.
- **Old addresses:** `/my/groups/<prayer id>` (and its subpages) redirect to the board (`src/app/my/groups/[id]/layout.tsx`); the leader `/groups/<prayer id>` redirects to `/groups/prayer`.
- **Members Groups tab** no longer shows it. **Home** card = two newest requests + "🙏 Open the prayer board". **Prayer page** second card opens the board.
- **Leader app:** left out of the `/groups` table (`listGroupsForLeaders` `everyone: false`); a Heart City Prayer card on `/groups` → `/groups/prayer` (perm `group.manage`): name + line under it (`_updatePrayerBoard`, audited `prayer_board.updated`), people with alerts, requests in 30 days, open reports, Open the board. Moderation happens on the board.
- Files: `src/modules/groups/prayer-board.ts`, `prayer-board-actions.ts`, `prayer-board-path.ts`, `components/prayer-board-view.tsx`; `ChatComposer` gained `placeholder` / `sendLabel`. No schema change, no new permissions. Tests: `prayer-board.integration.test.ts`.

## § 161 — Members Events page: featured event + a real month calendar

The pastor found the Week / Month calendar confusing (mostly empty days, a month of dots) and asked for the live church calendar as a full month with the event names written in, plus the featured event at the top instead of "Events — Find something to sign up for".

- **Top:** the next featured event (`pickFeatured(…)[0]`, same rule as Home's Featured row) as a big picture card with Sign up / You're in / See details. No featured event → a plain "Events" title.
- **You're going** tickets (if any) → **Sign up now** poster cards (unchanged).
- **Church calendar** = `MonthCalendar` (`congregation/components/month-calendar.tsx`) from pure `congregation/month-cal.ts` `planMonth` (reuses `calendar/layout.ts` `layoutWeek`): Sunday-first month grid, every timed event as a coloured chip with name + time ("· sign up" when it takes sign-ups), all-day / multi-day events as bars across the week, today's date in coral. Nothing hidden behind "+N more" — busy days just get taller. Tap an event to open it. ‹ › and Today flip months via `?month=YYYY-MM` (months before this one aren't offered). Edge to edge on phones. "Add to my calendar" kept.
- Only Public events show (same `listPublicEvents` as before) — Private events in the leader share graphic never appear here.
- Removed the old `church-calendar.tsx` (Week strip / Month dots) and `event-days.ts`. No schema change, no new permissions. Tests: `month-cal.test.ts`.

## § 162 — Production section: Lighting + Presentation

The pastor asked to bring Present back into the leader app, renamed **Production**, split into two halves: the lighting program and the presentation software. Their lights run from a **USB DMX box on the Sunday computer**.

- `PRESENT_IN_LEADER_APP = true`; the section is now **Production** (`/production`, side menu / Home tiles / Browse; `/slides` pages count as Production). The Settings access area reads "Production (lighting + slides)" — same `present` grant, same perms.
- **`/production`** = two halves: **Lighting** (lights + looks count, look chips, Open lighting console, Set up lights) and **Presentation** (next service: Run slides / Edit slides, Quick show, everything else → `/slides`, now titled "Presentation").
- **Lighting console** `/production/lighting` (`present.view`): connect the DMX box (Web Serial in Chrome / Edge; Enttec DMX USB Pro or Open DMX-style FTDI cable, chosen and remembered per computer; reconnects by itself next visit), Master, Blackout (B), look buttons (tap = fade over the look's seconds, keys 1–9, Shift = instant), a slider + quick colours + any-colour picker per light, All on / All off. Live levels kept on that computer so a reload doesn't drop the lights. Safari / iPad = preview only (set up and save looks).
- **Looks** (`present.edit`): Save what's showing as a new look, Update the current look, rename / fade seconds / button colour / move / delete.
- **Set up lights** `/production/lighting/setup` (`present.edit`): name, kind (dimmer; RGB; RGBW; dimmer+RGB; dimmer+RGBW), DMX address, group; "How many" adds several at the next free addresses; clashing / past-512 channels are flagged and refused; audited `lighting.fixtures_saved`.
- Data: `present_settings.lighting` JSON (fixtures + looks; each save replaces only its half). Pure `present/lighting.ts` (channel values, white from shared colour, 512-channel frame, cross-fades, Pro / Open packets, patch checks); browser `components/dmx.ts`; server `lighting-db.ts` + `lighting-actions.ts`. No new permissions.
- Next (not built): fire a look from a slide / service item, so the lights follow the slides.

## § 163 — HC Lights: the church's own easy lighting program

The pastor finds the old lighting program crowded (pan/tilt wheels, rows of panels and buttons) and asked for a separate, simple lighting site where the **room is the main screen**: tap a light, set its colour / fade / strobe; plans on the left; moving lights you **grab and drag** to where you want them to shine (back wall, side walls, ceiling, floor). Mock-ups 4 (room layout) and 5 (aim picture) were approved first.

- **`/lights`** (own full-screen dark layout, no leader menus; `present.view` runs, `present.edit` sets up — same as Production). Opened from **Open HC Lights** on `/production`; the old console stays as **Simple console**. Uses the same DMX box connection (`components/dmx.ts`) and the same live levels on that computer (`hc-lighting-live`), so the two never fight.
- **Room picture** (`components/lights/room-map.tsx`): the stage from the seats, every light in its spot (screen, side poles, front truss, floor row, strip bars, drums, house). Lights glow in their live colour; moving lights draw a beam toward where they point. **Group chips** above (Everything, Top movers, Side trusses, Floor pars, …) pick a whole group; tap one light to pick just it; Esc lets go.
- **Light card** (right): colours, Brightness, a move — **Solid / Fade / Pulse / Strobe / Chase** — with Speed (chase runs one light at a time along the group), Turn off. Picking a colour or move on a light that's off turns it on.
- **Aim picture** (`components/lights/aim-pad.tsx`) for moving lights: the room unfolded from the inside (back wall + screen in the middle, ceiling above, side walls, stage and crowd below). Drag a dot — or tap anywhere — and the lights follow live. With several picked: **Together** (keep their spacing), **Fan out** (spread evenly around your finger), **Mirror** (the other side of the stage mirrors). **Saved spots** (e.g. "Back wall") put every mover back with one tap; editors + Save spot / Remove spots. Unaimed movers start straight out from where they hang. The mapping to pan/tilt is a safe straight line until each mover is "taught the room" (next step), so dots are close, not exact.
- **Bottom row:** Blackout (B; movers hold their aim and haze keeps running so nothing swings round), looks as big buttons (tap = fade, keys 1–9, Shift = instant), **Haze** and **House** sliders always there, and **GO** (Space) with "Next: <look>". Top bar: connect + box kind, Master, Save look, Edit layout, Setup, back to the leader app.
- **Plans on the left:** the next six services; pick one to see its order of service (`getLightPlanItems`, `present.view`). Song scenes come with the plan Lights tab (next).
- **Edit layout** (`present.edit`): drag lights where they hang; lights not on the picture yet sit in a tray (tap one, tap the picture) or **Use Heart City spots** to place them by name; Save / Cancel. **Start with the Heart City room** (empty setup) adds the room's 41 lights at free addresses — names and spots from the old program, models and addresses to be checked in Set up lights.
- **Model** (pure `present/lighting.ts`): new kinds **Moving light** (Pan, Tilt, Dimmer, R, G, B — placeholder until real profiles) and **Haze** (one channel, ignores master/blackout); `Fixture.x/y`; `Level` gains `fx` / `sp` / `ax` / `ay`; `effectFactor`, `liveLevels`, `anyMoving`, `moveAims`, `aimOf`, `aimToPanTilt`, `heartCityRoom` / `starterFixtures`; lights that are off send 0 on every channel. Spots live in `present_settings.lighting.spots` (`_saveLightSpots`, `present.edit`, cleaned against current lights; every save keeps the other parts). No schema change, no new permissions.
- Tests: `lighting.test.ts` (moves, chase, aim modes, pan/tilt, blackout holds aim, haze, spots, starter room has no clashes) and `lighting.integration.test.ts` (spots saved/kept, viewers can't save, members can't read plan order).
- Next: real fixture models + addresses from the old program's Design mode; "teach me the room" (point each mover at 4 corners once); the plan **Lights** tab (a scene per song, match the slide background, copy from last time); Claude connector tools for lights.
