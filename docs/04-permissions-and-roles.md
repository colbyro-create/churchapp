# 04 — Permissions and Roles

## Goals

Permissions in this app are **authoritative at the server**. The client decides what to *show*; the server decides what to *allow*. Both matter, but only the server guarantees anything.

Design goals, in priority order:

1. **Simple enough to implement in MVP** with 3 roles and a small permission list.
2. **Expressive enough to grow** to per-campus, per-ministry scoping without a schema rewrite.
3. **Centralized**: a single helper (`requirePermission`) is the chokepoint. Avoid sprinkling `if (user.role === 'admin')` across the codebase.
4. **Enforced at the data-access layer**, not just at route handlers or UI.

## Identity model — Clerk as identity provider only

The app uses Clerk for **authentication only**. Everything else lives locally.

### What Clerk owns
- Sign-up, sign-in, password reset, MFA, session management.
- The canonical user ID (`clerk_id`).
- Basic profile fields Clerk captures (email, name, profile image URL).

### What the app owns
- The `users` table: the app's local mirror, keyed by `clerk_id` (unique).
- Roles, permissions, campus/ministry assignments.
- All profile fields beyond Clerk's basics (phone, birthdate, household, etc. — these live on `Person`, not `User`).

### Sync mechanism
- **Clerk webhook** → `POST /api/webhooks/clerk`.
  - On `user.created`: insert row into `users` table.
  - On `user.updated`: update mirrored fields (email, name).
  - On `user.deleted`: mark row deleted (soft delete) + revoke sessions.
- **Never call `clerkClient.users.getUser()` in application code** to fetch role/permission data. That data is local. Calling Clerk on every request for authorization data is slow, pointless, and couples our authorization layer to Clerk's uptime.

### The only Clerk calls in normal request flow
- `auth()` from `@clerk/nextjs/server` to resolve the current `clerk_id` from the session cookie.
- `getCurrentUser()` (app helper) takes that `clerk_id`, queries the local `users` table, and returns the app's user object (with role, campus, etc.).

See [03-architecture.md](./03-architecture.md) for the dev-mode stub (`getCurrentUser` returns a seeded dev user when Clerk env vars are absent).

## MVP roles

**Only three roles are implemented in MVP.** Adding more roles is a data change, not a schema change — see *Extensibility* below.

| Role | Intent | Can do (summary) |
|---|---|---|
| `admin` | Full access. Senior staff. | Everything. |
| `planner` | Service planner / worship pastor. | Create/edit services, build order of service, assign people. Cannot delete people or change roles. |
| `member` | Regular attender with a login. | Read-only access to plans they're assigned to. Edit their own profile and assignment responses. |

Two more roles are **deliberately deferred**:
- `staff` — non-planner staff with broader read access than members. Not needed for MVP.
- `ministry_leader` — scoped leader over one or more ministries. Requires per-ministry scoping, which we don't need in MVP.
- `volunteer` — effectively absorbed into `member` for MVP.

Adding any of these later is additive: add the enum value (or migrate `role` to a lookup table, see *Extensibility*), add matrix rows, ship.

## Permission matrix (MVP)

Permissions are named `<resource>.<action>`. The helper signature is `requirePermission(user, permission, resource?)`.

Legend: ✅ allowed, ❌ denied, 🔒 allowed only if the `resource` condition holds.

> **Heart City Step 3 (Dec 2026):** six roles. `src/lib/auth/permissions.ts` + `permissions.test.ts` are the source of truth; this table mirrors them.
> 🔒 = allowed only when the resource condition holds. **G:x** = allowed with a module grant of at least level *x* (view < edit < manage) from the `module_grants` table, set in Account settings → Users & roles. Volunteers' grants are capped at view.

