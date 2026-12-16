# Softech Bangladesh - project instructions (V4.0)

Read Master_SRS_V4.md, UI_Menu_and_CRUD_V4.md and Database_Design_V4.md in full. Preserve all 36 modules and 471 baseline requirements and V4 UX/DB constraints. Do not build all modules at once.

## Mandatory stack and constraints
Laravel + MySQL + React + TypeScript + Inertia + Tailwind CSS + Vite; single modular monolith/repository; no Redis/Horizon, no native mobile app; browser-first processing; Python, GPU, local model, external AI and desktop print agent optional and feature-flagged only. All workflows use minimal AI and have deterministic/manual fallback. DB sessions/cache/queues. Use Composer/lockfiles, check versions and licenses. No unauthorized scraping or real voter data in development.

## UI rules
Bangla default, English switch, translation parity. Serve people with limited schooling: simple words, icon + text, 44px critical targets, clear labels, six quick actions and maximum two levels in nav. Public, client, shop admin and platform admin layouts separate. Never show technical jargon/stack traces. Keep source-controlled menu manifests and server permissions. Use Tailwind shared components; no mixing Blade/Livewire admin UI into React without approval.

## Schema-first + CRUD
Approve domain schema and FK/index plan first, create migrations, then reusable generator. Ibex dev-only/API scaffold is optional after compatibility PoC; native React/Inertia generation not assumed. Implement proposed app:crud command with dry-run, explicit manifest, no overwrite and security/test stubs. Do NOT route generic create/update/delete for payments/ledger/stock/subscriptions/permission grants/private sharing/election. Use explicit services/action classes and idempotency. No arbitrary CRUD endpoint, no per-tool table. Use normalized schema, controlled immutable snapshots and composite tenant foreign keys. No extra table without documenting why; never sacrifice integrity to meet a table count.

## N+1 and safety
Enable preventLazyLoading in dev/CI, eager-load per screen, use withCount/withSum/aggregates, paginate, scoped queries, measured indexes and query-count regression tests. Enforce tenant membership, branch, entitlement and policy on all web/API actions. Derive tenant_id only from authenticated server context. File storage private and expiring; avoid sensitive data in logs, local persistence and external AI. Synthetic datasets only. No voter targeting, profiling, turnout tracking or centralized voter data. Legal approval required before restricted neutral printing.

## Workflow
For every module: identify requirement IDs; deliver migration diff and ERD change; design bn/en screens; implement validated DTO, policies, actions, route tests and UI; run PHP/Pest, TypeScript, translation parity, Playwright and query count; document risks and migration rollback; get acceptance before next dependency. Confirm customer-facing copy with pilot users. Do not mark unimplemented functionality complete. Ask before adding new technology or changing approved scope.
