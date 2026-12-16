# Phase 1 — Tenant foundation schema

The V4 branch access model was approved on 16 December 2026. This is the first schema slice of Phase 1. It covers the database boundaries needed for tenant registration, lifecycle, shop profile, branches, and staff membership (`FR-01-01`, `FR-01-04`, `FR-02-01`, `FR-02-04`, `FR-02-05`). It prepares the tenant boundary for the roles and policies in `FR-02-06` and `FR-02-07`. Workflow acceptance remains part of their corresponding implementation slices. [V4 requirements](Master_SRS_V4.md#3-functional-requirements-and-child-modules)

## First migration batch

The migrations reuse the existing `users` primary key and create `tenants`, `branches`, then `memberships`. On MySQL, foreign-key columns use the same unsigned BIGINT type as their referenced IDs. The target uses InnoDB, `utf8mb4`, and UTC timestamps. [V4 database catalog](Database_Design_V4.md#core-business-table-catalog-phases-14), [Tenant migration](../softech_printing_erp/database/migrations/2026_12_16_175358_create_tenants_table.php), [Branch migration](../softech_printing_erp/database/migrations/2026_12_16_175359_create_branches_table.php), [Membership migration](../softech_printing_erp/database/migrations/2026_12_16_175401_create_memberships_table.php)

| Table | Fields and initial state | Keys and behavior |
| --- | --- | --- |
| `tenants` | `id`, `slug` (100), `name_bn` (160), optional `name_en` (160), `status` (24, initially `pending`), `business_type` (32), optional `verified_at`, optional JSON `settings`, UTC `created_at` and `updated_at`. | Primary key `id`, unique `slug`, index `status`. Normalize `slug` to lowercase ASCII before storing it. `settings` holds presentation and shop preferences. Roles and entitlements use their own model. |
| `branches` | `id`, `tenant_id`, `code` (24), `name_bn` (120), optional `name_en` (120), optional `address` (text), optional `phone` (20), `status` (24, normally `active`), optional `archived_at`, UTC timestamps. | FK `tenant_id → tenants.id` with `RESTRICT`. Unique `(tenant_id, id)` for child references. Unique `(tenant_id, code)` for branch lookup. Index `(tenant_id, status)` for tenant branch lists. Codes are normalized before storing and remain reserved on archive. |
| `memberships` | `id`, `tenant_id`, `user_id`, optional `branch_id`, `all_branches` (boolean), `status` (24, initially `invited` for staff), UTC timestamps. | FKs `tenant_id → tenants.id` and `user_id → users.id` with `RESTRICT`. Unique `(tenant_id, id)` for child references and `(tenant_id, user_id)` for one membership per shop. Index `(user_id, status)` for workspace selection and `(tenant_id, branch_id)` for the composite branch FK. |

### Branch access decision

Each membership has one named branch or access to all active branches of its own tenant. A revoked or suspended membership has no access once the policies are in place.

- The composite FK `(tenant_id, branch_id) → branches(tenant_id, id)` rejects a branch belonging to another tenant even when its ID exists. The default InnoDB foreign-key actions reject deletion or key changes when a membership references the branch. [MySQL foreign keys](https://dev.mysql.com/doc/refman/8.4/en/create-table-foreign-keys.html)
- The `CHECK` requires `all_branches = 0 AND branch_id IS NOT NULL` or `all_branches = 1 AND branch_id IS NULL`. It is declared during table creation for both test SQLite and MySQL. Laravel actions will also validate requests and resolve branch access. [MySQL CHECK constraints](https://dev.mysql.com/doc/refman/8.4/en/create-table-check-constraints.html)

```mermaid
erDiagram
    TENANTS ||--o{ BRANCHES : owns
    TENANTS ||--o{ MEMBERSHIPS : grants
    USERS ||--o{ MEMBERSHIPS : joins
    BRANCHES o|--o{ MEMBERSHIPS : scopes
```

## Access and onboarding rules

- Proposed tenant states are `pending`, `active`, `suspended`, and `archived`. Branch states are `active` and `inactive`, with `archived_at` for records kept for history. Membership states are `invited`, `active`, `suspended`, and `revoked`. Access requires an active membership and a permitted tenant and branch. Pending tenant access is limited to separately authorized onboarding actions.
- Resolve the current tenant from an authenticated user's membership on the server. Resolve branch selection within that scope. After a switch, reload the role context and ensure cached membership and permissions from the previous tenant cannot be reused. Platform administration uses a separate capability.
- Create the tenant, first branch, owner membership, and owner role in one registration transaction once authorization and audit components are in place. Owner creation is an explicit action. Audited mutations use a restricted list of fields and omit passwords, 2FA material, and tokens.
- Keep the initial `users` migration and existing data intact. In the auth slice, add the approved identity and status fields in additive migrations, audit existing field lengths and verification state before tightening them, and preserve password hashes and IDs. Active accounts must meet the V4 verified identity rule.

## Acceptance and rollback

| Layer | Required test |
| --- | --- |
| MySQL 8.4 migrations | Fresh migrate, rollback in reverse order, and migrate again on a disposable database. Assert that `users` and its existing rows survive rollback of the tenant batch. |
| Schema constraints | The same branch code can exist in two tenants. Duplicate branch codes or memberships within one tenant fail. A membership that points at another tenant's branch fails. Invalid combinations of branch ID and all-branch flag fail. Referenced branches cannot be deleted. |
| Tenant and branch policies | With two synthetic tenants and at least two branches in one tenant, assert that another tenant's resources never appear in lists or detail responses. A scoped employee can access only permitted active branches. All-branch membership remains confined to its own tenant. Suspended or revoked members and archived branches are denied. |
| Role and entitlement policies | After roles and plans are added, simulate requests with membership, branch, permission, and entitlement missing one at a time. Switching tenants or branches must recalculate access. Verify that a non-admin cannot use platform routes. |
| Data and UI | Round-trip বাংলা text in MySQL. When pages are added, verify Bangla defaults and English navigation parity. Test with synthetic names and email addresses. |

Roll back the first batch by dropping `memberships`, `branches`, then `tenants` on the disposable database. For a deployed database with tenant records, prefer a forward migration after reviewing and backing up the data.

### Verification on 16 December 2026

- SQLite and MySQL 8.4.13 each passed the full nine-test suite. The seven new cases cover foreign-key isolation, both invalid branch-scope combinations, tenant-level uniqueness, branch deletion, and Bangla data round-tripping.
- On the disposable MySQL database, the three tenant migrations ran after the starter migrations, rolled back without removing a pre-existing synthetic user, and ran again successfully.
- The temporary MySQL server was shut down after testing. The working application's `.env` still selects its existing SQLite database and the three new migrations are pending there. The hosted CI job has been configured and checked locally for YAML consistency. Its hosted run is pending.

## Phase 1 implementation order

1. The branch access rule is approved. The first Laravel migrations and MySQL/SQLite constraint tests are in the workspace. [Schema tests](../softech_printing_erp/tests/Feature/TenantFoundationSchemaTest.php)
2. Add the account fields, sign-in and verification, server-side tenant and branch context, and audited owner onboarding. Verify the approved Spatie teams package before integrating roles and policies.
3. Add plans, entitlements, subscriptions, and the first service catalog workflow with Bengali and English UI. Keep payment onboarding, coupons, and other follow-up M01 work tracked in the SRS for their approved slices.

The MySQL 8.4 CI job uses an isolated service database for migrations and tests. Local XAMPP currently runs MariaDB. SQLite remains available for fast tests. [CI workflow](../.github/workflows/ci.yml)