| Permission | admin | staff | planner (legacy) | leader | volunteer | member | Notes |
|---|:---:|:---:|:---:|:---:|:---:|:---:|---|
| `people.read` | ✅ | ✅ | ✅ | 🔒 / G:people view / G:services edit | 🔒 / G:people view | 🔒 | 🔒 = self + own household. Without a resource (the directory) only ✅/grant holders pass. |
| `people.read_minors` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | People 18 and under outside your own household. Everyone else gets "not found". |
| `people.create` | ✅ | ✅ | ✅ | G:people edit | ❌ | ❌ | |
| `people.update` | ✅ | ✅ | ✅ | 🔒 / G:people edit | 🔒 | 🔒 | 🔒 = their own Person record. |
| `people.delete` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | Soft delete. |
| `people.import` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Planning Center CSV import. Can add children, so only roles that can see children. |
| `people.export` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | CSV export. Children only when the admin ticks the box (logged). Never notes, photos or medical info. |
| `people.stats` | ✅ | ✅ | ✅ | G:people view | ❌ | ❌ | People stats page + "Church at a glance" card. Children counted only with `people.read_minors`. |
| `tags.read` | ✅ | ✅ | ✅ | G:people view | G:people view | ❌ | See tags, filter by tag. Never shown to members. |
| `tags.apply` | ✅ | ✅ | ✅ | G:people edit | ❌ | ❌ | Add/remove tags on people (one or in bulk). Children skipped unless `people.read_minors`. |
| `tags.manage` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Create, rename, archive tags. |
| `lists.read` | ✅ | ✅ | ✅ | G:people view | G:people view | ❌ | Open saved lists (results use the normal People visibility). |
| `lists.manage` | ✅ | ✅ | ✅ | G:people edit | ❌ | ❌ | Make lists; change/delete your own. |
| `lists.manage_any` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Change/delete anyone's list. |
| `fields.manage` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Define custom profile fields. Answers follow profile access: People editors set all fields; the person (and parents for a child) see and set only member-editable fields; directory viewers see all fields. |
| `household.read` | ✅ | ✅ | ✅ | 🔒 / G:people view | 🔒 | 🔒 | 🔒 = own household. |
| `household.manage` | ✅ | ✅ | ✅ | G:people edit | ❌ | ❌ | |
| `household.family_edit` | ✅ | ✅ | ✅ | 🔒 | 🔒 | 🔒 | 🔒 = a grown-up (head, spouse, adult) of that household. Lets parents update their **children's** personal details and add a child. Not: removing people, roles, status. |
| `notes.staff` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Read + write private notes marked "Staff only". |
| `notes.leaders` | ✅ | ✅ | ❌ | G:people manage | ❌ | ❌ | Read + write notes marked "Staff + leaders". Never on your own profile; children need `people.read_minors`. Every view is audit-logged. |
| `notes.delete_any` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | Authors can always remove their own note while they still have access. |
| `campus.read` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | |
| `campus.manage` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | |
| `event.read` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | |
| `event.create` / `event.update` | ✅ | ✅ | ✅ | G:calendar edit | ❌ | ❌ | Also covers moving an event by dragging (`moveEventAction`), editing a repeating series, and booking rooms (with "book anyway" on a clash). On a calendar that needs approval, changes by non-approvers go back to pending. |
| `event.delete` | ✅ | ✅ | ❌ | G:calendar manage | ❌ | ❌ | For a repeating event: this one, this and following, or all. |
| `calendar.view` | ✅ | ✅ | ✅ | G:calendar view | G:calendar view | ❌ | Open `/calendar`, list events, download share images. Members get the congregation app later. |
| `calendar.manage` | ✅ | ✅ | ❌ | G:calendar manage | ❌ | ❌ | Add, rename, recolor, archive calendars; add, edit, archive rooms & equipment. |
| `calendar.require_approval` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | Choose which calendars need approval (docs/07 decision 8). Turning it off approves anything waiting. |
| `event.approve` | ✅ | ✅ | ❌ | G:calendar manage | ❌ | ❌ | Approve / turn down pending events (whole series at once); see the Approvals queue. Their own events on approval calendars skip the wait. |
| `calendar.publish` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Make a calendar public (public event page + feed) or private again. Public pages themselves need no sign-in and show only approved, not-hidden events. |
| `registration.view` | ✅ | ✅ | ❌ | G:registrations view | G:registrations view | ❌ | See every sign-up (incl. closed / pending) and the roster. Children show as "Child (hidden)" without `people.read_minors`. |
| `registration.edit` | ✅ | ✅ | ❌ | G:registrations edit | ❌ | ❌ | See roster answers; add people (children need `people.read_minors`), cancel anyone, "Let in" past capacity. |
| `registration.manage` | ✅ | ✅ | ❌ | G:registrations manage | ❌ | ❌ | Turn sign-ups on/off for a calendar event, settings (spots, waitlist, family mode, cost, window), questions. |
| `registration.payments` | ✅ | ✅ | ❌ | G:registrations edit | ❌ | ❌ | Record payments and refunds by hand, void them, apply discounts, give scholarships, read scholarship requests (docs/07 § 57). |
| `registration.signup` | 🔒 | 🔒 | 🔒 | 🔒 | 🔒 | 🔒 | 🔒 = yourself plus people in a household where you're a grown-up (head, spouse, adult). Needs a linked person record. Also covers cancelling them. |
| `group.view` | ✅ | ✅ | ❌ | G:groups view | G:groups view | ❌ | See every group in the leader app (`/groups`), hidden ones too. |
| `group.edit` | ✅ | ✅ | ❌ | G:groups edit | ❌ | ❌ | Change any group's details and picture; add people; make/unmake leaders. Adding a child needs `people.read_minors`. |
| `group.manage` | ✅ | ✅ | ❌ | G:groups manage | ❌ | ❌ | Create / delete groups; group types; group tags (Groups → Tags). `group.edit` puts tags on a group and sets event defaults. Group events (docs/07 § 39) use `group.lead` (plan, attendance) and `group.join` (RSVP) — no new perms. Group event connections (§ 112): calendar = `group.lead` + `event.create`/`event.delete`; registration = `registration.manage`; check-in = `attendance.manage` (both + can see the group); RSVP from a share link = `group.join` on a Public / Link only group; guests have no account. Group resources (§ 41): `group.lead` adds/changes/removes; group insiders see "Everyone" items, `group.lead` sees "Leaders only". |
| `group.lead` | ✅ | ✅ | 🔒 | 🔒 / G:groups edit | 🔒 | 🔒 | 🔒 = a leader of this group. Approve/decline join requests, remove members, change how it meets and who can join (members app). |
| `group.roster` | ✅ | ✅ | 🔒 | 🔒 / G:groups view | 🔒 / G:groups view | 🔒 | 🔒 = an active member of this group. See names, phone and email. Children (18 and under) still show only to admins/staff and their own family. |
| `group.join` | 🔒 | 🔒 | 🔒 | 🔒 | 🔒 | 🔒 | 🔒 = yourself plus people in a household where you're a grown-up (same rule as `registration.signup`). Also covers leaving. |
| `group.chat_oversee` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Read any group's chat (audited `group.chat_viewed`) and remove any message; resolve reports. Group chat itself (docs/07 § 42) is open to the group's own members/leaders and parents of members — no grant needed. |
| `notifications.subscribe` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Turn app notifications on/off for your own devices; mute a chat you can read (docs/07 § 43). |
| `account.welcome` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Finish or skip your own first-time welcome steps in the members app (docs/07 § 104). |
| `assistant.connect` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Connect Claude to the leader app; Claude then acts with this account's own permissions, never sees children or medical notes (docs/07 § 105). |
| `notifications.setup` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | Make the church's notification keys (shown once, never stored; audited `notifications.keys_made`). |
| `people.create_self` | own* | own* | own* | own* | own* | own* | *Only while your account has no church record: make your own Visitor record (QR join, docs/07 § 45). Audited `person.self_created`. |
| `people.merge` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Find duplicate records and merge two into one; mark pairs "not the same person". Audited `person.merged`. |
| `team.manage` | ✅ | ✅ | ❌ | G:services manage | ❌ | ❌ | Add, rename, archive and restore serve teams and positions (docs/07 § 47). Rosters use `serviceplan.assign`. Archiving is audited. Team leaders (leads*) may also add, rename and archive positions and change settings and look of **their own** team (docs/07 § 95); creating/archiving teams, adding leaders and the "edits plans" switch stay with this permission. |
| `servicetype.manage` | ✅ | ✅ | ❌ | G:services manage | ❌ | ❌ | Add, rename, archive service types (Sunday Service, VBS…) (docs/07 § 59). Also picks which teams serve at each type (docs/07 § 60, audited `servicetype.teams_changed`). Templates use `serviceplan.update`; how often people serve, the matrix, "Fill open spots" and the Services Overview's Remind (docs/07 § 93) use `serviceplan.assign`. |
| `blockout.edit` | ✅ | ✅ | 🔒 | 🔒 | 🔒 | 🔒 | 🔒 = their own dates they can't serve (docs/07 § 47). |
| `prayer.submit` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Send a prayer request from the members app and see your own (docs/07 § 49). Limited to 5 an hour. |
| `prayer.manage` | ✅ | ✅ | ❌ | grant | grant | ❌ | Archive / restore prayer requests (docs/07 § 49). Leaders/volunteers with **Prayer: Manage** (docs/07 § 51). |
| `home.manage` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | Set the members app Home Sunday photo / silent video (docs/07 § 90). |
| `pages.manage` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Write News & pages for the members app (docs/07 § 110). |
| `views.read` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | See members app page views (docs/07 § 110). |
| `present.view` | ✅ | ✅ | G:present view | G:present view | G:present view | ❌ | Open Heart City Present and see slides (docs/07 § 125). |
| `present.edit` | ✅ | ✅ | G:present edit | G:present edit | G:present edit | ❌ | Songs, slides, backdrops (docs/07 § 125). |
| `prayer.read` | ✅ | ✅ | ❌ | grant | grant | ❌ | Read prayer requests and mark them prayed for: staff + **prayer partners** (leader/volunteer with any Prayer grant, docs/07 § 51). Opening the list is audited (`prayer.viewed`, at most every 30 min). Partners also get the new-request alert. |
| `facility.review` | ✅ | ✅ | ❌ | grant | ❌ | ❌ | Read, approve (adds it to the calendar) and decline facility requests — same people as `event.approve` (leaders with Calendar: Manage). The public form at `/rent` needs no sign-in (docs/07 § 52). |
| `assignment.claim` | own* | own* | own* | own* | own* | own* | *Anyone with a church record: take an open spot on a position they're on the roster for, when the team allows it (sign-up sheets / open to the team), adults only, on a free day (docs/07 § 48). Audited `serviceplan.assignment_claimed`. |
| `serve.self` | own* | own* | own* | own* | own* | own* | *Anyone with a church record, for themselves only: ask to join a serve team position (adults only; a scheduler with `serviceplan.assign` approves or declines) and set how often they want to serve (docs/07 § 61). |
| `team.lead` | ✅ | ✅ | ✅ | G:services edit or leads* | leads* | leads* | *A leader of that serve team (`team_leaders`): schedule that team from the members app — only people on the position's roster, adults only; children's spots are staff-only (docs/07 § 63). Volunteer grants don't count. |
| `forms.manage` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Make, change, open/close and delete forms and their questions at `/people/forms` (docs/07 § 64). Audited `form.created` / `form.deleted`. Filling a form in needs no permission: anyone while it's open (signed-in people only when the form says so). |
| `forms.submissions` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Read form responses, mark them reviewed, delete them; get new-response alerts (name only). Opening one is audited (`form.submission_viewed`); deleting is audited (`form.submission_deleted`). |
| `workflow.manage` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Make, change and delete follow-up workflows and their steps (tasks + automatic emails) at `/people/workflows` (docs/07 § 65). Audited `workflow.created` / `workflow.deleted`. |
| `workflow.work` | ✅ | ✅ | ❌ | G:people edit | ❌ | ❌ | Work workflow cards: add people, mark steps done, move, assign, add notes, remove (audited `workflow.card_removed`), restore; the Tasks tab. Children's cards only with `people.read_minors` (admin + staff), and only admins/staff can be given one. Volunteer grants don't count. |
| `email.send` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Email everyone on a saved list at `/people/email` (docs/07 § 67). Also needs `lists.read`. Adults with an email who haven't turned church emails off; children never. 3 per person per hour, ≤ 2,000 addresses. Audited `email.list_sent`. |
| `email.greetings` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | Turn on and write the automatic birthday / anniversary emails (docs/07 § 67). Audited `email.greeting_changed`. The "stop these emails" page needs no permission: its long random link is the key. |
| `attendance.view` | ✅ | ✅ | ❌ | Check-ins grant (view+) | Check-ins grant (view+) | ❌ | See attendance numbers, charts, the Check-ins event list and CSV downloads (docs/07 § 68). Ushers who only count don't get this. |
| `attendance.count` | ✅ | ✅ | scoped | Check-ins edit, or scoped | scoped | scoped | Enter headcounts. Scoped = on one of that event's counting teams (roster or team leader), e.g. Ushers. A volunteer's grant never counts. Counting-team members only count services set up for check-ins (a plan with check-ins on, or a calendar date) — never a date typed in by hand; that needs the unscoped ✅ (admin, staff, Check-ins edit). docs/07 § 71. Turning check-ins on/off for a plan is `serviceplan.update`. |
| `attendance.manage` | ✅ | ✅ | ❌ | Check-ins manage | ❌ | ❌ | Add check-in events, headcount groups and counting teams; archive; remove a date's numbers (audited `attendance.session_deleted`). |
| `checkin.run` | ✅ | ✅ | ❌ | Check-ins edit | Check-ins edit | ❌ | Run a kids check-in station (`/station`): find a family by phone/last name, check children in/out, print tags, room lists, add a first-time family (Visitor records, audited `checkin.family_added`). Shows only the searched family; room lists are first name + last initial. |
| `checkin.precheck` | scoped | scoped | scoped | scoped | scoped | scoped | Pre-check your own children for an upcoming service from the members app (`/my/check-in`). Scoped to grown-ups (head / spouse / adult, 18+) in the child's household. Pre-checked children are pending — not counted, no tags, no pick-up — until the kids desk confirms them. |
| `medical.read` | ✓ | ✓ | scoped | scoped | scoped | scoped | See a person's allergies + medical notes (docs/07 § 73). Scoped to grown-ups in their household. Check-in volunteers never get this — they only see notes for the child they're checking in, on the station and on the printed tag. Staff views are audited (`medical.viewed`, at most once per person per 30 min). |
| `medical.edit` | ✓ | ✓ | scoped | scoped | scoped | scoped | Add or change allergies + medical notes. Same scope as `medical.read`; every change audited (`medical.updated`, no note text in the log). |
| `serviceplan.read` | ✅ | ✅ | ✅ | 🔒 / G:services view / leads a team | 🔒 / G:services view / leads a team | 🔒 / leads a team | 🔒 = plans they're assigned to. Serve team leaders read every plan (docs/07 § 95). |
| `serviceplan.create` / `update` / `assign` | ✅ | ✅ | ✅ | G:services edit | ❌ | ❌ | |
| `serviceplan.edit_order` | ✅ | ✅ | ✅ | G:services edit or edits* | edits* | edits* | *Leads a team marked "Team leaders can edit the order of service" (`ministries.edits_plans`, e.g. Worship): add, change, reorder, remove items (docs/07 § 95). |
| `serviceplan.delete` | ✅ | ✅ | ❌ | G:services manage | ❌ | ❌ | |

