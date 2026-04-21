# 06 — Delivery Plan

## Roadmap at a glance

| Phase | Name | What ships | Duration estimate (solo, evenings) |
|---|---|---|---|
| 0 | **Bootstrap** | Repo + stack + Docker Postgres + dev auth stub + Prisma + shadcn | 1–2 sessions |
| 1 | **Data foundation** | Prisma schema (MVP + NEAR), migrations, deterministic seed | 1–2 sessions |
| 2 | **Auth + permissions** | `getCurrentUser` (stub), `requirePermission`, matrix, tests | 1 session |
| 3 | **Campuses + People core** | Campus CRUD (admin), Person CRUD + directory search | 2–3 sessions |
| 4 | **Events + ServicePlan skeleton** | Create/list/delete events & plans, plan detail page | 2 sessions |
| 5 | **Order of service** | Plan items CRUD + up/down reorder + runtime | 2 sessions |
| 6 | **Assignments + member view** | TeamPositions seed, assign, respond, member home | 2 sessions |
| 7 | **Admin slivers** | User list, role change, audit view | 1 session |
| 8 | **Clerk integration** | Enable real auth; retire stub; webhook sync | 1–2 sessions |
| 9 | **Deploy** | Neon + R2 + Vercel + production verification | 1–2 sessions |

Estimates are intentionally loose. **Phase 0 is the only one with a hard-stop blocker** — without Docker working, nothing proceeds.

## Build order with dependencies

```mermaid
flowchart TD
    P0[Phase 0: Bootstrap]
    P1[Phase 1: Prisma + seed]
    P2[Phase 2: Auth + permissions]
    P3[Phase 3: Campus + People]
    P4[Phase 4: Events + ServicePlan skeleton]
    P5[Phase 5: Order of service]
    P6[Phase 6: Assignments + member view]
    P7[Phase 7: Admin slivers]
    P8[Phase 8: Clerk integration]
    P9[Phase 9: Deploy]

    P0 --> P1 --> P2 --> P3 --> P4 --> P5 --> P6 --> P7
    P2 --> P8
    P7 --> P9
    P8 --> P9
```

Key points:
- **Phase 8 (Clerk) can slot in any time after Phase 2**, but is cheapest when done before deploy.
- **Phase 7 can run in parallel with Phase 6** if desired. Lightweight.
- **Phases 3–6 are the MVP functional arc.** Everything before is infra; everything after is polish.

## Sprint slices (what a single session looks like)

Each slice should be **shippable, reviewable, and independently valuable**. Sample slices:

- *"Get `pnpm dev` to load a blank Home page with shadcn button."*
- *"Add `users` + `campuses` tables and seed two campuses + three users (admin, planner, member)."*
- *"Return a `NotFoundError` ActionResult when a member tries to read a plan they're not assigned to."*
- *"Planner can add a song item with a title and duration; page re-renders."*
- *"Member home lists my upcoming assignments sorted by start time."*

A bad slice is **"Build the People module"**. Too big. Good slices are measured in hours, not days.

## Postponed items and why

| Item | Why not now |
|---|---|
| Drag-and-drop reorder | Up/down covers the workflow. DnD is a UX polish that's nontrivial to get right with server actions. |
| Plan versioning | No real user is editing historical plans; no demand to revert. |
| Plan templates | Not enough plans to template *from* yet. |
| Notifications on assignment | Requires Resend + Twilio + template system + opt-out + delivery log. Meaningful project. |
| Groups | Not in the MVP user stories; touches permissions design. |
| Volunteer scheduling | Generalization of assignments; revisit after MVP feedback. |
| Attendance | Own spec, own UX, kids check-in is its own iceberg. |
| Donations | Compliance-sensitive; needs its own plan. |
| Forms | Schema-driven forms are their own rabbit hole. |
| Messaging | Delivery infrastructure + compliance (CAN-SPAM, TCPA). |
| Reporting dashboards | No data to report on yet. |
| CSV import | Validation-heavy; deferred until MVP works with seeded data. |
| Real queue infra | `after()` + cron cover MVP. |
| Sentry / real obs | Premature optimization. |

## Top technical risks (with mitigations)

