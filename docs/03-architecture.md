# 03 — Architecture

## One-paragraph summary

Single Next.js 16 App Router application (React 19). Modular monolith organized by bounded context under `src/modules/*`. Server-first rendering — React Server Components by default, client components only where interactivity demands. Mutations via **Server Actions**; reads via direct server-side Prisma queries in Server Components. Auth is Clerk (deferred to local stub until real sign-in is needed). Database is Postgres (local Docker in dev, Neon in prod). File storage is S3-compatible — MinIO locally, Cloudflare R2 in prod, swapped by env var. Deployed on Vercel. Background work uses Next.js `after()` + Vercel cron for MVP; a real queue is deferred. One small audit log table captures sensitive actions.

## High-level diagram

```mermaid
flowchart LR
    Browser["Browser (members, planners, admins)"]
    NextApp["Next.js 16 App Router<br/>(RSC + Server Actions)"]
    Clerk["Clerk<br/>(auth only)"]
    DB[("Postgres<br/>Docker (dev)<br/>Neon (prod)")]
    Storage[("S3-compatible storage<br/>MinIO (dev)<br/>R2 (prod)")]
    Cron["Vercel Cron<br/>(future)"]

    Browser --> NextApp
    NextApp <--> DB
    NextApp -->|presigned URLs| Storage
    Browser -->|direct PUT/GET<br/>presigned URL| Storage
    NextApp <-->|auth token verify| Clerk
    Clerk -->|webhook: user.created/updated/deleted| NextApp
    Cron -.future.-> NextApp
```

Key property: **file bytes never flow through the Next.js server**. Browser uploads directly to storage using a presigned URL the server mints.

## Module boundaries

The app is a **modular monolith**. Each module in `src/modules/*` is an independently reasoned slice. Cross-module dependencies go through the importing module's `queries.ts` or `actions.ts` — not through Prisma directly from outside.

```
src/
  app/                     # Next.js routes only (thin layer)
    (authed)/              # route group gated by getCurrentUser()
      services/            # MVP: service planning UI
      people/
      events/
      admin/
    (public)/              # sign-in, waitlist, etc.
    api/
      webhooks/clerk/      # Clerk user sync
      r2/presign/          # mint presigned upload/download URLs
  modules/
    identity/              # User, session, Clerk sync
      actions.ts
      queries.ts
      schema.ts
    people/                # Person, Household
    campuses/
    events/
    service-planning/      # ServicePlan, ServicePlanItem, ServicePlanAssignment
    songs/
    ministries/
    audit/
  lib/
    db.ts                  # single Prisma client
    auth/
      get-current-user.ts  # returns AppUser (Clerk OR dev stub)
      permissions.ts       # matrix + requirePermission + can
      errors.ts            # ForbiddenError, NotFoundError, ValidationError
    storage/
      client.ts            # S3Client configured from env
      presign.ts           # getUploadUrl, getDownloadUrl
    audit/
      log.ts               # audit(action, entity, metadata)
    zod/
      shared.ts            # shared primitive schemas (id, email, phone)
  components/
    ui/                    # shadcn — copied in, not imported
    app/                   # app shell, navigation
  styles/
prisma/
  schema.prisma
  migrations/
  seed.ts
```

### Rules about cross-module imports

- `src/app/**` imports from `src/modules/*` and `src/components/*`. Nothing else.
- `src/modules/<A>/**` does **not** import `src/modules/<B>/**/actions.ts` or `prisma/*`. It may import `src/modules/<B>/queries.ts` (read API) or `src/modules/<B>/schema.ts` (shared types).
- `src/lib/**` may be imported anywhere.
- Tests for module `<A>` live in `src/modules/<A>/__tests__/`.

If a cross-module write is needed (e.g., creating a ServicePlan should also create a default set of items), the coordinating logic lives in the **initiating** module's action and uses the other module's action, not its tables.

## Rendering and data fetching strategy

**Defaults**, to avoid bikeshedding every route:

