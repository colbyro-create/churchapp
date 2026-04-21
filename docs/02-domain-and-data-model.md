# 02 — Domain and Data Model

## How to read this doc

This doc proposes the data model for the **full scope** of the app (People, Groups, Events, Service Planning, Attendance, Donations, Forms, Messaging). Each entity is tagged:

- **[MVP]** — implemented in the MVP milestone.
- **[NEAR]** — schema included in the initial Prisma model (cheap to add), but no features wired up. Justification below.
- **[LATER]** — designed here for future-proofing; **not in the initial Prisma schema**. Added in a later phase. Listed here so the model holds together conceptually.

**Rule:** we only add `[NEAR]` tables if their shape is highly stable and they anchor references used by `[MVP]` (e.g., `Ministry` is referenced by `TeamPosition.default_ministry_id`). If in doubt, defer.

## Bounded contexts (full scope)

The app is a **modular monolith**. Modules map roughly to bounded contexts. These are conceptual boundaries — the code organization in `src/modules/*` mirrors this list. Cross-module reads go through each module's `queries.ts`; cross-module writes go through each module's `actions.ts`. No module reaches into another module's tables directly via Prisma from outside the module.

| Context / Module | Primary entities | MVP? |
|---|---|:---:|
| **Identity** | `User` (mirror of Clerk), session | MVP |
| **People** | `Person`, `Household`, `HouseholdMember` | MVP (Person minimal; Household `[NEAR]`) |
| **Campuses** | `Campus` | MVP |
| **Ministries** | `Ministry` | `[NEAR]` |
| **Groups** | `Group`, `GroupType`, `GroupMembership` | `[LATER]` |
| **Events** | `Event` | MVP |
| **Service Planning** | `ServicePlan`, `ServicePlanItem`, `ServicePlanAssignment`, `TeamPosition` | MVP |
| **Songs** | `Song`, `SongAttachment` | `[NEAR]` — referenced by plan items |
| **Volunteer Scheduling** | `Schedule`, `ScheduleSlot` | `[LATER]` |
| **Attendance** | `AttendanceSession`, `AttendanceRecord`, `ChildCheckinTag` | `[LATER]` |
| **Donations** | `Fund`, `Donation` | `[LATER]` |
| **Forms** | `Form`, `FormSubmission` | `[LATER]` |
| **Messaging** | `Message`, `MessageRecipient` | `[LATER]` |
| **Audit** | `AuditLog` | MVP |

## Key invariants and business rules

Invariants that the schema / application must enforce. Listed up front because they drive several schema decisions below.

1. **One church.** There is no `organization` entity. Queries are not scoped by `org_id`.
2. **Every active `Person` belongs to exactly one `Campus`.** Campus can be nullable only for archived (soft-deleted) people.
3. **A `User` has at most one `Person`.** (1 : 0..1.) Conversely a `Person` has 0 or 1 `User`.
4. **A `User` always has exactly one `role`.** Multiple simultaneous roles are not a feature — `admin` already subsumes everything.
5. **A `ServicePlan` has exactly one `Event`.** 1:1, via `ServicePlan.event_id UNIQUE`.
6. **`ServicePlanItem.order_index` is unique within a plan.** No two items share a position.
7. **A `ServicePlanAssignment` references one `(plan, team_position, person)` triple** — uniqueness enforced on `(plan_id, team_position_id)`. Two people cannot hold the same position on the same plan in MVP. *(Later:* relax to allow backup roles via a `is_backup` flag.*)*
8. **Soft delete applies only to user-content entities.** Reference / config entities (Campus, Ministry, TeamPosition) use `is_active boolean` instead. Rationale in *Soft delete strategy* below.
9. **Audit log is append-only.** No update, no delete. Enforce in code; no trigger voodoo.
10. **Financial records** (when donations ship) **are never soft-deleted.** A donation entered in error is voided, not deleted — a `void_reason` + `voided_at` columns preserve auditability.

## Entities — MVP + Near scope