1. **Authorization drift.** As modules grow, `requirePermission` calls get forgotten.
   - *Mitigation:* one dedicated test file per module asserts that every exported action throws `Forbidden` for a member user calling a planner-only action. Think of it as a wall around the module.
2. **Seed drift vs schema.** Seed breaks when schema changes, tests stop running.
   - *Mitigation:* CI step runs `prisma migrate deploy && pnpm db:seed && pnpm test`. If seed breaks, CI catches it.
3. **Timezone bugs.** Always a risk with dates.
   - *Mitigation:* Store UTC. Render in campus timezone. Write a small date util (`formatInCampusTz`) used everywhere in UI. Add a unit test that covers DST transitions. **Never** use `new Date(isoString)` for display; always go through the util.
4. **Prisma N+1 queries on list views.** Easy to introduce.
   - *Mitigation:* Each list query in `queries.ts` includes explicit `include`/`select` for what the UI actually renders. Review on PR.
5. **Soft-delete leakage.** A `deleted_at IS NOT NULL` row accidentally shown.
   - *Mitigation:* Helper `activeOnly()` wrapping common where-clauses. Every `queries.ts` function uses it. Tests verify.
6. **R2/MinIO path skew** — local uploads work, prod doesn't.
   - *Mitigation:* Env-driven client config. Identical code path. Integration test uses local MinIO.
7. **Clerk integration surprise** — stub worked, real Clerk doesn't.
   - *Mitigation:* During stub phase, match `getCurrentUser`'s return shape exactly to what the real Clerk path returns. Integration tests only hit `getCurrentUser`, not Clerk primitives.
8. **Over-designed data model.** We've specced `[NEAR]` and `[LATER]` tables. If we build too many, we carry unused schema.
   - *Mitigation:* The `[NEAR]` tag is deliberately small (Household, Ministry, Song, SongAttachment). Everything else is `[LATER]` and not in the initial schema.
9. **Scope creep on MVP.** "Just add notifications" or "just add templates."
   - *Mitigation:* Non-goals in [01-product-overview.md](./01-product-overview.md) are explicit. When a non-goal sneaks in, re-read the doc.

## Open questions — with a default recommendation

Each question has a default so we can move forward. Items marked **blocker** must be resolved before the phase they block.

### Tooling and process

- **Package manager?** Default: **pnpm**. Non-blocker. (Npm or yarn work too; pick in Phase 0.)
- **Git init + remote?** Default: **init locally in Phase 0; push to GitHub when you want CI.** Non-blocker.
- **Docker?** Default: **required from Phase 0.** **Blocker — confirm Docker Desktop is installed before Phase 0.**
- **Tests: Vitest + Playwright.** Non-blocker (pinned by prompt).
- **Linting/format: Biome vs ESLint + Prettier?** Default: **Biome** (single tool, fast, zero-config). Non-blocker. Falls back to ESLint + Prettier if Biome causes pain.
- **Commit style: Conventional Commits?** Default: **yes, lightly enforced** (no commitizen, just PR convention). Non-blocker.
- **Branching model?** Default: **trunk-based — `main` is the integration branch; short-lived feature branches.** Non-blocker.

### Product

- **Is song-chart attachment in MVP?** Default: **no.** `SongAttachment` schema exists but UI is deferred. Non-blocker.
- **Is photo upload on Person in MVP?** Default: **yes** — it's the one real file-upload flow to exercise R2/MinIO before deploy. Non-blocker.
- **Member edit own profile — which fields?** Default: first name, last name, phone, photo. Not email (Clerk owns it). Not birthdate / gender (require admin input initially). Non-blocker.

### Auth + deploy

- **Clerk dev instance before or after first deploy?** Default: **before deploy.** Move off stub right before Phase 9. Non-blocker.
- **Neon branch per PR preview?** Default: **no for MVP; one shared Neon dev database is fine.** Can upgrade later. Non-blocker.
- **Vercel plan?** Default: **hobby plan is fine for MVP.** Non-blocker.

### Design system

- **App shell / nav layout?** Default: **sidebar + top bar.** Sidebar shows module entries filtered by `can(user, '<permission>')`. Top bar has user menu + campus picker (when > 1 campus). Non-blocker.
- **Dark mode in MVP?** Default: **no.** shadcn supports it trivially; add after MVP. Non-blocker.
- **Brand / colors?** Default: **shadcn default (neutral) until a real design brief lands.** Non-blocker.