1. **Server Components are the default.** Fetch data directly in the component using a module's `queries.ts` function. No `fetch` to your own API.
2. **Mutations are Server Actions.** Forms call a `"use server"` function; that function calls the module's `actions.ts` entry point.
3. **Client Components only when you need interactivity** (form with live validation, shadcn dialogs, drag-to-select, etc.). Isolate them to leaf components.
4. **No global client-side data fetching library for MVP.** No TanStack Query. No SWR. Server Components handle 95% of data. When we genuinely need client-side refresh (realtime-ish UX), revisit.
5. **No client-side state management library** (Zustand / Redux / Jotai). `useState` + server actions are sufficient for MVP.
6. **Caching.** Use Next.js defaults: `revalidatePath` / `revalidateTag` from server actions to invalidate specific views. Don't cache mutations. Don't fight the cache — if a query's caching is wrong, fix the specific query, not the whole system.

### Validation boundary

`Zod` schemas live in each module's `schema.ts`. Rules:

- **Every server action parses its input with Zod** as the first statement. Unparsed input is not trusted.
- **Shared primitive schemas** (`idSchema`, `emailSchema`, `phoneSchema`) live in `src/lib/zod/shared.ts`.
- **React Hook Form** uses the same Zod schemas via `@hookform/resolvers/zod`, so client-side form validation and server-side validation stay in lockstep.

### Error shape

Server actions and API routes return results in a consistent shape. Errors are not thrown across the network boundary; they are returned.

```ts
// Good return shape from a server action
type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: 'VALIDATION' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT' | 'UNKNOWN'; message: string; issues?: ZodIssue[] } };
```

Internal thrown errors (`ForbiddenError`, `NotFoundError`, Zod parse errors) are caught by a small wrapper at the action boundary and converted to the shape above.

## Authentication and authorization architecture

### Auth flow (with Clerk active)

1. Browser hits a route in the `(authed)` group.
2. Root `middleware.ts` uses `clerkMiddleware()` to resolve a session.
3. Server Component calls `await getCurrentUser()`.
4. `getCurrentUser()` reads `userId` from Clerk's `auth()`, looks up the local `users` row by `clerk_id`, returns an `AppUser` (`id`, `role`, `campusId`, `personId`).
5. Any permission-sensitive call uses `requirePermission(user, '<perm>', resource?)`.

No application code calls Clerk's user list / profile APIs in the request path. Clerk is used for session verification only.

### Dev-mode stub (no Clerk env vars)

When `CLERK_SECRET_KEY` is not set and `NODE_ENV !== 'production'`, `getCurrentUser()` returns a seeded dev user. Which user is controlled by env var `DEV_AUTH_AS` — one of `admin`, `planner`, `member`. Default: `admin`.

```ts
// src/lib/auth/get-current-user.ts — sketch
export async function getCurrentUser(): Promise<AppUser> {
  if (process.env.NODE_ENV === 'production' || process.env.CLERK_SECRET_KEY) {
    const { userId: clerkId } = auth();
    if (!clerkId) throw new UnauthorizedError();
    return resolveByClerkId(clerkId);
  }
  const devAs = process.env.DEV_AUTH_AS ?? 'admin';
  return resolveDevUser(devAs);
}
```

**Stub expectations:**
- Switching roles = change env var + restart dev server.
- The stub is **not reachable in production** — guard-railed by the `NODE_ENV` check.
- Seed script creates dev users with deterministic IDs.

### Clerk webhook for user sync

- Endpoint: `POST /api/webhooks/clerk`.
- Verifies the Svix signature (`CLERK_WEBHOOK_SECRET`) before parsing.
- Handles `user.created`, `user.updated`, `user.deleted`.
- Creates the local `users` row with `role = 'member'` by default. Admins promote via the admin UI.
- Idempotent — re-delivery is safe (upsert on `clerk_id`).
- Out-of-band failures (Clerk delivered, we failed to persist) are logged; Clerk retries automatically.

See [04-permissions-and-roles.md](./04-permissions-and-roles.md) for the permission matrix and `requirePermission` helper.

## File and attachment handling (R2 / MinIO)

### Design