Below are the fields, keys, and indexes for entities in the **initial Prisma schema** (MVP + NEAR). `[LATER]` entities are described separately and not part of the initial migration.

> **Notation.** `PK` = primary key. `FK` = foreign key. `U` = unique. `IX` = index. `NN` = not null. Default timestamps (`created_at`, `updated_at`) assumed on every table unless stated. All `id` columns are `cuid()` strings unless noted.

### `users` — app mirror of Clerk `[MVP]`

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `clerk_id` | `String` | U, NN *(nullable in dev-stub mode — see below)* | From Clerk. |
| `email` | `String` | U, NN | |
| `first_name` | `String` | NN | Mirrored from Clerk. |
| `last_name` | `String` | NN | Mirrored from Clerk. |
| `role` | `Role` enum | NN | `admin` \| `planner` \| `member`. |
| `campus_id` | `String` | FK → `campuses.id`, nullable | For future campus-scoped roles. Not enforced in MVP. |
| `deleted_at` | `DateTime?` | | Soft delete on user. Also mark Clerk user deleted via webhook. |

Indexes: `U(clerk_id)`, `U(email)`, `IX(role)`, `IX(deleted_at)`.

**Dev-stub mode.** When Clerk is not wired up, `clerk_id` is nullable so the seeded dev users don't need fake Clerk IDs. The column is made `NOT NULL` in a later migration once Clerk is integrated. Document this in the migration that adds the constraint.

### `campuses` `[MVP]`

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `name` | `String` | NN | |
| `slug` | `String` | U, NN | URL-friendly identifier. |
| `address` | `String?` | | |
| `timezone` | `String` | NN, default `'America/Chicago'` | IANA tz. Used to render service times. |
| `is_default` | `Boolean` | NN, default `false` | Exactly one campus marked default. Enforced in app. |
| `is_active` | `Boolean` | NN, default `true` | |

Indexes: `U(slug)`, `IX(is_active)`.

### `people` `[MVP]`

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `user_id` | `String?` | FK → `users.id`, U | 0..1:1 back to user. |
| `campus_id` | `String` | FK → `campuses.id`, NN | Required for active people. |
| `first_name` | `String` | NN | |
| `last_name` | `String` | NN | |
| `email` | `String?` | IX | Not unique — a household may share one email. |
| `phone` | `String?` | | E.164 normalized. |
| `birthdate` | `Date?` | | |
| `gender` | `Gender?` enum | | `male` \| `female` \| `unspecified`. Nullable. |
| `marital_status` | `MaritalStatus?` enum | | Optional. |
| `photo_r2_key` | `String?` | | Object key, not URL. |
| `household_id` | `String?` | FK → `households.id` | Nullable — not every person must be in a household. |
| `deleted_at` | `DateTime?` | | Soft delete. |

Indexes: `IX(campus_id)`, `IX(household_id)`, `IX(email)`, `IX(deleted_at)`, `IX(last_name, first_name)` for directory sort.

### `households` `[NEAR]`

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `name` | `String` | NN | Usually "Last Name" or "The Smith Family". |
| `campus_id` | `String` | FK → `campuses.id`, NN | |
| `primary_person_id` | `String?` | FK → `people.id` | The household contact. |
| `address` | `String?` | | |
| `deleted_at` | `DateTime?` | | |

Indexes: `IX(campus_id)`, `IX(primary_person_id)`, `IX(deleted_at)`.

`HouseholdMember` join table is **not needed** — a person belongs to one household (`people.household_id`), and we can derive head / spouse / child via `role_in_household` on `people` if we choose to add it. Keep the model simple until we need richer household semantics.

> Included as `[NEAR]` because: (a) the shape is stable, (b) adding `households` later forces a data migration on every existing `Person`. Cheaper to include now.