## Testing strategy

### Unit tests (Vitest)

Run in `node` environment against a spun-up test database when DB access is needed (most of it).

**Must-cover:**
- `requirePermission` / `can` — exhaustive matrix test. Parametrized over (role × permission) pairs. Resource-scoped cases covered explicitly.
- Date utilities (tz conversion, DST).
- Zod schemas for inputs with non-trivial rules.

**Each module adds:**
- A test file per server action asserting:
  - Valid input + allowed role → success.
  - Invalid input → validation error.
  - Disallowed role → `Forbidden`.
  - Not-found resource → `NotFound`.

### Integration tests (Vitest)

Hit a real Postgres (Docker, or `prisma migrate deploy` against a test schema).

**Cover:**
- Full plan lifecycle: create plan → add items → reorder → assign → respond.
- Audit log is written for destructive actions.
- Soft delete hides rows from queries but preserves audit trail.

### End-to-end (Playwright)

Minimum bar for MVP: **one smoke test.**

- Admin logs in (dev stub), creates a campus if none, creates a service, builds a 3-item order of service, assigns a seeded member to a position.
- Sign out. Sign in as the seeded member. See the plan. Confirm the assignment.
- Sign back in as admin. Verify the confirmation is visible.

This one test exercises every module end-to-end.

### Test data

- Dedicated `DATABASE_URL` for tests (`postgres://.../churchapp_test`).
- Each test file gets a **fresh migrated schema** + **seeded fixtures**.
- Deterministic seed is the *same* seed as dev. Tests assume known IDs / data.
- Per-test mutations are rolled back via transactions where possible.

### Permission test coverage — the non-negotiable

Each module's actions file is paired with a `permissions.test.ts` that covers:

- Every action, every role → assert allowed or `Forbidden`.
- Every resource-scoped action → assert that the scope check fires for out-of-scope access.

A pull request that adds a server action without adding a row to this file fails review.

### Seed fixtures

Seed produces:

- 2 campuses (`Main`, `North`), both timezone `America/Chicago`. `Main` is default.
- 3 users and matching `Person` rows: `admin@dev.local` (admin), `planner@dev.local` (planner), `member@dev.local` (member). `clerk_id` is null until Phase 8.
- 5 additional `Person` rows with no login (for picker UI), 3 of them in a seeded `Household` ("The Thompson Family").
- 3 Ministries: `Worship`, `Kids`, `Youth`. 4 TeamPositions default-owned by Worship (Worship Leader, Vocalist, Guitarist, Sound Tech).
- 1 Event (service type) with attached ServicePlan on the next upcoming Sunday at 10:00 AM campus-local, 3 items (opening song, scripture, closing song), 2 assignments (planner as Worship Leader, member as Vocalist).

The seed must be idempotent — run twice, same state.

## API conventions

### Where the API lives

- **Mutations:** Server Actions inside `src/modules/*/actions.ts`. Called from forms via `"use server"` functions, or from client components via action dispatch.
- **Reads:** direct calls from Server Components to `src/modules/*/queries.ts`. No fetch-to-own-API.
- **Route handlers (`src/app/api/**`)** exist only for: (a) webhooks (Clerk), (b) presigned URL minting for storage, (c) health check. No CRUD route handlers.

### Function signatures (convention)

```ts
// queries.ts
export async function listPlansForPlanner(
  opts: { limit?: number; cursor?: string; campusId?: string } = {}
): Promise<{ items: PlanListRow[]; nextCursor: string | null }> { /* ... */ }

// actions.ts
export async function createServicePlan(
  input: unknown
): Promise<ActionResult<{ planId: string }>> {
  'use server';
  const user = await getCurrentUser();
  requirePermission(user, 'serviceplan.create');
  const parsed = createServicePlanSchema.parse(input);
  // ... db work ...
  return { ok: true, data: { planId } };
}
```

### Pagination

- **Cursor-based** on `(primary_sort_col, id)` tuples. Cursor is an opaque base64-encoded JSON.
- Default `limit: 50`, max `limit: 200`.
- `nextCursor: null` signals end of list.

No offset pagination. Offset gets nasty at scale and offers no benefit here.

