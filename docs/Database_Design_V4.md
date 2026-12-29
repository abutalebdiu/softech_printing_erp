# Database design - MySQL 8.4 LTS

**V4.0 | Field-level logical design and migration contract | 16 December 2026**

## 1. Design principles

Use a single MySQL database and a shared schema with tenant_id boundaries (no DB per tenant initially). MySQL InnoDB, utf8mb4, a tested Unicode collation; codes use stable ASCII, business text Unicode, phone digits stored in E.164, BDT DECIMAL(18,2), quantities DECIMAL(14,3), UTC DATETIME with application display Asia/Dhaka. Use BIGINT UNSIGNED primary keys internally, opaque random public references and verification on public links. No PII in URLs. Store image, PDF, templates and backup objects in private storage; database stores metadata and references, not binaries.

Normalize to 3NF for relational data: atomic columns; each non-key fact belongs to its entity; no copied customer profile in each job; no repeated categories, printer types, payment method tables for a tiny fixed enum. Deliberate snapshot of price, display name and tax when quote/invoice is issued is a historical fact, not a duplicate mutable master. Controlled tenant_id redundancy on child rows is a security/indexing measure. Derived totals are calculated centrally or stored only as immutable posting snapshots; reconcile against source lines. Never store comma-separated IDs or foreign keys in JSON. JSON is allowed for bounded non-relational settings, editor canvas, template field schema, optional output parameters and versioned rules only; query/filter/accounting fields must be typed columns. No EAV table and no generic catch-all transaction table.

For table count, start with the core below. Advanced modules add the extensions only when implemented. Browser-only edits require no permanent project, history or per-tool table; optional saved work uses one shared projects table. Menus, language labels, static module codes, enum values and fixed permission seed definitions are source-controlled. Framework/package tables counted separately. The table count is a design budget, not a cap at the expense of referential integrity.

## 2. Notation and shared contracts

PK = BIGINT UNSIGNED primary key id unless indicated. T = tenant_id BIGINT UNSIGNED NOT NULL FK tenants.id. TS = created_at/updated_at DATETIME (UTC). A = archived_at nullable; preserve referenced historical data. FK(x) = BIGINT UNSIGNED foreign key to x.id. Optional fields have ?. Other fields NOT NULL unless stated; vN = VARCHAR(N), text = TEXT, json = JSON, bool = BOOLEAN, d = DATETIME, date = DATE, money = DECIMAL(18,2), qty = DECIMAL(14,3), int = INT UNSIGNED, hash = BINARY(32) or CHAR(64) SHA-256 consistently. UQ = unique key, IX = index. Status/ type values use v24 + server enum and approved database CHECK where stable. TS omitted on append-only records may use created_at only.

Every tenant-owned parent has UQ(tenant_id,id) plus PK(id) to support composite foreign keys. Child reference to tenant-owned parent uses FK(tenant_id,parent_id) → parent(tenant_id,id) even for nullable links. The important branch scoped chain additionally validates same branch in policies and, where meaningful, composite FK(tenant_id,branch_id,parent_id) referencing the parent's matching unique triple. Branch IDs always scoped. A child without tenant_id is limited to immutable internal package pivot with parent checks; all business child rows here include T. Use RESTRICT for financial, consent and audit links; CASCADE only for pure owned ephemeral drafts/pivots after review. Archive rather than physically delete a referenced master; purge expired files separately. Validate type constraints, ranges, line quantity positive, amount >= 0, valid date ranges and semantic rules in migrations plus services.

### Core business table catalog (phases 1–4)

