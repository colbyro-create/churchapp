# 01 — Product Overview

## Purpose

A web-based church management application for a **single church**. The product helps staff run Sunday services, manage the people who attend, organize ministries and groups, and (eventually) handle giving, attendance, forms, and messaging. Inspired conceptually by Planning Center, but scoped to one church — there is no multi-tenant story.

This is a **first-time real application build** by the repository owner. Architecture and code style will favor **explicit and maintainable** over clever.

## Current phase

**MVP — Service Planning, end-to-end.**

> "End-to-end" means: a planner can sign in, create a service (an Event with a ServicePlan), build an order of service (songs, segments, scripture, notes, timings), assign people to roles/positions, and a member assigned to that service can sign in and see the plan.

Nothing else is MVP. See **Non-goals** below.

## Primary user personas

Four personas are intentionally scoped. Only the first three are meaningful for MVP; `volunteer` appears later as a distinct role (it is absorbed into `member` for MVP).

| Persona | Description | Representative tasks | MVP role mapped to |
|---|---|---|---|
| **Admin** | Senior staff / ops lead. Owns the system. | Configure campuses, manage users, assign roles, run imports, resolve data issues. | `admin` |
| **Service Planner** | Worship pastor, programming lead, campus pastor. | Create services, build order of service, assign musicians and techs. | `planner` |
| **Volunteer** | Serves on teams (worship, hospitality, kids). Post-MVP: responds to scheduling invitations. | Respond to schedule, see next serving date. | *(post-MVP role)* |
| **Member** | Regular attender. Has a profile, may show up on a plan if assigned, can see services they're part of. | View their upcoming services, manage own profile. | `member` |

## Key workflows (MVP)

1. **Admin provisions the system.** Creates campuses, creates initial users (or they're synced from Clerk), assigns roles.
2. **Planner creates a service.** Selects a campus, date, and time; the system creates an Event plus a ServicePlan.
3. **Planner builds the order of service.** Adds items in order: songs, scripture readings, segments, notes, announcements. Each item has a title, optional duration, optional notes. Items have a position index; reordering is via simple up/down (no drag-and-drop in MVP).
4. **Planner assigns people to positions.** Picks a `TeamPosition` (e.g., "Worship Leader") and assigns a `Person` to fill it. Assignment status defaults to `unconfirmed`.
5. **Member views their plan.** A member who is assigned to a position on a plan can sign in and see the service details, the order of service, and who else is assigned. They can mark their own assignment as `confirmed` or `declined`.

This flow is the **minimum viable service**. Every other module is scaffolded only if/when it's needed to support this flow.

## Non-goals (explicit)

These are features that a reader might assume are in MVP. They are not. Listing them by name so future-me doesn't sleepwalk into building them.

**Not in MVP service planning specifically:**
- Plan versioning, history, or "restore to earlier version."
- Plan templates ("Sunday Morning Template").
- Recurring services (weekly Sunday auto-create).
- Notifications to assigned people (email, SMS, push). Assignments are visible on login, nothing is sent.
- Drag-and-drop reordering of order-of-service items. Manual position numbers / up-down only.
- Per-plan permission overrides (e.g., "this one plan is only visible to X").
- Calendar/ICS export.
- Schedule conflict detection ("this person is already serving that weekend").

**Not in MVP at all:**
- Volunteer scheduling across multiple events (sign up for a month).
- Attendance and check-in (including kids check-in).
- Donations / giving (including any financial integration — Stripe, etc.).
- Forms and workflows.
- Messaging (email or SMS campaigns).
- Reporting dashboards beyond a basic "list of upcoming services."
- Attendance CSV import, Planning Center migration, any bulk import tooling.
- Mobile apps (web-only; mobile browser support is expected but not prioritized).
- Offline mode.
- Search infrastructure beyond basic Postgres `ILIKE` filters.
- A public-facing church website. This is a staff + member tool.

## Future phases (sequence)

Order is suggested; priorities may shift. Each phase assumes the previous phases are in production and stable.

| Phase | Focus | Why next |
|---|---|---|
| MVP | Service planning end-to-end | Core operational need |
| P1 | People directory + households + campuses as first-class | Every later module depends on rich Person data |
| P2 | Groups and ministries | Foundation for volunteer scheduling and permissions |
| P3 | Volunteer scheduling (multi-event) | Natural extension of service-planning assignments |
| P4 | Attendance + check-ins (adult first, kids with guardian codes later) | Operational need for Sunday mornings |
| P5 | Donations / giving | Requires legal + processor integration — highest-risk module |
| P6 | Forms and messaging | Nice-to-have but non-critical |
| P7 | Reporting | Only after enough data exists to report on |

## Assumptions

These are working assumptions — if any turn out to be wrong, the affected decisions should be revisited.

1. **Single church, single org.** No multitenancy. If the product ever needs to serve multiple churches, that's a rewrite.
2. **Multiple campuses are possible but rare.** Model as first-class; expect 1–3 campuses in practice.
3. **English only** for MVP. Internationalization is a future concern, not designed-for now.
4. **US-centric formats** (date, currency, phone) for MVP.
5. **Small-to-medium church scale.** Up to ~10,000 people in the directory. Below this threshold, Postgres `ILIKE` search and unindexed joins are fine; no search infrastructure needed.
6. **Web-first.** No mobile app. Mobile browser works but isn't the design target.
7. **Staff primarily use the app on desktop** (admin, planner). Members may use mobile browser to check their assignments.
8. **The repo owner is a first-time real-app builder.** Favor explicit code, good docs, small reviewable PRs. Avoid premature abstraction.
9. **Deployment is deferred.** Local-first development. External services are introduced only when a feature demands them.

## Success criteria for MVP

MVP is done when:

1. A fresh engineer can check out the repo, run `docker compose up`, run `pnpm install && pnpm db:migrate && pnpm db:seed && pnpm dev`, and log in as a seeded admin.
2. That admin can create a service for next Sunday, build a 6-item order of service, and assign 3 people to positions.
3. A seeded member user can log in, see the plan, and mark their assignment `confirmed`.
4. The server rejects unauthorized access at the data layer (not just the UI).
5. A deterministic seed script produces the same dev fixtures every run.
6. Unit tests cover the permission helper. Integration tests cover the MVP service-plan mutation paths. One Playwright smoke test covers "planner creates a plan, member confirms assignment."
7. `CLAUDE.md` and the six planning docs are current.

If any of those fail, MVP is not done.