> **Hand-set Services access (docs/07 § 96):** an admin can set any non-admin account to *No Services access*, *Team member only* or *All of Services* (`users.services_access`). It replaces the role's rules for the Services permissions above (`serviceplan.*`, `assignment.respond/claim`, `blockout.edit`, `serve.self`, `team.manage/lead`, `servicetype.manage`); *Automatic* (default) leaves the table as is.
| `assignment.respond` | ✅ | 🔒 / G:services edit | ✅ | 🔒 / G:services edit | 🔒 | 🔒 | 🔒 = their own assignment. |
| `user.role_change` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | Also gates editing module grants. Audit-logged (`user.role_changed`, `user.grants_changed`). |
| `user.invite` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | Invite someone by email into admin/staff/leader/volunteer. Audit-logged (`user.invited`, `user.invite_revoked`, `user.invite_accepted`). |
| `audit.read` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | |
| `account.password_change` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Self-service. Heart City Step 1. |
| `account.two_step` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Self-service: set up / enter your own authenticator code. **Required** for admin + staff (enforced in `getCurrentUser()`). |
| `dashboard.leader_cards` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | Leader Home cards. Each card also needs read access to its data (`people.read` / `serviceplan.read`). |

### Enforcement rules

1. **Every server action calls `requirePermission` at entry.** Non-negotiable.
2. **Every query that returns data visible to the user calls `requirePermission` at entry.** Server components are not exempt — a server component is still a server entry point.
3. **For resource-scoped permissions** (🔒 rows), the resource is passed as the third argument and the helper evaluates the condition.
4. **UI should ask `can(user, permission, resource)` to decide whether to render** controls. `can` is a pure predicate version of `requirePermission` — same logic, no throw. Hiding a button you can't use is a UX courtesy; it is *not* a security boundary.