| Table | Fields (in addition to PK/TS as noted) | Constraints / principal indexes | Module |
|---|---|---|---|
| tenants | slug v100, name_bn v160, name_en v160?, status v24, business_type v32, verified_at d?, settings json? | UQ slug; IX status | M01–02 |
| users | name v120, email v191?, phone v20?, password v255?, locale v5, status v24, email_verified_at d?, phone_verified_at d?, remember_token v100?, two_factor_secret text?, two_factor_recovery_codes text?, two_factor_confirmed_at d? | UQ email, UQ phone; at least one verified identity for active accounts; encrypt 2FA material | M01,M22 |
| branches | T, code v24, name_bn v120, name_en v120?, address text?, phone v20?, status v24, A | UQ T/code; IX T/status | M02 |
| memberships | T, user_id FK(users), branch_id FK(branches)?, all_branches bool, status v24 | UQ T/user; IX user/status; branch required unless all_branches; owner role via permissions package | M01–02 |
| plans | code v32, name_bn v100, name_en v100, price money, term_days int, branch_limit int, staff_limit int, storage_bytes bigint unsigned, status v24 | UQ code; immutable/versioned plan terms at sale | M01 |
| plan_modules | plan_id FK(plans), module_code v8, enabled bool, limits json? | UQ plan_id/module_code; source-controlled M01–M36 catalog; no table for static module names | M01 |
| subscriptions | T, plan_id FK(plans), state v24, starts_at d, ends_at d, trial_ends_at d?, terms_snapshot json, auto_renew bool | IX T/state/ends_at; lock tenant row when activating, only one effective active subscription | M01 |
| subscription_payments | T, subscription_id FK(subscriptions), provider v32, external_ref v120, amount money, currency char(3), state v24, paid_at d?, idempotency_key v80 | UQ provider/external_ref; UQ T/idempotency_key; no card details | M01 |
| usage_logs | T, subscription_id FK(subscriptions)?, module_code v8, metric v32, units qty, occurred_at d, event_key v100 | UQ T/event_key; IX T/module_code/metric/occurred_at; append-only | M01,M16 |
| customers | T, user_id FK(users)?, name v160, phone v20?, email v191?, address text?, A | UQ T/user (nullable); IX T/phone, T/name; no automatic merge on shared family phone | M12,M22 |
| consent_records | T, customer_id FK(customers), purpose v40, decision bool, policy_version v32, occurred_at d, actor_user_id FK(users)? | IX T/customer_id/purpose/occurred_at; append-only; withdrawal is new event | M04–05,M11,M31,M33 |
| service_categories | T, code v32, name_bn v120, name_en v120?, sort_order int, active bool, A | UQ T/code | M02 |
| services | T, category_id FK(service_categories), code v32, name_bn v140, name_en v140?, unit v24, base_price money, is_public bool, active bool, pricing_rules json?, A | UQ T/code; IX T/category_id/active | M02,M17,M23 |
| service_jobs | T, branch_id FK(branches), customer_id FK(customers)?, assigned_membership_id FK(memberships)?, job_no v32, public_ref v64, source v24, status v24, priority v16, due_at d?, completed_at d?, notes text?, version int, tracking_token_hash hash?, tracking_expires_at d? | UQ T/job_no; UQ public_ref; IX T/branch_id/status/created_at/id; IX T/customer_id/created_at | M12,M22,M27 |
| job_items | T, service_job_id FK(service_jobs), service_id FK(services), description_snapshot v200, quantity qty, unit_price money, tax_rate decimal(6,3), discount money, options json? | IX T/service_job_id; approved quote amount frozen on invoice; server validates totals | M12,M23 |
| job_status_logs | T, service_job_id FK(service_jobs), from_status v24?, to_status v24, actor_user_id FK(users)?, note v255?, created_at d, changes json? | IX T/service_job_id/created_at; append-only; a correction before billing has from_status = to_status and says in changes what was altered | M12,M22 |
| upload_sessions | T, branch_id FK(branches), service_job_id FK(service_jobs)?, token_hash hash, pin_hash v255?, expires_at d, max_files int, state v24 | UQ token_hash; IX T/state/expires_at; token scoped/revocable | M11 |
| files | T, customer_id FK(customers)?, service_job_id FK(service_jobs)?, upload_session_id FK(upload_sessions)?, parent_file_id FK(files)?, storage_key v255, original_name v255, mime v100, size_bytes bigint unsigned, sha256 hash?, scan_status v24, sensitivity v24, expires_at d?, deleted_at d?, metadata json? | UQ storage_key; IX T/service_job_id; IX T/customer_id; IX T/expires_at; no public file path | M11,M15,M33 |
| projects | T, branch_id FK(branches), service_job_id FK(service_jobs)?, customer_id FK(customers)?, type v24, title v160, template_version_id FK(template_versions)?, output_file_id FK(files)?, state v24, editor_payload json?, version int | IX T/type/updated_at; typed enum photo, document, CV, design, PDF, album; no sensitive originals in payload | M03–08,M10,M18–21,M26 |
| template_categories | T, code v32, name_bn v100, name_en v100?, active bool | UQ T/code; tenant library; platform template publisher uses dedicated publisher tenant | M07–08,M10,M25 |
| templates | T, category_id FK(template_categories), code v40, type v24, title_bn v150, title_en v150?, status v24, visibility v24, price money | UQ T/code; IX T/category_id/status; platform publication separate reviewed action | M07–08,M10,M25 |
| template_versions | T, template_id FK(templates), version int, file_id FK(files)?, field_schema json, layout_payload json?, locale v5, published_at d? | UQ T/template_id/version; immutable published version | M07–08,M10,M25 |
| tool_presets | T, tool_code v32, code v32, name_bn v120, name_en v120?, parameters json, source_url v255?, verified_at d?, active bool | UQ T/tool_code/code; platform presets published from designated tenant, clone into tenant if customized | M03–06,M17–20,M23–24 |
| invoices | T, branch_id FK(branches), customer_id FK(customers)?, service_job_id FK(service_jobs)?, invoice_no v32, issued_at d, state v24, subtotal money, discount money, tax money, total money, currency char(3), version int, job_slot int?, voided_at d?, voided_by FK(users)?, void_reason v255? | UQ T/invoice_no; UQ T/service_job_id/job_slot (one live invoice for a job; a voided one has no slot); IX T/branch_id/issued_at; IX T/customer_id/state; immutable posted amounts; a wrong invoice is voided, never edited | M13,M22,M34 |
| invoice_items | T, invoice_id FK(invoices), job_item_id FK(job_items)?, service_id FK(services)?, label_snapshot v200, quantity qty, unit_price money, discount money, tax money, line_total money | IX T/invoice_id; historical snapshots; no update after post | M13 |
| payments | T, branch_id FK(branches), invoice_id FK(invoices), method v24, provider v32?, external_ref v120?, idempotency_key v80, amount money, direction v16, status v24, paid_at d?, reversal_of_id FK(payments)? | UQ T/idempotency_key; UQ T/provider/external_ref where non-null (per shop since 27 Dec 2026: each shop has its own wallet and bank account); IX T/invoice_id/status; payment and refund action only | M13,M22 |
| bank_reconciliations | T, payment_id FK(payments), statement_date d, confirmed_by FK(users)?, confirmed_at d | PK T/payment_id (one match per payment); composite FK T/payment_id to payments; match action only; added after the V4 baseline for FR-13-16 so payment and journal rows stay immutable | M13 |
| accounts | T, code v32, name_bn v100, name_en v100?, account_type v24, parent_id FK(accounts)?, active bool | UQ T/code; typed chart of accounts; no cycles | M13 |
| journal_entries | T, branch_id FK(branches), entry_no v32, source_type v24, source_ref v80, posted_at d, memo v255?, reversal_of_id FK(journal_entries)?, idempotency_key v80 | UQ T/entry_no; UQ T/idempotency_key; IX T/branch_id/posted_at; immutable | M13 |
| journal_lines | T, journal_entry_id FK(journal_entries), account_id FK(accounts), customer_id FK(customers)?, debit money, credit money | IX T/journal_entry_id; IX T/account_id/journal_entry_id; exactly one debit/credit positive; balanced entry in transaction | M13 |
| expenses | T, branch_id FK(branches), account_id FK(accounts), description v255, amount money, expense_date date, method v24, state v24, journal_entry_id FK(journal_entries)?, reversed_at d?, reversed_by FK(users)?, reversal_reason v255? | IX T/branch_id/expense_date; journal posted once; a wrong expense is reversed by a second entry, never edited | M13 |
| cash_shifts | T, branch_id FK(branches), cashier_user_id FK(users), opened_at d, closed_at d?, opening_amount money, counted_amount money?, expected_amount money?, state v24 | IX T/branch_id/state; lock branch/cashier scope to avoid duplicate open shift | M13 |
| print_jobs | T, branch_id FK(branches), service_job_id FK(service_jobs)?, file_id FK(files)?, printer_id FK(equipment)?, copies int, settings json, state v24, requested_at d, completed_at d? | IX T/branch_id/state/requested_at; browser output status means sent/confirmed, not physical guarantee | M14,M24 |
| equipment | T, branch_id FK(branches), code v32, name v120, type v24, serial v120?, status v24, warranty_until date?, configuration json?, A | UQ T/code; IX T/branch_id/type/status; printer profile stored here | M14,M30 |
| audit_logs | T nullable for platform actions, user_id FK(users)?, event_code v64, subject_type v40, subject_ref v80, request_id v64, changes json?, created_at d | IX T/created_at; IX T/subject_type/subject_ref; redact PII and secrets, append-only | M01–36 |
| site_pages | T nullable for platform, scope_key v64, slug v120, title_bn v180, title_en v180?, body_bn text, body_en text?, seo json?, state v24, published_at d? | UQ scope_key/slug; scope_key server-derived platform or tenant ID; IX T/state | M01,M36 |
| support_tickets | T, opened_by FK(users), subject v180, state v24, priority v16, assigned_user_id FK(users)? | IX T/state/created_at | M01 |
| ticket_messages | T, ticket_id FK(support_tickets), author_user_id FK(users), body text, created_at d | IX T/ticket_id/created_at; sanitize content | M01 |

