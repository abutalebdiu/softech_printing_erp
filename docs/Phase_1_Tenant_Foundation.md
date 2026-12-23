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
- At this schema checkpoint the temporary MySQL server was shut down after testing. The working application's `.env` selected its existing SQLite database. The initial hosted CI run later passed both SQLite and MySQL jobs.

## Phase 1 implementation order

1. The branch access rule is approved. The first Laravel migrations and MySQL/SQLite constraint tests are in the workspace. [Schema tests](../softech_printing_erp/tests/Feature/TenantFoundationSchemaTest.php)
2. Account fields, sign-in, signed email verification, server-side branch selection, audited owner onboarding, and platform shop verification are implemented. The `/app` branch query restricts results to active tenants, memberships, and branches. It discards a saved branch when access is revoked.
3. Versioned plans, session-scoped module entitlements, and audited shop trials are implemented.
4. Service categories and service pricing are implemented. Shop owners with an effective M02 entitlement can manage their catalog from the selected workspace.
5. Branch management, staff invitations, membership changes, and branch management permissions are implemented.
6. Manual payment review, paid subscription activation, and manual renewal are implemented. Live gateway integration remains open pending provider selection.

### Account access verification

The account migration and the earlier tenant migrations were applied to the working SQLite database after taking a verified SQLite backup. On a disposable MySQL 8.4.13 database, verification state and existing password hashes were preserved through migrate, rollback, and re-migrate. The feature suite covers account activation, suspension, rate limits, branch exclusions, and removing stale branch selection.

### Shop owner onboarding

`FR-01-01`, `FR-02-04`, and `FR-02-06` share one registration transaction. It writes a `pending` tenant, its first branch, the registrant's all-branch membership, a tenant-specific Spatie `owner` role and assignment, and one `tenant.registered` audit event. The event records the lifecycle state and internal references. The owner can view the registration while the tenant is pending. Active shop workspace access continues to require an active tenant.

```mermaid
erDiagram
    TENANTS ||--o{ ROLES : scopes
    TENANTS ||--o{ MODEL_HAS_ROLES : scopes
    ROLES ||--o{ MODEL_HAS_ROLES : assigns
    USERS ||--o{ MODEL_HAS_ROLES : receives
    TENANTS o|--o{ AUDIT_LOGS : records
    USERS o|--o{ AUDIT_LOGS : acts
```

The migration uses the Spatie 8 team tables with `tenant_id` references. `audit_logs` links each entry to its tenant and actor and indexes the tenant event history and subject. Request handlers append events. Registration reads check both current tenant membership and the owner assignment for that same tenant. The feature tests cover validation, scope, retries, and transaction rollback when audit recording fails. [Permission migration](../softech_printing_erp/database/migrations/2026_12_16_183458_create_permission_tables.php), [Audit migration](../softech_printing_erp/database/migrations/2026_12_16_183459_create_audit_logs_table.php), [Onboarding tests](../softech_printing_erp/tests/Feature/ShopOnboardingTest.php)

The full 29-test suite passed locally on SQLite and MySQL 8.4.13. MySQL migrate, rollback, and re-migrate preserved an existing tenant fixture. Local Chrome verified draft preservation on language change, the pending registration receipt, and that the pending branch stays out of the workspace. Both migrations were applied to the working SQLite database after a verified backup.

### Platform shop verification

`FR-01-02` uses the dedicated `users.platform_shop_reviewer` capability. This additive column avoids a separate authorization table and keeps platform review independent of Spatie tenant roles. `two_factor_secret` is encrypted, `two_factor_confirmed_at` records first successful confirmation, and `two_factor_last_used_step` prevents accepting the same authenticator time step twice. Reviewing shop applications requires an active, email-verified reviewer, a current 15-minute second-factor session, and explicit confirmation of the shop details. Rotating the authenticator key or revoking review access invalidates the confirmation.