### Error shape

See [03-architecture.md § Error shape](./03-architecture.md#error-shape). One `ActionResult<T>` type across all modules.

### Naming

- Actions: verb + noun — `createServicePlan`, `addPlanItem`, `respondToAssignment`.
- Queries: `list…`, `get…`, `findBy…`.
- Zod schemas: `<verb><Noun>Schema` — `createServicePlanSchema`.
- Types: `<Noun>Row` for list rows (not full entity), `<Noun>Detail` for detail views.

### Idempotency

- Create actions are **not** idempotent by default. Duplicate submits create duplicates.
- Post-MVP: accept an optional `idempotencyKey` on create actions that touch expensive resources (donations, messages). Not in MVP.

## Frontend / UX plan

### App shell

- **Two-column layout:** sidebar (nav) + main.
- **Sidebar:** `Home`, `People`, `Events`, `Services`, `Admin` (admin-only). Entries filtered by `can(user, '<perm>')`.
- **Top bar:** campus picker (visible when >1 active campus), user menu, sign-out.
- **Responsive:** sidebar collapses to drawer on narrow screens. Mobile is not designed-for but is functional.

### Route map (MVP)

```
/                                 → redirect to /home
/sign-in                          → Clerk (or dev stub bypass in dev mode)
/home                             → role-specific home
/people                           → directory (admin, planner)
/people/[id]                      → person detail
/people/[id]/edit                 → admin edit; member can edit own
/events                           → event list
/events/new                       → create event
/events/[id]                      → event detail (has plan link if service)
/services                         → plan list (planner, admin)
/services/new                     → create service (event + plan)
/services/[id]                    → plan detail (order of service + team)
/services/[id]/assignments        → assignments tab
/admin                            → admin landing
/admin/users                      → user list + role change
/admin/campuses                   → campus list + manage
/admin/audit                      → audit log view
```

### Key flows (MVP)

1. **Planner creates a service** — `/services/new` → `/services/[id]`.
2. **Planner builds order of service** — inline on plan detail; add-item form + item list with up/down buttons.
3. **Planner assigns team** — on assignments tab; pick position, pick person, save.
4. **Member home** — sees list of upcoming assignments; click opens plan read-only with "Confirm" / "Decline" controls on their own row.
5. **Admin promotes member** — `/admin/users` → edit row → change role → confirmation modal → audit entry written.

### Empty / error / loading states (reiterating)

Every list and detail route has explicit handling. Covered in [05-feature-specs.md § Cross-cutting](./05-feature-specs.md#cross-cutting-empty--error--loading-states).

### Component conventions

- **shadcn components are copied** into `src/components/ui/`. Do not install `@shadcn/ui` as a package.
- **Form = React Hook Form + Zod resolver.** One pattern across the app.
- **Buttons:** primary actions use `Button`. Destructive actions use `<Button variant="destructive">` and always go through a `ConfirmDialog` wrapper.
- **Toasts:** `sonner` (shadcn's recommended). Used for non-blocking success / error on server-action returns.

## Definition of Done for MVP (from 01-product-overview)

Reprinted for convenience — MVP is not done until every item passes:

1. Fresh clone → `docker compose up` → `pnpm install && pnpm db:migrate && pnpm db:seed && pnpm dev` → sign in as dev admin.
2. Admin creates next Sunday's service, adds 6 order-of-service items, assigns 3 people.
3. Member logs in (dev-stub role switch), sees the plan, confirms their assignment.
4. Unauthorized access is blocked at the data layer — not just hidden in UI.
5. Deterministic seed reproducible across runs.
6. Unit tests pass for the permission matrix. Integration tests pass for MVP mutation paths. Playwright smoke test passes.
7. `CLAUDE.md` + `/docs` current.

## What comes next (post-MVP, in suggested order)

1. Clerk integration + real sign-in (Phase 8 of the MVP roadmap — but can happen earlier).
2. Deploy to Vercel with Neon + R2 (Phase 9).
3. Notifications on assignment (Resend initially; SMS via Twilio later).
4. Plan clone / templates.
5. Drag-and-drop reorder.
6. Volunteer scheduling across many events.
7. Attendance.
8. Everything else in priority order from [01 § Future phases](./01-product-overview.md#future-phases-sequence).