All public templates must be published, scrubbed and copied or licensed into a tenant library; do not bypass composite FKs to read another tenant's private record. Migration ordering resolves forward refs (equipment before print_jobs, template_versions before projects). Branch-specific pricing initially comes from services.base_price and versioned rules; add separate price rows only if contract/branch prices become queryable and must be constrained; B2B uses the extension below. One customer can have many orders and invoices. Guest job customer_id may be null for a counter sale, but online guests require verified contact and isolated tracking token (use public_ref plus separate hashed token/expiry on service_jobs if guest tracking is enabled). Do not use public_ref alone as authorization; use signed expiring URL or OTP verified session.

### Optional feature tables (phased, not mandatory at initial install)

| Table | Main columns (PK, T, TS default as above) | Constraints / reuse | Feature |
|---|---|---|---|
| suppliers | T, name v160, phone v20?, email v191?, address text?, A | IX T/name, T/phone | M13 |
| products | T, sku v64, name_bn v140, name_en v140?, unit v16, reorder_qty qty, active bool | UQ T/sku | M13 |
| purchases | T, branch_id FK(branches), supplier_id FK(suppliers), purchase_no v32, total money, state v24, purchased_at d, journal_entry_id FK(journal_entries)? | UQ T/purchase_no; IX T/supplier_id/purchased_at | M13 |
| purchase_items | T, purchase_id FK(purchases), product_id FK(products), quantity qty, unit_cost money | IX T/purchase_id | M13 |
| stock_movements | T, branch_id FK(branches), product_id FK(products), source_ref v80, movement_type v24, quantity_delta decimal(14,3), unit_cost money?, occurred_at d, event_key v80 | UQ T/event_key; IX T/branch_id/product_id/occurred_at; append-only; lock product during issue | M13 |
| online_applications | T, service_job_id FK(service_jobs), job_item_id FK(job_items), official_reference v100?, application_state v24, government_fee money, service_fee money, submitted_at d?, checklist json? | UQ T/job_item_id; no portal credentials or raw NID | M17 |
| quotes | T, service_job_id FK(service_jobs), quote_no v32, version int, state v24, totals_snapshot json, approved_at d?, proof_file_id FK(files)? | UQ T/quote_no/version; header totals snapshot only; quote rows in quote_items | M23,M27 |
| quote_items | T, quote_id FK(quotes), job_item_id FK(job_items)?, service_id FK(services), label_snapshot v200, quantity qty, unit_price money, line_total money | IX T/quote_id; immutable when approved; no embedded foreign-key arrays | M23,M27 |
| production_steps | T, service_job_id FK(service_jobs), equipment_id FK(equipment)?, assigned_membership_id FK(memberships)?, step_code v32, sequence_no int, planned_at d?, state v24, qc_note v255? | UQ T/service_job_id/sequence_no; IX T/state/planned_at | M27 |
| bookings | T, customer_id FK(customers), branch_id FK(branches), service_job_id FK(service_jobs)?, starts_at d, ends_at d, state v24, package_snapshot json, contract_file_id FK(files)? | IX T/branch_id/starts_at; use job and invoice for cost | M26 |
| booking_resources | T, booking_id FK(bookings), equipment_id FK(equipment)?, membership_id FK(memberships)? | exactly one resource; indexed resource/time conflict check via booking | M26 |
| gallery_selections | T, booking_id FK(bookings), file_id FK(files), customer_id FK(customers), selected_at d | UQ T/booking_id/file_id/customer_id | M26 |
| counters | T, branch_id FK(branches), code v24, name_bn v80, name_en v80?, active bool | UQ T/branch_id/code | M28 |
| queue_tokens | T, counter_id FK(counters), service_job_id FK(service_jobs)?, service_date date, token_no int, priority v16, state v24, called_at d?, completed_at d? | UQ T/counter_id/service_date/token_no; IX T/counter_id/state | M28 |
| workflow_definitions | T, code v32, version int, name_bn v120, name_en v120?, validated_rules json, active bool | UQ T/code/version; only allowlisted actions | M29 |
| workflow_runs | T, definition_id FK(workflow_definitions), service_job_id FK(service_jobs)?, state v24, step_state json, scheduled_at d?, idempotency_key v80 | UQ T/idempotency_key; IX T/state/scheduled_at | M29 |
| maintenance_logs | T, equipment_id FK(equipment), type v24, meter int?, cost money, occurred_at d, next_due_at d?, notes v255? | IX T/equipment_id/occurred_at | M30 |
| campaigns | T, title v150, channel v24, audience_rule json, status v24, scheduled_at d?, template_snapshot text | IX T/status/scheduled_at; commercial consent only, no voter records | M31 |
| message_deliveries | T, campaign_id FK(campaigns)?, customer_id FK(customers), provider_ref v100?, state v24, event_key v100, sent_at d? | UQ T/event_key; IX T/customer_id/sent_at; no sensitive message content logs | M12,M31 |
| loyalty_events | T, customer_id FK(customers), event_type v24, points_delta int signed, source_ref v80, idempotency_key v80 | UQ T/idempotency_key; IX T/customer_id/created_at; append-only | M31 |
| deliveries | T, service_job_id FK(service_jobs), method v24, assigned_membership_id FK(memberships)?, fee money, state v24, tracking_ref v100?, otp_hash v255?, proof_file_id FK(files)?, cod_amount money, delivered_at d? | IX T/service_job_id; IX T/state/created_at; no plaintext OTP | M32 |
| file_shares | T, file_id FK(files), token_hash hash, granted_customer_id FK(customers)?, expires_at d, revoked_at d?, download_limit int? | UQ token_hash; IX T/file_id/expires_at | M33 |
| corporate_contracts | T, customer_id FK(customers), contract_no v32, credit_limit money, payment_days int, starts_at date, ends_at date?, terms json | UQ T/contract_no; IX T/customer_id | M34 |
| contract_service_prices | T, contract_id FK(corporate_contracts), service_id FK(services), unit_price money | UQ T/contract_id/service_id | M34 |
| template_sales | T buyer, publisher_tenant_id FK(tenants), publisher_template_version_id bigint, license_snapshot json, amount money, state v24, idempotency_key v80 | composite FK(publisher_tenant_id,publisher_template_version_id) to published template version; UQ T/idempotency_key; explicit cross-tenant licensing service | M25 |
| reviews | T, customer_id FK(customers), service_job_id FK(service_jobs)?, template_sale_id FK(template_sales)?, rating tinyint, comment text?, state v24 | exactly one target; unique customer/target; moderation and right-to-review | M22,M25 |
| reseller_accounts | user_id FK(users), territory v120, referral_code v32, state v24, commission_rules json | UQ user_id; UQ referral_code; platform scope | M35 |
| commissions | reseller_id FK(reseller_accounts), tenant_id FK(tenants), subscription_payment_id FK(subscription_payments), amount money, status v24, payout_ref v80? | UQ reseller_id/subscription_payment_id; explicit tenant FK; platform-scoped permissions | M35 |
| coupons | T nullable (platform coupons), scope_key v64, code v40, discount_type v16, value money, max_uses int?, starts_at d, ends_at d, active bool | UQ scope_key/code; scoped usage under transaction, log redemption via usage_logs | M01,M31 |
| platform_task_logs | tenant_id FK(tenants)?, kind v32, state v24, object_key v255?, started_at d, finished_at d?, safe_metrics json? | IX kind/state/started_at; backup/restore audit, scheduled report run history, optional AI processing metadata | M15,M16,M19,M36 |