`pending → active` sets `verified_at` and appends `tenant.verified` in one transaction. An already verified shop keeps its original verification time and event when a request is retried. The owner can see the active registration and its available branch in the workspace. Console grants, rotations, and revocations are separately audited without storing authenticator keys in the event data. [Admin setup](../softech_printing_erp/README.md#platform-shop-review)

The 37-test suite passed locally on SQLite and MySQL 8.4.13. MySQL migrate, rollback, and re-migrate preserved the existing account fixture and granted no review capability by default. Local Chrome passed sign-in, authenticator confirmation, application review, and approval. The working SQLite migration was applied after a verified backup.

### Plans, trials, and module access

This slice covers plan publication, module selection, and trial activation for `FR-01-06` through `FR-01-08`. A plan manager uses a dedicated platform capability and the existing authenticator challenge. The plan manager specifies terms, price, included modules, branch and staff limits, storage, and the optional trial length. Plan codes identify published versions. Retiring a plan closes it to new trials. A new version uses a new code.

```mermaid
erDiagram
    PLANS ||--o{ PLAN_MODULES : includes
    PLANS ||--o{ SUBSCRIPTIONS : supplies
    TENANTS ||--o{ SUBSCRIPTIONS : owns
```

The schema extends the approved plan fields with `trial_days` to configure free trials. SQLite stores the price as decimal text to preserve precision and MySQL uses `DECIMAL(18,2)`. `users.platform_plan_manager` is an additive, default-off capability. The module catalog covers the standard plans; the separately gated M09 module is outside standard plan entitlements. Rollback removes the capability column and drops subscriptions, plan modules, then plans. Once subscriptions exist, plan a forward change or take a verified backup before rollback.

An owner starts one trial for the selected shop after branch access, current membership, and its owner role are resolved. Activation locks the tenant, checks for an existing term or trial, and checks the plan's branch and staff capacity. It saves a fixed snapshot of the names, price, limits, and modules with an audit event. Trial access ends at the stored cutoff. The session-scoped `GET /api/v1/modules` returns the current plan's module codes for the selected accessible branch. A module's own routes must still enforce its role and branch permissions. [Local plan setup](../softech_printing_erp/README.md#plans-and-trials)

Use `composer check` for local checks with in-memory SQLite. Verify MySQL-specific migrations and tests against a separate disposable local MySQL 8.4 database. The bundled XAMPP database uses MariaDB. [Local checks](../softech_printing_erp/README.md#checks)

The 45-test suite passed locally on SQLite and MySQL 8.4.13 with 451 assertions on each. MySQL migration, rollback, and re-migration preserved the existing account fixture. Local Chrome verified the authenticator challenge, plan publication, branch selection, trial activation, and the resulting module response. The working SQLite database received the four additive migrations after a verified backup. The default plan manager list and plan catalog are empty until an operator configures them.

### Service categories and pricing

This slice implements the shop catalog for **FR-02-08** and **FR-02-09**. An owner selects an accessible branch of a verified shop with M02 in its current subscription, then opens **Services and pricing**. The catalog belongs to the whole shop. Routes bind the shop slug to the currently selected branch so that a stale form from another shop cannot submit to the current one. Category and service forms accept Bangla and English names and Bangla or English digits for numeric input. Prices support an exact BDT amount per page, sheet, item, job, or hour.

```mermaid
erDiagram
    TENANTS ||--o{ SERVICE_CATEGORIES : owns
    TENANTS ||--o{ SERVICES : owns
    SERVICE_CATEGORIES ||--o{ SERVICES : groups
```

The two migrations add tenant-unique codes and a composite foreign key from `services(tenant_id, category_id)` to `service_categories(tenant_id, id)`. The service price uses `DECIMAL(18,2)` on MySQL and decimal text on SQLite. Catalog writes and their audit logs share a transaction. An active service needs an active category. Move or archive a category's services before archiving the category. Restoring keeps the original ID and price and returns the record as inactive. The customer-visibility field is stored for the future storefront, and pricing rules remain reserved for a later pricing workflow.

The `app:crud` command uses a versioned manifest and stub to generate the validated field definitions for the two approved catalog resources. It supports dry-run and refuses to overwrite files. Explicit catalog routes, access policy, write actions, and shared React pages implement the workflow. [Local catalog setup](../softech_printing_erp/README.md#service-catalog)

On SQLite and MySQL 8.4.13, all 54 tests and 625 assertions passed. Service lists used three catalog queries at both 25 and 100 stored rows. Local Playwright on Chrome at 360 pixels checked the language switch with an unsaved draft, category and service creation, prices, archive, and restore. MySQL rollback dropped services before categories and preserved the existing test account. The working SQLite database received both migrations after a verified backup. Once catalog records exist, plan a forward change or verify a backup before rolling back the two tables.

### Branches, staff, and roles

This slice covers **FR-01-05** and **FR-02-04** through **FR-02-07**. **Shop settings** requires the selected workspace, active membership, current M02 entitlement, and a tenant role with access. An owner creates, edits, archives, and restores branches and manages staff. A manager can view and edit the details of branches in their assigned scope. Operator, cashier, and accountant roles are assignable for the workflows that will use them. Staff management and branch creation, archive, and restore require the owner role.

The owner invites an existing verified account. The invitation appears in that account's workspace, where the recipient accepts or declines it. The membership uses the approved single-branch or all-active-branches rule. Suspension and revocation invalidate branch access on the next request. Revocation removes the tenant's role assignment. The initial owner role is protected. The tenant row serializes capacity and membership changes. The current subscription snapshot counts unarchived branches and active or invited memberships, including the owner. An archived branch retains its code and ID, and a branch with active or invited staff assigned specifically to it must be cleared before archive.

This slice reuses `branches`, `memberships`, the Spatie roles and permissions tables, and `audit_logs` with the existing tenant and branch links. The data migration registers two branch permissions for the tenant manager role. Its rollback removes those permission entries and their grants. Branches, memberships, assigned roles, and audit history continue to use the existing schema. [Spatie team permissions](https://spatie.be/docs/laravel-permission/v8/basic-usage/teams-permissions)

SQLite and MySQL 8.4.13 each passed 61 tests and 799 assertions. The staff list used three roster queries with one and with 27 memberships. MySQL migration, rollback, and re-migration preserved the existing manager role and correctly backfilled its branch permissions. Local Playwright at 360 pixels verified a language switch with unsaved branch details, branch creation, the invitation and acceptance flow, a scoped manager edit, and immediate suspension. The working SQLite database received the data migration after a verified backup.

### Paid subscription activation and renewal

This slice implements the manual workflow for **FR-01-09**. From the selected shop, its owner submits a reference for a payment made through an agreed channel. A platform billing reviewer matches the shop, receipt reference, and exact BDT amount against the external payment record and confirms with the authenticator. The billing capability defaults off and is separate from shop review and plan management. A reviewer cannot decide a payment they submitted or a payment from a shop they own. Provider selection, live gateway checkout (**FR-01-10**), and recurring debits remain open.

```mermaid
erDiagram
    TENANTS ||--o{ SUBSCRIPTIONS : owns
    TENANTS ||--o{ SUBSCRIPTION_PAYMENTS : owns
    USERS ||--o{ SUBSCRIPTION_PAYMENTS : submits
    SUBSCRIPTIONS ||--o| SUBSCRIPTION_PAYMENTS : settles
```

A request creates a pending subscription with a copy of the published plan. Pending terms grant zero module access. Payment review, the term dates and state, and the audit event are saved in one transaction. Tenant-row locking serializes launches and renewals. Tenant-scoped idempotency keys protect repeated submission, and the unique provider/reference pair applies once a receipt is approved. The separately stored submitted reference lets reviewers investigate competing claims before one becomes a verified payment. The payment table uses a composite tenant/subscription foreign key. The price uses decimal text in SQLite and `DECIMAL(18,2)` in MySQL. [MySQL unique indexes](https://dev.mysql.com/doc/refman/8.4/en/create-index.html)

An approval starts the purchased term immediately when the shop has zero current coverage. Otherwise it schedules one paid term at the current coverage cutoff and preserves the current trial or paid days. The quoted price, term, and modules remain fixed even when the published plan changes. Branch and staff limits are rechecked during approval, and a scheduled term constrains capacity increases before rollover. Rejection preserves the request in history and leaves the shop's coverage as it was. The audit entries record internal identifiers and outcomes. [Local billing setup](../softech_printing_erp/README.md#subscription-payments)

All 70 tests and 1,025 assertions passed on SQLite and MySQL 8.4.13. MySQL migration, rollback, and re-migration preserved a prior account and trial, with the new capability defaulting off. Playwright at 360 pixels covered the bilingual payment form, authenticator, mismatched amount, immediate activation, and queued renewal. The working SQLite database received both migrations after a verified backup. The rollback drops payment history and the reviewer capability. Use a forward fix when paid terms already depend on that history.

### Platform dashboard and shop lifecycle

This slice covers **FR-01-03** and **FR-01-04** and adds no migration. It reuses `tenants.status`, `memberships` and `audit_logs`.

Any platform account with a granted capability and a current authenticator session can open `/admin`. The dashboard shows only the figures the account's capabilities allow. Shop reviewers see shop counts by status, registrations in the last 30 days and the ten most recent lifecycle events. Plan managers see the active plan count and the trial, paid and expiring subscription counts. Billing reviewers see the pending payment count and the amount collected this month. The dashboard uses aggregate queries and does not read customers, jobs or invoices.

A shop reviewer can change a shop's state with a written reason of 5 to 500 characters. The allowed transitions are fixed in `ShopLifecycle`.

| Action | From | To | Audit event |
| --- | --- | --- | --- |
| Suspend | `active` | `suspended` | `tenant.suspended` |
| Reactivate | `suspended` | `active` | `tenant.reactivated` |
| Archive | `suspended` | `archived` | `tenant.archived` |

Each change locks the tenant row and appends its event, with the previous state, new state and reason, in the same transaction. Repeating a change that has already happened is accepted without a second event. A change from any other state is refused with `409`. A reviewer who holds an active or suspended membership in the shop cannot decide its state. An invitation alone does not count, so an owner cannot shield a shop by inviting every reviewer.

Suspension removes workspace access and closes the shop's upload links on the next request. Subscription days keep counting while a shop is suspended. Reactivation returns the shop to `active`, and its subscription then decides which modules it can use. [Platform review guide](../softech_printing_erp/README.md#platform-shop-review), [Lifecycle rules](../softech_printing_erp/app/ShopLifecycle.php), [Lifecycle tests](../softech_printing_erp/tests/Feature/ShopLifecycleTest.php), [Dashboard tests](../softech_printing_erp/tests/Feature/PlatformDashboardTest.php)

Verified on 23 December 2026: the full suite passes on SQLite in memory, and in GitHub CI on SQLite and on MySQL 8.4 (migrate, rollback and migrate again on an empty database). Chrome checked suspend, reactivate and archive in Bangla and English at 360 and 1280 pixels on a synthetic database, with the reason saved in each audit event. That check found the platform menu's "Shops" link 3 pixels too narrow, and it is fixed. The check is a local script, not a stored browser test, and no screen reader or physical phone was used.
