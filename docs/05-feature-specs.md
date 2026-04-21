# 05 — Feature Specs

## How to read this doc

One section per module. Each section has:

- **Purpose** — one sentence.
- **Primary users** — the personas from [01-product-overview.md](./01-product-overview.md).
- **User stories** — the shortlist, focused.
- **Functional requirements** — what the code must do.
- **Validation rules** — the non-obvious ones.
- **Edge cases** — the things that bite on a demo.
- **Permissions impact** — pointer to [04-permissions-and-roles.md](./04-permissions-and-roles.md) matrix rows.
- **MVP vs later** — drawn brightly.

**Service Planning** and **Events** are the deepest sections because they're MVP.

---

## 1. Service Planning `[MVP core]`

### Purpose

Enable a planner to define a single service end-to-end: the order of service (what happens when) and the team (who's doing what).

### Primary users

- **Planner** — creates and edits.
- **Admin** — creates, edits, deletes.
- **Member** — reads plans they're assigned to; responds to their own assignment.

### User stories

**Must-have (MVP):**
- As a planner, I create a service plan for a specific campus and date/time.
- As a planner, I add items to the order of service: songs, scripture readings, segments, notes, announcements.
- As a planner, I reorder items (up/down; no drag-and-drop).
- As a planner, I set the duration (in seconds) on any item so I can see total plan runtime.
- As a planner, I assign a Person to a TeamPosition on the plan.
- As a planner, I see total runtime and number of assignments on the plan detail page.
- As a member, I see a list of plans I'm assigned to on my home page.
- As a member, I open a plan I'm assigned to and see the full order of service and the team.
- As a member, I confirm or decline my own assignment.
- As an admin, I soft-delete a plan (audit-logged).

**Explicitly not MVP (rejected for this phase):**
- Drag-and-drop reordering.
- Cloning / duplicating a plan.
- Saving a plan as a template.
- Recurring plans.
- Notifications (email/SMS) on assignment.
- Schedule-conflict warnings ("this person is already serving that Sunday").
- Inline attachments on plan items (chord chart PDF on the song row).
- Plan export (PDF, print).
- Time-of-day scheduling for items (current time of each item based on planned start + prior durations) — display only, no DB storage.

### Functional requirements

#### Create plan

- Inputs: `campusId`, `name`, `startsAt` (datetime, timezone-local), optional `endsAt`, optional `notes`.
- Behavior: creates `events` row (`event_type='service'`) and `service_plans` row (`status='draft'`) in one transaction.
- Permission: `serviceplan.create`.
- Returns: `{ planId }` on success.

#### Add plan item

- Inputs: `planId`, `itemType` ∈ `{song, scripture, segment, note, announcement}`, `title`, optional `notes`, optional `durationSeconds`, optional `refSongId`, optional `refScripture`.
- Behavior: appends at `max(order_index) + 1`.
- Validation: if `itemType='song'`, `refSongId` may be set but is optional in MVP (free-text title is fine). If `itemType='scripture'`, `refScripture` is the free-text reference.
- Permission: `serviceplan.update`.

#### Reorder item

- Inputs: `planId`, `itemId`, `direction` ∈ `{up, down}`.
- Behavior: swap `order_index` with the adjacent item in the requested direction. No-op if already at boundary.
- Transaction: swap is a two-update transaction.
- Permission: `serviceplan.update`.

Alt (bulk reorder, post-MVP): accept a full `[itemId]` order, validate it's a permutation of current items, rewrite all `order_index`.

#### Remove item

- Hard delete (no soft delete on child rows — see [02-domain-and-data-model.md § Soft delete strategy](./02-domain-and-data-model.md#soft-delete-strategy)).
- After delete, optionally renumber subsequent items to close gaps — or leave gaps in the integer sequence, UI sorts by `order_index`. **Decision: leave gaps.** Simpler. Integer capacity is effectively infinite.
- Permission: `serviceplan.update`.

#### Assign person to position

- Inputs: `planId`, `teamPositionId`, `personId`.
- Behavior: upserts a `service_plan_assignments` row keyed by `(plan_id, team_position_id)`. Unique constraint means assigning replaces any prior assignment at that position.
- Status on create: `unconfirmed`.
- Audit-logged (`serviceplan.assignment_created`).
- Permission: `serviceplan.assign`.

#### Remove assignment

- Hard delete. Audit-logged (`serviceplan.assignment_deleted`).
- Permission: `serviceplan.assign`.

#### Respond to assignment (member)

- Inputs: `assignmentId`, `response` ∈ `{confirmed, declined}`, optional `notes`.
- Behavior: updates `status`, sets `responded_at = now()`.
- Resource check: the caller's `personId` matches `assignment.personId`.
- Permission: `assignment.respond` (resource-scoped).

#### List plans (member home)

- Query: plans where `assigned_person_id = currentUser.personId` AND `deleted_at IS NULL` AND `event.starts_at >= now() - 1 day`.
- Sort: by `starts_at` ascending.
- Pagination: 50 rows, cursor by `(starts_at, id)`. Simple "next page" for MVP.

#### List plans (planner home)

- Query: all plans not soft-deleted where `event.starts_at >= now() - 7 days`.
- Sort: by `starts_at` ascending.
- Same pagination.

### Validation rules

- `service_plans.title`: required, 1–200 chars.
- `service_plan_items.title`: required, 1–200 chars.
- `service_plan_items.duration_seconds`: integer, 0 ≤ x ≤ 86,400 (one day).
- `service_plan_items.order_index`: server-managed. Never accepted from client.
- `events.starts_at` ≤ `events.ends_at` (if `ends_at` provided).
- `events.starts_at`: cannot be more than 5 years in the future (sanity bound).
- `service_plan_assignments.(plan_id, team_position_id)`: unique (DB constraint).

### Edge cases

- **Planner deletes an item that's in the middle of the order.** Gap in `order_index` is fine; UI sorts. Reorder-up/down still works.
- **Assigning a person who doesn't have a User account.** Allowed — Person need not have User. That person won't see the plan until they have a login, but the assignment record stands.
- **Assigning a person from a different campus.** Allowed in MVP (planner has cross-campus access). Surface campus in the people picker so it's visible.
- **Person is soft-deleted after being assigned.** Display their name with "(deleted)" suffix; no hard error.
- **Plan is soft-deleted while a member has it open.** Next action returns 404 via `requirePermission`; UI shows "plan no longer available."
- **Two planners editing the same plan simultaneously.** Last write wins for plan fields. For items, each action is independent so simultaneous adds don't collide (they land at different `order_index`). A reorder that races with a concurrent reorder could produce surprising order but not data loss — acceptable for MVP.
- **Timezone display.** Event `starts_at` stored UTC; always rendered in campus timezone. Edits use a datetime-local control interpreted in campus timezone.

### Permissions impact

- `serviceplan.create`, `serviceplan.update`, `serviceplan.delete`, `serviceplan.assign` — see matrix in [04-permissions-and-roles.md](./04-permissions-and-roles.md#permission-matrix-mvp).
- `serviceplan.read` — resource-scoped for members (only plans they're assigned to).
- `assignment.respond` — resource-scoped (only own assignment).

### MVP vs later

| Feature | MVP | Later |
|---|:---:|:---:|
| Create / edit plan | ✅ | |
| Order-of-service CRUD | ✅ | |
| Up/down reorder | ✅ | |
| Drag-and-drop reorder | | ✅ |
| Assignments (create/remove/respond) | ✅ | |
| Attachments on items | | ✅ |
| Clone / template | | ✅ |
| Notifications | | ✅ |
| Recurring plans | | ✅ |
| Conflict detection | | ✅ |
| PDF / print export | | ✅ |

---

## 2. Events `[MVP]`

### Purpose

Generic container for things that happen on the calendar — services, gatherings, classes, meetings. A service is an event with an attached service plan.

### Primary users

Admin, Planner read/write. Member read.

### User stories

- As a planner, I create an event (type: service) when scheduling a new service.
- As a planner, I edit an event's name, time, location, and description.
- As an admin, I delete (soft) an event — cascading to the plan.
- As a member, I see events I'm involved in via my service plans.

### Functional requirements

- CRUD on `events`.
- Creating a service event also creates a `service_plans` row (see Service Planning).
- Listing events: by campus, by date range. Default: campus-default, next 30 days.

### Validation rules

- `events.name`: required, 1–200 chars.
- `events.starts_at`: required, ≤ 5 years in future, ≥ 30 days in past.
- `events.campus_id`: required, must reference active campus.
- `events.event_type`: required enum.

### Edge cases

- Deleting a service event cascades the plan. Plan is soft-deleted (not the items — those get hard-removed only when the plan is hard-deleted, which is not MVP).
- Editing `campus_id` on an event after assignments exist is allowed but surfaces a warning ("3 assignments from other campuses — review?"). MVP just shows the warning in UI; no automated action.

### Permissions impact

- `event.read`, `event.create`, `event.update`, `event.delete`.

### MVP vs later

| Feature | MVP | Later |
|---|:---:|:---:|
| Event CRUD | ✅ | |
| Event calendar view | minimal list | rich calendar |
| Attendance-tracking link | | ✅ |
| Recurring events | | ✅ |
| Public event pages | | ✅ |

---

## 3. People `[MVP for minimum; full scope LATER]`

### Purpose

The directory. Every person known to the church — attendee or not.

### Primary users

Admin, Planner (directory browse + create). Member (own record only).

### User stories (MVP slice)

- As a planner, I search the directory by name to assign someone to a plan.
- As an admin, I create a new Person record (name, email, phone, campus).
- As an admin, I edit a Person record.
- As an admin, I soft-delete a Person.
- As a member, I edit my own Person record (first name, last name, phone, photo).

### Functional requirements (MVP)

- Create / read / update / soft-delete Person.
- Name-based search: `ILIKE %q%` across `first_name`, `last_name`, `email`. Sorted by `last_name, first_name`. Paginated 50 per page.
- Member "edit own profile" route: single form for a small subset of fields.

### Validation rules

- `first_name`, `last_name`: required, 1–100 chars.
- `email`: optional, valid format. **Not unique** — two Person rows can share an email (households).
- `phone`: optional, E.164 normalized on input if possible; stored raw if the user's format can't be parsed.
- `campus_id`: required.
- `birthdate`: optional, not in the future.

### Edge cases

- **Person with linked User has different name than Clerk.** Clerk's name wins on Clerk webhook update. If a planner edited the Person name directly, next Clerk webhook overwrites. Document this; planners who care can edit in Clerk. MVP does not arbitrate.
- **Merging duplicate Persons.** Not MVP. The admin will live with duplicates until the Merge tool ships (post-MVP).

### Permissions impact

- `people.read`, `people.create`, `people.update` (resource-scoped for member → own), `people.delete`.

### MVP vs later

| Feature | MVP | Later |
|---|:---:|:---:|
| Person CRUD | ✅ | |
| Name search | ✅ | |
| Detail page | ✅ | |
| Photo upload | ✅ | |
| Household view | light | full |
| Member merge / dedupe | | ✅ |
| Custom fields | | ✅ |
| CSV import | | ✅ |
| Advanced filters / saved views | | ✅ |

---

## 4. Households `[NEAR — schema MVP, UI later]`

### Purpose

Group people into a family unit for addresses, check-ins, and contact.

### MVP

- Schema exists.
- Person has optional `household_id`.
- No dedicated UI. On the Person detail page, show other Persons in the same household (read-only).

### Later

- Household edit UI (name, address, primary contact).
- Household-centric directory view.
- Bulk household import.

### Permissions impact

`household.read`, `household.manage`.

---

## 5. Campuses `[MVP]`

### Purpose

Represent physical locations. First-class even when there's only one.

### MVP

- Admin creates / edits / deactivates campuses.
- Exactly one campus is default. Default campus is pre-selected in pickers.
- Campus is required on Person, Event, Ministry.

### Validation

- `name`: required.
- `slug`: required, unique, URL-safe (`^[a-z0-9-]+$`).
- `timezone`: required IANA tz string (validated against a bundled list).
- `is_default`: exactly one campus has `is_default=true` at any time (enforced in the campus action, not the DB, for MVP).

### Permissions impact

`campus.read`, `campus.manage`.

### MVP vs later

MVP is everything above. Later: per-campus branding, per-campus settings overrides.

---

## 6. Ministries `[NEAR — schema included, minimal UI]`

### Purpose

Organize teams and permissions around areas of church work (Worship, Kids, Hospitality).

### MVP

- Schema exists.
- Admin-only list + create UI, minimal (name, slug, description, campus, active).
- Used as the default owner of `TeamPosition`.

### Later

- Ministry-level permissions (leader role).
- Ministry dashboards.
- Multi-ministry people.

### Permissions impact

Read: all. Manage: admin.

---

## 7. Groups (small groups, classes, committees) `[LATER]`

### Purpose

Cohorts that meet regularly (Bible study, membership class, leadership team).

### Later

- Group CRUD, group types, membership.
- Leader tools (attendance at group meetings, roster).

No MVP footprint — not even schema.

---

## 8. Volunteer Scheduling `[LATER]`

### Purpose

Schedule volunteers across many events in a date range — the "sign up for three Sundays in April" flow. Distinct from MVP's per-plan assignments.

### Later

- `Schedule` and `ScheduleSlot` tables.
- Multi-event scheduling UI.
- Blockout dates per person.
- Auto-suggest based on rotation.

MVP's assignment model is a subset; migration to scheduling when it ships is additive.

---

## 9. Attendance and Check-ins `[LATER]`

### Purpose

Record who showed up to what.

### Later

- Session-based attendance per event.
- Kids check-in with pickup codes and guardian linkage.
- Badge / label printer support (station mode).
- Reports.

Tough UX; don't underestimate. Full design deferred.

---

## 10. Donations / Giving `[LATER, high-risk]`

### Purpose

Record contributions for tax purposes and campaign tracking.

### Later

- Fund management.
- Donation entry (manual, and later processor integration).
- Annual statements.
- Processor integration (Stripe or Tithe.ly — decide at time of build).

### Risks to note now

- Financial data compliance (PCI scope, retention rules).
- Never soft-delete — void only.
- Requires dedicated audit handling beyond the generic `audit_log`.
- Likely first feature to require a real queue (batch-sending annual statements).

---

## 11. Forms and Workflows `[LATER]`

### Purpose

Collect structured data from members and visitors (new member interest, event signups without an event entity, prayer requests).

### Later

- Form builder UI.
- Submission storage with `data_json`.
- Basic workflow actions (email staff, add to group).

---

## 12. Messaging `[LATER]`

### Purpose

Send email / SMS to groups of people.

### Later

- Compose, preview, send.
- Delivery log per recipient.
- Template library.
- Resend (email) + Twilio (SMS) integrations.

---

## 13. Admin / Reporting `[LATER, with MVP slivers]`

### MVP slivers

- Admin can view the `users` list, change roles, soft-delete users.
- Admin can view recent audit-log entries (`audit.read`).
- Admin can view a summary of upcoming services.

### Later

- Dashboards (headcount, giving totals, serving hours).
- Scheduled reports.
- CSV export on any list view.
- Data export ("download everything").

---

## Cross-cutting: search

- **MVP:** simple Postgres `ILIKE` across name fields on the People directory. That's it.
- **Later:** full-text search across People, Events, Plans. Postgres tsvector columns are the first option (no new infra).
- **Much later:** Typesense / Algolia if traffic or relevance warrants.

## Cross-cutting: CSV / import

- **MVP:** none.
- **Post-MVP:** CSV import for People + Households. Validation-heavy; dedicated spec at that time.

## Cross-cutting: empty / error / loading states

Every list view has explicit:

- **Loading:** server-rendered skeleton for initial load; Suspense boundaries where needed.
- **Empty:** inline call-to-action ("No plans yet — create your first service.") with a link to the create flow.
- **Error:** friendly message + request id (Vercel request id is enough for MVP) + "try again" link. Server actions return the error shape from [03-architecture.md § Error shape](./03-architecture.md#error-shape).

Covered in more detail in [06-delivery-plan.md § Frontend/UX plan](./06-delivery-plan.md).