Do not represent optional features as free-form records merely to avoid tables. A proper many-to-many relation or immutable version history deserves its table. Separate launch-critical tables (stock if sold in MVP, printer if profiles used, OTP if passwordless) from deferred tables according to pilot. Phase priority and data migrations must follow feature dependencies. Add notification preferences and report schedule configuration to bounded settings only while infrequent and not requiring relational queries; if scheduling many jobs add an explicit schedule table. More table refinements may be required for multi-invoice payment allocation, inventory valuation, vendor payout, advanced financial reconciliation and gallery access. No implementation of these may be declared complete until dedicated constraints approved.

### Framework and package tables

| Table | Migration owner / purpose |
|---|---|
| migrations | Laravel migration tracking |
| password_reset_tokens | Laravel password reset |
| sessions | Laravel database session |
| cache | Laravel database cache |
| cache_locks | Laravel atomic lock |
| jobs | Laravel Database Queue (NOT service_jobs) |
| job_batches | Laravel batch queue |
| failed_jobs | Laravel failed queue |
| roles | Spatie permission; teams configured with tenant/team ID |
| permissions | Spatie permission catalog |
| model_has_roles | Spatie scoped assignments |
| model_has_permissions | Spatie scoped explicit grants |
| role_has_permissions | Spatie role-permission mapping |
| personal_access_tokens | Sanctum only if token API is required |