### `ministries` `[NEAR]`

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `name` | `String` | NN | |
| `slug` | `String` | U, NN | |
| `description` | `String?` | | |
| `campus_id` | `String?` | FK → `campuses.id` | Nullable — some ministries are global. |
| `parent_ministry_id` | `String?` | FK → `ministries.id` | Self-ref for sub-ministries. |
| `is_active` | `Boolean` | NN, default `true` | |

Indexes: `U(slug)`, `IX(campus_id)`, `IX(parent_ministry_id)`, `IX(is_active)`.

> Included as `[NEAR]` because: `TeamPosition.default_ministry_id` references it. Needed at MVP time.

### `team_positions` `[MVP]`

Position = a role that can be assigned on a service plan (e.g., "Worship Leader", "Sound Tech", "Vocalist").

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `name` | `String` | NN | "Worship Leader". |
| `slug` | `String` | U, NN | |
| `default_ministry_id` | `String?` | FK → `ministries.id` | Defaults the team-level ownership. Used later for scheduling. |
| `is_active` | `Boolean` | NN, default `true` | |

Indexes: `U(slug)`, `IX(default_ministry_id)`, `IX(is_active)`.

### `events` `[MVP]`

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `name` | `String` | NN | "Sunday AM — April 27". |
| `description` | `String?` | | |
| `event_type` | `EventType` enum | NN | `service` \| `gathering` \| `class` \| `meeting` \| `other`. |
| `campus_id` | `String` | FK → `campuses.id`, NN | |
| `location` | `String?` | | Free text (room, address). |
| `starts_at` | `DateTime` | NN | UTC. Rendered in campus tz. |
| `ends_at` | `DateTime?` | | |
| `created_by_user_id` | `String` | FK → `users.id`, NN | |
| `deleted_at` | `DateTime?` | | |

Indexes: `IX(campus_id, starts_at)`, `IX(event_type)`, `IX(starts_at)`, `IX(deleted_at)`.

A `service` event has an attached `ServicePlan` (1:1). A `gathering` typically does not. The type drives UI affordances but does **not** restrict the plan relationship — any event may have a plan.

### `service_plans` `[MVP]`

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `event_id` | `String` | FK → `events.id`, U, NN | 1:1 with Event. |
| `title` | `String` | NN | Usually mirrors event name; editable. |
| `notes` | `String?` | | Planner's free-form notes. |
| `status` | `PlanStatus` enum | NN, default `'draft'` | `draft` \| `scheduled` \| `completed`. |
| `created_by_user_id` | `String` | FK → `users.id`, NN | |
| `deleted_at` | `DateTime?` | | |

Indexes: `U(event_id)`, `IX(status)`, `IX(deleted_at)`.

### `service_plan_items` `[MVP]`

The order of service. Each row is one line in the plan.

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `plan_id` | `String` | FK → `service_plans.id`, NN, ON DELETE CASCADE | Items belong to a plan. |
| `order_index` | `Int` | NN | Unique within plan. |
| `item_type` | `PlanItemType` enum | NN | `song` \| `scripture` \| `segment` \| `note` \| `announcement`. |
| `title` | `String` | NN | |
| `notes` | `String?` | | |
| `duration_seconds` | `Int?` | | For runtime estimation. |
| `ref_song_id` | `String?` | FK → `songs.id` | Only set when `item_type='song'`. |
| `ref_scripture` | `String?` | | Free text ("John 3:16"). Not a structured reference in MVP. |

Indexes: `U(plan_id, order_index)`, `IX(plan_id)`, `IX(item_type)`.

> **Why a simple `Int` `order_index` and not fractional indexing (LexoRank / jitter-float)?** In MVP, reordering is button-click swap/move — n is small (usually 5–20 items per plan), and the whole plan is rewritten on save anyway. Fractional indexing earns its keep when you have concurrent editors and real drag-and-drop — neither is MVP. If we add drag-and-drop later, move to fractional indexing in a migration. Not a lock-in.