## The `requirePermission` helper

Minimal sketch (real implementation lives in `src/lib/auth/permissions.ts`):

```ts
// Types
type Permission =
  | 'people.read' | 'people.create' | 'people.update' | 'people.delete'
  | 'household.read' | 'household.manage' | 'household.family_edit'
  | 'notes.staff' | 'notes.leaders' | 'notes.delete_any'
  | 'campus.read' | 'campus.manage'
  | 'event.read' | 'event.create' | 'event.update' | 'event.delete'
  | 'serviceplan.read' | 'serviceplan.create' | 'serviceplan.update'
  | 'serviceplan.delete' | 'serviceplan.assign'
  | 'assignment.respond'
  | 'user.role_change'
  | 'audit.read';

type AppUser = { id: string; role: 'admin' | 'planner' | 'member'; campusId: string | null; personId: string | null };

// Pure predicate — for UI and for the throwing wrapper
export function can(user: AppUser, permission: Permission, resource?: unknown): boolean { /* matrix + resource checks */ }

// Throwing wrapper — for server actions and server queries
export function requirePermission(user: AppUser, permission: Permission, resource?: unknown): void {
  if (!can(user, permission, resource)) {
    throw new ForbiddenError(permission);
  }
}
```

The matrix itself is a table of `(role, permission) → boolean | (user, resource) => boolean`. Resource-conditional permissions reference a small set of named predicates (`isOwnPerson`, `isAssignedToPlan`, `isOwnAssignment`, etc.) so they can be reviewed in one place.