Table budget: 38 core application tables (37 in the V4 baseline plus bank_reconciliations for FR-13-16) + 13 baseline framework/package tables = 51 total at full core rollout. The first tenant/auth/catalog milestone needs only the relevant subset (tenants, users, branches, memberships, plans, plan_modules, subscriptions, subscription_payments, usage_logs, service_categories, services, audit_logs); add remaining core migrations as relevant flows ship. Advanced scope adds 30 proposed tables, and optional Sanctum adds one, so the indicative full central schema is 81–82 tables. This is a much smaller design than one table per child requirement. Do not create all tables on day one. Use package-provided migrations, not hand-written replicas. Install 13 baseline framework/permission tables, plus optional Sanctum table when necessary; package migrations may vary with selected releases. Spatie teams context set AFTER authenticated tenant membership and before authorization; clear cached relation state on switch and job context reset. Do not use global Role filtering that corrupts permission cache. Membership identifies actor scope; package roles decide permissions. Platform admin has a separate explicit platform capability, checked by middleware, not a null-tenant bypass. Branch scope checked separately. Use DB/file cache only.

### Restricted election module M09 (tables of its own, outside the core budget)

During development use synthetic records only. The authorization and its history stay in `audit_logs`, and printed counts in `usage_logs`. Decided by the product owner on 2026-12-29 (it replaces the earlier rule of local-only data): each authorized shop saves its data on the server. **A written legal review of this storage is still required before it goes live.**