### `service_plan_assignments` `[MVP]`

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `plan_id` | `String` | FK → `service_plans.id`, NN, ON DELETE CASCADE | |
| `team_position_id` | `String` | FK → `team_positions.id`, NN | |
| `person_id` | `String` | FK → `people.id`, NN | |
| `status` | `AssignmentStatus` enum | NN, default `'unconfirmed'` | `unconfirmed` \| `confirmed` \| `declined`. |
| `notes` | `String?` | | |
| `responded_at` | `DateTime?` | | Set when the assigned person confirms/declines. |

Indexes: `U(plan_id, team_position_id)`, `IX(person_id)`, `IX(status)`.

### `songs` `[NEAR]`

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `title` | `String` | NN | |
| `author` | `String?` | | |
| `ccli_number` | `String?` | IX | |
| `default_key` | `String?` | | "G", "Ab", etc. |
| `tempo_bpm` | `Int?` | | |
| `arrangement_notes` | `String?` | | |
| `deleted_at` | `DateTime?` | | |

Indexes: `IX(ccli_number)`, `IX(title)`, `IX(deleted_at)`.

> **Why `[NEAR]`?** `ServicePlanItem.ref_song_id` references it. The table exists so the FK is valid; the actual song-management UI is later.

### `song_attachments` `[NEAR]`

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `song_id` | `String` | FK → `songs.id`, NN, ON DELETE CASCADE | |
| `filename` | `String` | NN | |
| `r2_key` | `String` | NN | Full object key in R2/MinIO. |
| `kind` | `AttachmentKind` enum | NN | `chart` \| `lyrics` \| `audio` \| `video` \| `other`. |
| `uploaded_by_user_id` | `String` | FK → `users.id`, NN | |

Indexes: `IX(song_id)`, `IX(kind)`.

### `audit_log` `[MVP]` — append-only

| Field | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `String` | PK | |
| `actor_user_id` | `String` | FK → `users.id`, NN | Who performed the action. |
| `action` | `String` | NN | e.g., `'serviceplan.deleted'`. |
| `entity_type` | `String` | NN | e.g., `'ServicePlan'`. |
| `entity_id` | `String` | NN | |
| `metadata` | `Json?` | | Small payload. Avoid dumping whole records. |
| `created_at` | `DateTime` | NN, default `now()` | |

Indexes: `IX(actor_user_id)`, `IX(entity_type, entity_id)`, `IX(created_at)`, `IX(action)`.