- **Library:** AWS SDK v3 (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`). R2 and MinIO are both S3-compatible.
- **Single client, env-driven config.** `src/lib/storage/client.ts` reads endpoint, access key, secret, region, and bucket names from env. Dev uses MinIO's localhost endpoint; prod uses R2's endpoint. The rest of the code doesn't know or care.
- **Presigned URLs, not proxy.** The browser uploads and downloads directly to/from storage. The server mints short-lived presigned URLs (5 min upload, 15 min download).
- **Store object keys, not URLs.** DB column is `<entity>.<...>_r2_key` (e.g., `people.photo_r2_key`). URLs are generated at read time based on the current env.

### Bucket strategy

Two buckets:

| Bucket | Visibility | Contents | Access |
|---|---|---|---|
| `<prefix>-public` | Public | Event cover images, non-sensitive avatars | CDN-cached, long TTL |
| `<prefix>-private` | Private | Song charts, documents, sensitive files | Presigned GET, short TTL |

`<prefix>` is the deployment prefix, e.g., `churchapp-prod`, `churchapp-dev`. Dev uses `churchapp-dev-*` MinIO buckets.

### Object key structure

`<entity-type>/<entity-id>/<uuid>-<safe-filename>`

Examples:
- `people/ckl7x/9f3c-profile.jpg`
- `songs/ckl7x/a1b2-chart.pdf`

Rationale: easy to audit per-entity; UUID suffix prevents collisions and guessing.

### Orphan cleanup

Uploads happen *before* DB writes (user uploads, then submits form). This means failed form submits can orphan objects.

MVP strategy: **don't clean up.** Storage is cheap; orphans aren't a correctness issue.

Post-MVP: a scheduled job lists objects older than 24 hours with no matching DB reference and deletes them. Low priority.

### Required env vars

```
# Storage
STORAGE_ENDPOINT=http://localhost:9000      # MinIO in dev, R2 endpoint in prod
STORAGE_REGION=auto
STORAGE_ACCESS_KEY_ID=minioadmin
STORAGE_SECRET_ACCESS_KEY=minioadmin
STORAGE_PUBLIC_BUCKET=churchapp-dev-public
STORAGE_PRIVATE_BUCKET=churchapp-dev-private
STORAGE_PUBLIC_URL_BASE=http://localhost:9000/churchapp-dev-public    # used to construct public URLs
```

Prod replaces these with R2 values (see [06-delivery-plan.md § deployment](./06-delivery-plan.md)).

## Background jobs

**MVP: no queue infrastructure.** Two primitives are sufficient:

1. **`after()` from `next/server`** — for post-response work triggered by a request (send a confirmation, log an audit entry, enqueue a notification). Runs on the same Vercel invocation.
2. **Vercel Cron** — for scheduled work (daily maintenance). Not actually needed for MVP features, but the hook exists.

What we **don't** build now: BullMQ, Inngest, Trigger.dev, SQS — none of them.

**When we'd need a real queue:**
- Large bulk operations (import 10k contacts).
- Delivering SMS / email to thousands of recipients.
- Long-running work that can't fit in a function invocation timeout.

None of those are MVP. Document the decision here so future-us doesn't forget why we started simple.

## Audit logging

### Design

One table (`audit_log`, defined in [02-domain-and-data-model.md](./02-domain-and-data-model.md)). One helper:

```ts
// src/lib/audit/log.ts
export async function audit(params: {
  actorUserId: string;
  action: string;            // e.g., 'serviceplan.deleted'
  entityType: string;        // e.g., 'ServicePlan'
  entityId: string;
  metadata?: Record<string, unknown>;
}): Promise<void>;
```

Called explicitly from the server actions that warrant it. No framework, no decorators, no automatic "log everything" machinery.

### What gets logged (MVP)

From the prompt, but narrowed to what actually ships in MVP:

- `*.deleted` for any soft-deleted entity (people, events, service plans, users).
- `user.role_change` — role promotion/demotion.
- `serviceplan.created`, `serviceplan.deleted`.
- `event.created`, `event.deleted`.
- `serviceplan.assignment_created`, `serviceplan.assignment_deleted`.
- **Not logged:** field-by-field profile edits, read operations, sign-in / sign-out (Clerk handles), routine plan-item add/remove (too chatty — revisit if we need it).

### Guarantees

- **Write-through, not async.** The audit write happens in the same transaction as the action it logs (or inside `after()` if the action itself is not transactional). If the main action fails, the audit entry is not written.
- **Append-only.** No update path. Retention and export are admin-only and deferred to `[LATER]`.
- **Not a substitute for good backups.** Audit log tells you *who did what*. Backups tell you *what the data used to look like*.

## Security controls

MVP-level, not exhaustive:

- **Authorization at the data-access layer.** Every `queries.ts` / `actions.ts` entry calls `requirePermission` — see [04-permissions-and-roles.md](./04-permissions-and-roles.md).
- **CSRF.** Next.js Server Actions include framework-level protection when called as form actions or via the `action` prop. Custom route handlers that mutate state must validate CSRF explicitly or require a session token + Origin header check.
- **Zod at every trust boundary.** Server actions, route handlers, webhook handlers.
- **Webhook signature verification.** Clerk webhook verifies Svix signature before trusting the payload.
- **Rate limiting.** Deferred for MVP. Add Vercel Edge Middleware rate limits before public sign-up is enabled.
- **Input escaping.** React escapes by default. Never use `dangerouslySetInnerHTML` with user input. If rich text is ever needed (song lyrics, etc.), sanitize on write (DOMPurify on server) rather than on read.
- **SQL injection.** Not possible through Prisma's query API. If we ever reach for `$queryRawUnsafe`, wrap it carefully.
- **Secrets.** `.env.local` is git-ignored. Production secrets live in Vercel's env UI, never in the repo.
- **No PII in logs.** Audit log `metadata` should carry IDs, not names/emails.
- **HTTPS.** Assumed in production (Vercel). Local dev is HTTP.

## What we are deferring (and why)

A consolidated list of "not-yet" decisions in one place, so future-us can verify none have slipped in:

| Thing | Why deferred | Trigger to reconsider |
|---|---|---|
| Background job infrastructure (BullMQ/Inngest/Trigger) | `after()` + cron cover MVP | First bulk op (import) or messaging feature |
| Structured logging (Pino / OTel) | Console + Vercel logs suffice | Real user traffic, or first postmortem |
| Error monitoring (Sentry) | Premature; MVP has no real users | First beta user |
| Email delivery (Resend) | No MVP feature needs it | Notifications, password reset outside Clerk |
| Rate limiting | Not public yet | Public sign-up or high-traffic API endpoints |
| Search infrastructure (Algolia/Typesense/Postgres FTS) | Directory < 10k people, `ILIKE` fine | Either above 10k or slow queries |
| Real-time updates (WebSockets / SSE) | No collaborative editing in MVP | Drag-and-drop or multi-user plan editing |
| Client-side data-fetching library | Server components + actions sufficient | A page with lots of interactive data |
| Feature flags | No need yet | Staged rollouts or A/B tests |
| Orphan file cleanup | Objects are cheap | Noticeable storage cost or compliance ask |

## Environments

| Env | Postgres | Storage | Auth | Hosting |
|---|---|---|---|---|
| Local dev | Docker Postgres | MinIO (Docker) | Dev stub (or Clerk dev instance if env set) | `next dev` |
| Preview | Neon (branch db) | R2 | Clerk dev instance | Vercel preview |
| Prod | Neon | R2 | Clerk prod instance | Vercel prod |

`docker-compose.yml` at repo root brings up Postgres + MinIO for local dev.

## Open architectural questions

These are decisions we are **not making now** because MVP doesn't force them. Listed so they don't hide.

1. **Neon branching per preview deploy.** Nice, not MVP. Set up when the first preview URL is shared with someone other than the builder.
2. **Tenant-style data export.** If a future "move to another system" need arises, we'll need a structured export. Not now.
3. **Observability stack.** Which tracing / metrics system (OpenTelemetry into where?) — revisit when there's anything to observe.
4. **Kids check-in device ergonomics.** Attendance module is post-MVP, but the UX for kiosk mode will shape a few table decisions when we get there.
5. **Mobile app.** Out of scope indefinitely. If it becomes a thing, the current server-action-based stack will need a JSON API layer or tRPC added.