| Table | Holds | Keys and rules |
|---|---|---|
| voter_centres | T, name v150, address v200?, note v200? | UQ T/name |
| voter_lists | T, centre FK?, title v160, note v500?, details json, voter_count, original_path v191?, original_name v191? | FK T/centre; the file is encrypted on the private disk |
| voters | T, list FK, serial?, voter_no v20, name/father/mother/address/birth_date text (encrypted), area v200 | UQ list/voter_no; IX T/list/serial; deleted with the list |
| voter_candidates | T, name v60, role v12, union_name?, ward?, symbol_name?, phone?, address?, heading?, call_line?, vote_date?, note?, photo/symbol/poster longtext (encrypted) | IX T/role/name |
| voter_slip_runs | T, candidate FK?, candidate_name?, user?, options json, slip_count, part_count | choices and counts only, never a voter's name or details |

Lists are deleted when the authorized days are over or the authorization ends (`voter-slips:prune`, hourly). No registry shared between shops, no platform access to voter rows, no political profiling/targeting, no turnout tracking, no national ID numbers or occupations.

## 3. ERD

Core conceptual relationships (additional tables and fields are defined in the catalog).

```mermaid
erDiagram
 TENANTS ||--o{ BRANCHES : owns
 TENANTS ||--o{ MEMBERSHIPS : permits
 USERS ||--o{ MEMBERSHIPS : joins
 PLANS ||--o{ PLAN_MODULES : includes
 TENANTS ||--o{ SUBSCRIPTIONS : subscribes
 PLANS ||--o{ SUBSCRIPTIONS : selects
 TENANTS ||--o{ CUSTOMERS : serves
 SERVICE_CATEGORIES ||--o{ SERVICES : groups
 BRANCHES ||--o{ SERVICE_JOBS : receives
 CUSTOMERS o|--o{ SERVICE_JOBS : requests
 SERVICE_JOBS ||--o{ JOB_ITEMS : contains
 SERVICES ||--o{ JOB_ITEMS : selected
 SERVICE_JOBS ||--o{ JOB_STATUS_LOGS : tracks
 SERVICE_JOBS o|--o{ FILES : references
 SERVICE_JOBS o|--o{ PROJECTS : saves
 TEMPLATES ||--o{ TEMPLATE_VERSIONS : versions
 SERVICE_JOBS o|--o{ INVOICES : bills
 INVOICES ||--o{ INVOICE_ITEMS : contains
 INVOICES ||--o{ PAYMENTS : receives
 JOURNAL_ENTRIES ||--|{ JOURNAL_LINES : balances
 ACCOUNTS ||--o{ JOURNAL_LINES : classifies
 PRODUCTS ||--o{ STOCK_MOVEMENTS : moves
 SERVICE_JOBS ||--o{ PRINT_JOBS : prints
```

