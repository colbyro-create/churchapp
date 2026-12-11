# Heart City Church Platform — Project Roadmap

Church management platform for **Heart City Church (Angleton, TX)**. One church, one location. Modeled on how Planning Center works, but simpler, faster and our own — our name, our logo, our icons. We never copy another product's artwork.

**Two apps, one shared backend and database:**

1. **Leader app** (staff and volunteers): the full management tools.
2. **Congregation app** (members): my profile and family, events and registrations, groups, my schedule, and later giving.

Both are responsive web apps that install on phones (PWA). Mobile-first.

The detailed build plan for the current phase is in [docs/07-heart-city-phase1-plan.md](./docs/07-heart-city-phase1-plan.md).

---

## Decisions already made

| Decision | Choice |
|---|---|
| Database, sign-in, photo storage | **Supabase** (Postgres, Auth, Storage, Row Level Security). Replaces Neon, Clerk and Cloudflare R2. |
| Database code | **Keep Prisma** and the existing permission helper (`requirePermission`) and its tests. |
| Existing service-planning screens | **Kept**, and moved under **Browse → Services**. |
| Domain | **heartcitychurch.net** (website + staff email already live there). Website on WordPress; DNS at GoDaddy. Apps at `leaders.heartcitychurch.net` and `my.heartcitychurch.net`. App email from `info@heartcitychurch.net`. |
| Current system | **Planning Center Online** — people come across via CSV import. |
| Membership statuses | Visitor, Member, Serve Team. |
| Member privacy | Members see **only their own information and household**. No member directory. |
| Children | People **18 and under** get extra protection: only admins and staff see their records. |
| Event approvals | Anyone with admin (manage-level) access to Calendar/Events. |
| Supabase plan | Free while building; Pro (~$25/month) before real data is imported. |
| Locations | **One location.** Campus data stays in the database (one campus row) but every campus picker is hidden. |
| Hosting / email | Vercel; Resend for email. |
| Brand | Heart-and-"HC" logo. Colors: **teal `#0197B2`**, black, white. Logo files are in `public/brand/` (see [docs/07 § Brand](./docs/07-heart-city-phase1-plan.md#brand)). |
| Code changes | GitHub pull requests only. Nothing is pushed straight to `main`. |

---

## Status at a glance

| Area | Status |
|---|---|
| Services: plans, order of service, team assignments, member responses | ✅ Built (earlier MVP). Moves under Browse → Services. |
| Admin: users, roles, audit log viewer | ✅ Built (earlier MVP). Will be folded into Account settings. |
| **Phase 1A — People** | 🔜 Building now |
| **Phase 1B — Calendar + Registrations** | 🔜 Building now |
| Everything in "Later phases" below | ⏸️ Not built yet. Database is designed so these slot in without a rewrite. Shown as **"Coming soon"** tiles on Browse. |

---

## Phase 1 — building now

### 1A People
- Sign in with email/password or a magic link. Admin and staff accounts are invite-only.
- Profiles: name, photo, email, phone, address, birthday, anniversary, membership status, join date, tags, custom fields, and leader-only private notes.
- Households/families with roles (adult, child, etc.). Members can update their own family.
- Lists and filters, saved searches, bulk tagging, CSV import/export (admin only).
- Roles: **admin, staff, leader, volunteer, member**, with per-module permissions.
- Admin stats: headcounts, new people, status and age breakdowns, missing-info reports.
- Home dashboard cards: upcoming birthdays and anniversaries, new profiles, my schedule, workflow cards (placeholder), plans forecast (placeholder).

### 1B Calendar + Registrations
- Google-Calendar feel: month/week/day/agenda views, click-to-create, drag-to-move, color-coded calendars, recurring events.
- Rooms and resources with conflict warnings; event approval flow.
- Registration built into event creation: capacity, waitlist, deadlines, custom questions, per-person or per-family signups, confirmation emails.
- Optional cost field is **shown but no payments are processed** yet.
- Registrants link to people and households.
- Sharing: branded social-media images (square + story sizes), public link, iCal feed.

### Design direction
- **Leader app:** floating centered pill nav — Home, Tasks, Notifications, Browse, Search (bottom tab bar on phones). Page title with icon top-left; initials avatar with "…" menu top-right.
- **Home = "My Dashboard":** responsive 3-column grid of rounded cards (colored icon, title, content, "View more" link, "Updated [time]" footer, friendly empty states).
- **Browse:** 3×3 grid of large tiles with colored rounded-square icons — Calendar, Check-Ins, Giving, Groups, People, Publishing, Registrations, Services, Account settings. Unbuilt modules say "Coming soon."
- Dark theme by default with a light-mode toggle, soft rounded corners, initials avatars when there's no photo.
- **Congregation app:** same visual language, simpler. Bottom tabs: Home, Events, Family, Groups, Profile (Give later).

---

## Later phases — do NOT build yet

The database keeps **one shared people/household table that every module references**. Each module below adds its own tables pointing at `people` and `households`; none of them gets a separate copy of people.

### Workflows & forms (People)
- Step-by-step follow-up workflows (new guest, prayer follow-up, volunteer onboarding).
- Custom forms.
- Engagement dashboard.
- Mass email and text from lists.
- Prayer requests.

### Groups
- Group types, memberships and leaders.
- Meeting events and attendance.
- Announcements and group chat.
- Join-request forms.
- Semester/season scheduling (6- or 8-week sessions).
- Leader permissions.

### Services (extends what's already built)
- Service types and weekly plans.
- Plan items (songs, sermon, announcements, media).
- Song library with keys, arrangements and CCLI info.
- Teams and positions; volunteer scheduling with accept/decline.
- Blockout dates and balanced-scheduling warnings.
- Rehearsal times, templates, plan matrix view, printable run sheets, reminders.

### Check-Ins
- Kiosk/tablet stations; locations and rooms.
- Security-code matching of parent and child; label printing.
- Allergy and medical alerts (extra-protected data).
- Pre-check-in from the congregation app; volunteer check-in.
- Attendance history, headcounts and reports.

### Giving (Planning Center Giving — changed from Overflow, pastor Dec 10 2026)
- Give button opens the Church Center giving page (`heartcitytx.churchcenter.com/giving`).
- Show each person's gifts, recurring gifts and year-end statements via the Planning Center Giving API (key in Vercel; match donors by `pco_id`).
- **Never store card data.** The giving form stays on Planning Center's side.

### Publishing
- Sermon/media library — **started**: latest sermons from the church's YouTube channel in the Media tab (docs/07 § 34). Full archive needs a YouTube API key.
- Custom pages.
- Announcements feed in the congregation app.
- Push notifications.

### Later still
- Background-check integration.
- Music stand / chord charts.
- Text-message credits.
- Resource and facility reports.

---

## Build order after Phase 1 (from research on 11 church apps, Dec 9 2026)

Comes from the pastor, based on a comparison of Planning Center, Subsplash, Pushpay, Tithely, Breeze, Rock RMS and others. Work through it **after** the docs/07 steps. Ship one PR with tests per step, and respect existing roles on every screen. Earlier decisions still win where they conflict. **No member directory** (pastor confirmed Dec 9, 2026): the Directory tab and directory privacy were dropped from this list.

1. **Finish access:** invite-only staff accounts (done), staff two-step (built, turned on last).
2. **Profiles and households:** photo, contact details, birthday, anniversary, custom fields, timeline (attendance, serving, groups, giving), private notes by role, duplicate merge (✅ docs/07 § 46), CSV import of the Planning Center People export, members edit their own profile.
3. **Smart lists:** rule-based and auto-refreshing, plus email/text to lists with templates and history.
4. **Forms and workflows:** connect card, prayer, always-open baptism and serve-interest forms feeding workflows. Automatic steps: email, text, field update, task. Starter 6-week guest workflow; birthday and anniversary emails.
5. **Volunteer scheduling:** blockouts, accept/decline by phone, reminders, pick-your-replacement, gap alerts, signup sheets, multi-week matrix. Part 1 ✅ (Dec 10 2026, docs/07 § 47): teams + rosters, blockouts, warnings, scheduled / 2-day reminder / decline alerts, teammates. Part 2 ✅ (docs/07 § 48): per-team "can't serve" setting (leaders / pick a replacement / open to the team / ask automatically), sign-up sheets, several-weeks matrix.
   - **Members app Home redesign + prayer requests ✅** (Dec 11 2026, docs/07 § 49): follows the phone's light/dark setting, new Home (Watch / Invite / Prayer, latest message, events, past sermons), bottom bar Home · Groups · Serving · Giving, prayer requests to staff.
   - **Members Home round 3 ✅** (Dec 11 2026, docs/07 § 50): Invite page + QR invite card, Check-in placeholder, Connect card / merch / facility rental bubbles, Join button for the prayer group, HC mark + glass tab bar.
   - **Prayer partners ✅** (Dec 11 2026, docs/07 § 51): Prayer requests access for chosen leaders/volunteers.
   - **Facility requests ✅** (Dec 11 2026, docs/07 § 52): public building-use form; approval puts it on the calendar (private or public).
6. **Calendar and events:** rooms and resources with conflict checks; registration with capacity, waitlist, add-ons, codes and questions; Overflow or Stripe checkout with Apple/Google Pay; social share image; public feed.
7. **Groups:** ✅ types, finder, join per group (open / ask / closed), leaders, roster, pictures (Dec 10 2026, docs/07 § 37). Settings + tabs (§ 38) and events with RSVP, reminders and attendance report (§ 39) ✅. Resources (§ 41) and group chat (§ 42) ✅, with app notifications (§ 43) ✅, automations (§ 44) ✅, QR code join (§ 45) ✅. Groups complete.
8. **Congregation app:** Give, Events, Groups, My Schedule, Sermons, Profile (no Directory); phone login; push notifications.
9. **Giving:** Planning Center Giving (changed from Overflow, Dec 10 2026). Give link live; gift history and statements via the Planning Center Giving API.
10. **Kids check-in:** pre-check-in with QR, kiosk, tags with allergies and pickup codes, live rosters.
11. **Dashboards:** guests, attendance, open spots, group health, giving, CSV export.
12. **Later:** milestones, background checks, sermon notes, AI search.

**Skip:** accounting, multi-campus, TV apps, Bible, song library, member directory.

## Security (applies to every phase — non-negotiable)

- Row Level Security on every table; least-privilege roles.
- Audit log for **views and changes** of sensitive data.
- Two-step verification for staff.
- Rate-limited logins.
- No secrets in code.
- Validate all input.
- Children's data (and later medical/allergy notes) gets extra protection.
- Automated permission tests for every new action.