### Why a matrix, not a decorator / policy-class-per-entity

- A flat matrix is **readable**: you can review the whole authorization model in one file.
- Matrix entries are **easy to test** (one parametrized test covers all rows).
- Decorators and policy classes (Rails/CASL-style) are worth it at ~30+ permissions across 10+ resource types. MVP has ~20 permissions across 6 resources.
- If the matrix ever gets unwieldy, **migrating matrix → CASL is a straightforward refactor** because all callers go through `requirePermission`. We're not locking ourselves in.

## Scope boundaries (campus, ministry, team)

Scoping is **designed-for but not implemented** in MVP.

- `users.campus_id` exists in the schema (see [02-domain-and-data-model.md](./02-domain-and-data-model.md)).
- The matrix has placeholders for campus-scoped rows (e.g., a future `planner` role that can only plan services for their own campus).
- Ministry-level scoping (e.g., a worship ministry leader) becomes relevant when multi-event volunteer scheduling ships.

For MVP:
- A `planner` can plan services across **all** campuses.
- Every Person, Event, and Plan has a `campus_id`, so the scoping can be layered on later without a schema change.

## Risky actions — require extra handling

Certain actions are high-impact or irreversible. They have three additional requirements beyond normal permission checks:

1. **Audit-logged** (see [03-architecture.md § Audit logging](./03-architecture.md#audit-logging)).
2. **Require a confirmation step in the UI** (typed confirmation or a modal with consequences spelled out).
3. **Must not be exposed via API without an explicit CSRF-protected form or `action` call.** No bare GET-triggered state changes. (Next.js server actions are POST + CSRF-protected by framework — this is satisfied by default as long as we don't reach for custom route handlers.)

### MVP risky actions
- `user.role_change` — promoting a member to admin or planner.
- `people.delete` (even soft delete) — a person record anchors many FKs.
- `event.delete` / `serviceplan.delete` — cascading effects on assignments.
- Bulk imports / bulk edits — once implemented.

### Post-MVP risky actions
- Any donation create/edit/void.
- Any checkin correction (affects reported attendance).
- Bulk messaging (email/SMS to many people).

## Extensibility — adding roles later

Two paths, in order of preference:

1. **Add an enum value.** Fine for the first few additions. Prisma migration is one line.
2. **Migrate `users.role` from enum to FK on a `roles` table.** Do this when roles need metadata (descriptions shown in UI, per-role permission overrides managed in-app instead of in code). Migration is non-destructive: add `roles` table, add `role_id` column, backfill from enum, swap references, drop enum in a later migration. The permission matrix in code continues to work — only the user object's role property changes from string to object.

Adding per-campus or per-ministry scoping:
- Add `user_campus_roles` or `user_ministry_roles` join tables when needed.
- `requirePermission` gains a scope parameter. Existing single-role path keeps working.
- Not designed-in-detail now because YAGNI; the `users.campus_id` hint is enough.

## What a new engineer must know in 60 seconds

1. **Auth = Clerk. Authorization = our local `users` table + matrix.** Never fetch auth data from Clerk at request time.
2. **Call `requirePermission(user, 'resource.action', resource?)` at the top of every server action and every query that returns user-visible data.** If you didn't call it, you have a bug.
3. **The matrix lives in `src/lib/auth/permissions.ts`.** Read it before adding new actions.
4. **The UI uses `can(...)` to hide controls.** That's cosmetic, not security.
5. **`admin` gets everything. `planner` gets service-planning write access. `member` gets read-only + their own stuff.** For MVP, that's the model.