Commercial lifecycle: membership and entitlement → service job → line items → invoice → payment → balanced journal → report. Public order and operator counter job share service_jobs. Separate Laravel jobs queue records represent processing work, never sales. Image/document operations share local engines; saved work references file metadata and optional template version. Never create individual tables for image crop, signature resize, PDF merge, PDF split or QR creation.

## 4. Normalization and transaction rules (mandatory)

- 1NF: no comma-separated phone lists, repeated service_1/service_2 fields or array of line-item IDs. Use rows.
- 2NF: invoice item depends on invoice + item identity; plan-module quotas depend on plan and module; customer profile belongs to customers.
- 3NF: service category name not copied into services; branch name not copied into transactions; report sums are queries, not tables for each report. Master changes do not retroactively affect historical invoices; amounts and label snapshots are intentional.
- Invoice creation/posting and receiving payment are separate explicit actions. Use DB::transaction, lock invoice/account scopes, idempotency key, validate permitted state transition, compute outstanding as posted invoices less successful receipts plus refunds. Never use float; use decimal arithmetic/BCMath. Invoice posting debits receivable, credits revenue/tax; receipts debit cash/bank and credit receivable; reversals use compensating entries. No payment deletion. Enforce accounting balance inside transaction and test each event; source_ref and type allowlist validated to valid source, not unrestricted polymorphic writes. User-facing labels hide journal terminology from normal cashiers. Multi-invoice allocations need a dedicated allocation table before consolidated payments are supported. Purchase posting/COGS/inventory valuation requires accountant-reviewed rules.
- Use archived_at rather than deleting referenced rows. File metadata may outlive deleted object only for limited audit; redact file names/PII as permitted. File dedup only inside a tenant and same sensitivity/consent scope, no cross-tenant existence leaks.
- Avoid JSON for permissions, account balances, payment events, inventory, customer or relational associations. Use type-specific CHECK and typed foreign keys. Add a migration only for a real domain entity or unavoidable one-to-many relation; a generated report or free tool is not a table.

## 5. N+1 prevention and MySQL performance

A list of 50 orders should not trigger 1 query for orders + 50 customer queries + 50 branch queries. Always load only visible relation fields and include IDs/FKs. Avoid global eager loading on every model; use per-screen query shapes. Use withCount/withSum for report counts, SQL aggregates for totals, not per-row loops; use pagination and lazy/chunkById for exports, upsert in validated batches. Never load all customer records or documents into memory.