No `updated_at`, no soft delete. Immutable. See [03-architecture.md § Audit logging](./03-architecture.md#audit-logging) for which actions write here.

## Soft delete strategy

### What gets soft-deleted

User-content entities where:
- A delete could affect historical references (`ServicePlan` referenced by `ServicePlanAssignment`, etc.).
- Users might want to "undelete."
- Hard deletion would orphan meaningful data.

**Soft-deleted (has `deleted_at`):** `users`, `people`, `households`, `events`, `service_plans`, `songs`.

Not soft-deleted (child rows): `service_plan_items`, `service_plan_assignments`, `song_attachments` — these cascade on parent delete. Restoring a soft-deleted parent restores its child rows because they weren't touched.

### What uses `is_active` instead

Reference / config entities where "delete" really means "stop using this option":
- `campuses`, `ministries`, `team_positions`.

`is_active=false` hides the row from pickers but preserves historical references (you can still see that a completed plan had a now-deprecated position).

### Query rules

- **Default filter: `deleted_at IS NULL`** applied in every module's `queries.ts`. Do not rely on app-level global middleware — explicit is better than magic.
- **Admin/debug paths** can opt in with `{ includeDeleted: true }`.
- **Reference entities** filter `is_active = true` on *list/picker* queries, but **not** when resolving by ID for historical display.

### Restore and hard delete

- **Restore** (undelete) is admin-only, audit-logged, single-click in the admin panel. Simple `deleted_at = null` update.
- **Hard delete** is admin-only, audit-logged, behind a typed-confirmation modal, and does **not** exist for MVP — we only ship soft delete. Hard delete can be added when a compliance case (e.g., GDPR erasure) actually requires it.

## Migration approach

- **Prisma migrate.** `prisma migrate dev` in development, `prisma migrate deploy` in production.
- **Additive only during MVP.** Add tables, columns, indexes. No drops, renames, or type changes without explicit approval (per the prompt's migration discipline).
- **Every migration paired with a seed update** if it touches seeded data. Migrations and seed changes go in the same commit.
- **Deterministic seed.** `prisma/seed.ts` produces the same data every run. No Faker random data. Explicit IDs (or deterministic hashing) only. If we want variety later we can add a separate `seed:demo` script.
- **Migration naming.** `YYYYMMDDHHMMSS_short_description` (Prisma's default). Include a comment at the top of each SQL migration explaining *why* if it's non-obvious.

## `[LATER]` entity sketches

Designed in concept so the data model holds together. **Not added to the initial Prisma schema.**

- **`group`** (`id`, `name`, `description`, `campus_id?`, `group_type_id`, `leader_person_id?`, `meeting_schedule`, `is_active`, `deleted_at`).
- **`group_type`** (`id`, `name`) — small group, class, committee, etc.
- **`group_membership`** (`id`, `group_id`, `person_id`, `role`, `joined_at`, `left_at?`).
- **`schedule`** (`id`, `ministry_id`, `starts_on`, `ends_on`, `status`) — a time window a ministry's positions are being staffed for.
- **`schedule_slot`** (`id`, `schedule_id`, `event_id`, `team_position_id`, `person_id?`, `status`).
- **`attendance_session`** (`id`, `event_id`, `campus_id`, `started_at`, `ended_at?`).
- **`attendance_record`** (`id`, `session_id`, `person_id`, `checked_in_at`, `checked_out_at?`, `checked_in_by_user_id`, `notes?`).
- **`child_checkin_tag`** (`id`, `session_id`, `person_id`, `tag_code`, `pickup_code`, `guardian_person_id`).
- **`fund`** (`id`, `name`, `description?`, `is_active`).
- **`donation`** (`id`, `person_id?`, `fund_id`, `amount_cents`, `currency`, `method`, `received_at`, `processor_txn_id?`, `notes?`, `voided_at?`, `void_reason?`). **Never soft-deleted.**
- **`form`** (`id`, `title`, `schema_json`, `is_published`).
- **`form_submission`** (`id`, `form_id`, `person_id?`, `data_json`, `submitted_at`, `ip_address?`).
- **`message`** (`id`, `channel`, `subject?`, `body`, `sent_by_user_id`, `sent_at?`).
- **`message_recipient`** (`id`, `message_id`, `person_id`, `delivery_status`, `error?`).

## ERD — MVP scope

```mermaid
erDiagram
    USERS ||--o| PEOPLE : "has profile"
    USERS ||--o{ SERVICE_PLANS : "created_by"
    USERS ||--o{ EVENTS : "created_by"
    USERS ||--o{ AUDIT_LOG : "actor"

    CAMPUSES ||--o{ PEOPLE : "belongs to"
    CAMPUSES ||--o{ HOUSEHOLDS : "belongs to"
    CAMPUSES ||--o{ EVENTS : "at"
    CAMPUSES ||--o{ MINISTRIES : "at"

    HOUSEHOLDS ||--o{ PEOPLE : "contains"
    HOUSEHOLDS }o--|| PEOPLE : "primary contact"

    EVENTS ||--|| SERVICE_PLANS : "plans"
    SERVICE_PLANS ||--o{ SERVICE_PLAN_ITEMS : "has items"
    SERVICE_PLANS ||--o{ SERVICE_PLAN_ASSIGNMENTS : "has assignments"

    TEAM_POSITIONS ||--o{ SERVICE_PLAN_ASSIGNMENTS : "filled by"
    PEOPLE ||--o{ SERVICE_PLAN_ASSIGNMENTS : "assigned to"

    MINISTRIES ||--o{ TEAM_POSITIONS : "default owner"
    SONGS ||--o{ SERVICE_PLAN_ITEMS : "referenced"
    SONGS ||--o{ SONG_ATTACHMENTS : "has files"
```

## ERD — Full scope (conceptual, `[LATER]` included)

```mermaid
erDiagram
    USERS ||--o| PEOPLE : ""
    CAMPUSES ||--o{ PEOPLE : ""
    CAMPUSES ||--o{ HOUSEHOLDS : ""
    CAMPUSES ||--o{ EVENTS : ""
    CAMPUSES ||--o{ MINISTRIES : ""
    CAMPUSES ||--o{ GROUPS : ""
    CAMPUSES ||--o{ ATTENDANCE_SESSIONS : ""

    HOUSEHOLDS ||--o{ PEOPLE : ""

    EVENTS ||--|| SERVICE_PLANS : ""
    EVENTS ||--o{ ATTENDANCE_SESSIONS : ""
    EVENTS ||--o{ SCHEDULE_SLOTS : ""

    SERVICE_PLANS ||--o{ SERVICE_PLAN_ITEMS : ""
    SERVICE_PLANS ||--o{ SERVICE_PLAN_ASSIGNMENTS : ""

    TEAM_POSITIONS ||--o{ SERVICE_PLAN_ASSIGNMENTS : ""
    TEAM_POSITIONS ||--o{ SCHEDULE_SLOTS : ""
    PEOPLE ||--o{ SERVICE_PLAN_ASSIGNMENTS : ""
    PEOPLE ||--o{ SCHEDULE_SLOTS : ""

    MINISTRIES ||--o{ TEAM_POSITIONS : ""
    MINISTRIES ||--o{ SCHEDULES : ""
    SCHEDULES ||--o{ SCHEDULE_SLOTS : ""

    SONGS ||--o{ SERVICE_PLAN_ITEMS : ""
    SONGS ||--o{ SONG_ATTACHMENTS : ""

    GROUPS ||--o{ GROUP_MEMBERSHIPS : ""
    GROUP_TYPES ||--o{ GROUPS : ""
    PEOPLE ||--o{ GROUP_MEMBERSHIPS : ""

    ATTENDANCE_SESSIONS ||--o{ ATTENDANCE_RECORDS : ""
    ATTENDANCE_SESSIONS ||--o{ CHILD_CHECKIN_TAGS : ""
    PEOPLE ||--o{ ATTENDANCE_RECORDS : ""
    PEOPLE ||--o{ CHILD_CHECKIN_TAGS : ""

    FUNDS ||--o{ DONATIONS : ""
    PEOPLE ||--o{ DONATIONS : ""

    FORMS ||--o{ FORM_SUBMISSIONS : ""
    PEOPLE ||--o{ FORM_SUBMISSIONS : ""

    MESSAGES ||--o{ MESSAGE_RECIPIENTS : ""
    PEOPLE ||--o{ MESSAGE_RECIPIENTS : ""
```

## Decisions worth revisiting later

Listed explicitly so they don't get forgotten. None are blockers.

- **Person ↔ User identity collapse.** We keep them separate. If that turns out to complicate things (hard to reason about "who is this" when a Person gains a login), revisit — but don't collapse without migrating existing User-less Person records.
- **`order_index` as `Int`.** Fine for MVP. Move to fractional indexing if and when we ship drag-and-drop.
- **Role as enum vs lookup table.** Enum for MVP. Migrate to table when we need role metadata (descriptions, per-role permission overrides managed in-app). See [04-permissions-and-roles.md § Extensibility](./04-permissions-and-roles.md#extensibility--adding-roles-later).
- **`people.email` non-unique.** Intentional. Revisit if it causes support confusion.
- **Timezone stored on Campus, not Event.** Simpler; assumes a campus doesn't do events in unusual timezones. If it does, add `events.timezone` override.
- **`AuditLog.metadata` as `jsonb` with no schema.** Intentional flexibility. If we start using it for reporting, we'll extract typed fields into columns.