```php
// Tenant context has been resolved and authorized in middleware.
$jobs = ServiceJob::query()
    ->where('tenant_id', $tenant->id)
    ->where('branch_id', $branch->id)
    ->select(['id', 'tenant_id', 'branch_id', 'customer_id',
              'job_no', 'status', 'created_at'])
    ->with(['customer:id,tenant_id,name,phone'])
    ->withCount('items')
    ->orderByDesc('created_at')->orderByDesc('id')
    ->paginate(25)->withQueryString();
// Policy and relationship scope remain mandatory.
```

```php
// AppServiceProvider boot()
Model::preventLazyLoading(! $this->app->isProduction());
// CI/test fails on unexpected lazy loading; log and fix production violations.
```

On demo fixture 25 vs 100 records, list query count must not grow per row. Proposed data-query budgets (exclude fixed auth/session/entitlement lookup and record them separately): 4 queries for paginated jobs, 5 for invoice detail including lines/payments/customer, 8 for dashboard aggregates. Count executed SQL queries in integration tests; compare row counts and verify budgets. No Telescope permanently enabled in production; sampled query timing and slow-query log with PII redaction. Use EXPLAIN/EXPLAIN ANALYZE on safe staging fixtures before tuning. Avoid speculative indexes; matching query shapes:
- service_jobs (tenant_id, branch_id, status, created_at, id) supports filtered queues; add (tenant_id, branch_id, created_at, id) if unfiltered date listing measured slow.
- invoices (tenant_id, branch_id, issued_at) supports date report.
- payments (tenant_id, invoice_id, status) supports due calculations.
- customers (tenant_id, phone) for exact normalized phone lookup; prefix name search, not unrestricted LIKE '%term%' over millions of rows. Evaluate full-text only if measured.
- files (tenant_id, expires_at) and optional global expiry index for purge worker.
- jobs queue package index/available_at behavior verified against lock/wait workload. Separate high-priority short jobs and long exports into named database queues with bounded Supervisor workers.

Index tenant scope first for tenant data; order remaining columns around equality and range predicates. PK/FKs and unique keys before ad-hoc indexes. Do not duplicate indexes with identical left-prefix without evidence. Cursor pagination for deep stable listings, offset pagination for ordinary lists. Cache small, non-sensitive shared config with database/file driver, tenant-qualified keys and TTL; no Redis. Large date reports queued; paginate, filter by branch/date, avoid N+1 and browser memory blowups. Use staging with synthetic representative volume; test concurrent requests, queue latency, query count, backup restore. No partitioning, sharding, views/materialized rollups or search engine until measured need.

## 6. Migration examples and tests

Illustrative Laravel migration FK pattern (parent unique tenant_id/id must exist; use same unsigned column types).

```php
Schema::table('customers', function (Blueprint $table) {
    $table->unique(['tenant_id', 'id'], 'customers_tenant_id_uq');
});
Schema::table('service_jobs', function (Blueprint $table) {
    $table->foreign(['tenant_id', 'customer_id'], 'jobs_customer_tenant_fk')
        ->references(['tenant_id', 'id'])->on('customers')
        ->restrictOnDelete();
});
```

Equivalent MySQL index example (create only if not already covered by migration):
```sql
CREATE INDEX ix_service_jobs_queue
  ON service_jobs (tenant_id, branch_id, status, created_at, id);
```

Test direct SQL FK rejection of tenant-A job linked to tenant-B customer; scoped route tests; membership and branch switch; unique transaction event replay; concurrent invoice sequence; positive units and balanced journal; archive restrictions; deletion/expiry; query count at 25/100 rows; Bengali UTF-8 roundtrip; restore from backup. Migrations are code-reviewed and versioned; schema first then generator then tests. Never run destructive migrations on production without backup, review and rollback plan.

Reference: https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html ; https://dev.mysql.com/doc/refman/8.4/en/explain.html ; https://laravel.com/docs/12.x/eloquent-relationships

**Status:** field-level design and representative migration contract, not an executed MySQL migration set. Business rules, actual package migrations, accounting/tax policy, exact retention and deployment performance remain approval/PoC gates.
