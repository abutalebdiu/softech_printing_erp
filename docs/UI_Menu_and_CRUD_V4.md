# UI, navigation and CRUD specification

**Version 4.0 | Softech Bangladesh | 16 December 2026**

## 1. User-centered design

UX-01: Bangla is the default for first-time visitors; English is always available. Use a persistent বাংলা / English switch on public, customer and administration screens. Change language without losing a draft or returning to home. Persist authenticated preference in users.locale, guest preference in a cookie. Respect the user's selection across tabs, PDFs and notifications.

UX-02: Use one language per screen, except the language switch and necessary terms. Use translation keys rather than translated text in controllers, routes, enums or database codes. Laravel lang/bn and lang/en for backend errors and notifications; resources/js/locales/{bn,en}.json for frontend. Shared CI script checks translation-key parity and rejects untranslated user-facing strings. Dynamic service/template/content names use name_bn and name_en columns; fallback only when missing. Do not duplicate transactional records by language. Keep phone number, IDs and search inputs digit-normalized; accept both Bengali and Latin digits; use ASCII internally. Dates display Asia/Dhaka, storage UTC; BDT is decimal. PDF/print labels follow selected output language; embed and test Bengali font shaping.

UX-03: Intended users include people with little formal schooling or technology experience. Use common spoken Bangla, short sentences, icons plus words, examples, and consistent placements. No acronym-only instructions; show familiar labels like ছবি ছোট করুন rather than Image Compression. Do not infantilize users.

UX-04: Use a clean light theme, white surface, slate text, navy primary (#174EA6), primary action blue, success green and errors red with text/icon. Noto Sans Bengali and Inter/system sans; base 17-18 CSS px for Bangla and 16 px for English, headings 22-28 px. Normal text contrast >= 4.5:1. Primary controls at least 44x44 px, generous whitespace. Visible focus, keyboard operation, proper labels, live status announcements, no color-only states. Target WCAG 2.2 AA, with deliberate larger controls than the AA minimum.

UX-05: Dashboard shows six prominent task cards (not 36 module tiles), recent tasks, and today's summary. Pinned actions per business type. Familiar icon + label. Advanced actions collapse under আরও অপশন / More options, and show only if entitled. Max two menu levels; no hover-only navigation, no tiny icon-only buttons for important actions. Search menu by Bangla/English synonyms.

UX-06: Each everyday tool is a short wizard: 1) ফাইল দিন / Choose file; 2) ঠিক করুন / Adjust; 3) প্রিন্ট বা ডাউনলোড / Print or download. Defaults and example preview first; detailed DPI, crop marks, JPEG quality and pixel controls in Advanced. Show dimensions in simple words, optional editable units. Preview, undo, redo and reset. Always keep the original intact. Provide no-login local preview for free public tools; request registration only when saving or using a quota-limited service.

UX-07: Forms use 1–2 columns on desktop, one on narrow screens. Ask only necessary data; required fields marked; show errors immediately below fields and focus the first invalid field. Draft protection on unsaved navigation; do not persist sensitive local image previews without consent. Larger list view: search, date/state filter, results count, 25 rows, row action menu. Empty state: one next action. Avoid exposing internal codes, SQL errors, JSON, or stack traces.

UX-08: Use clear confirmation for irreversible actions showing the affected record; soft archive where appropriate; posted invoices/payments cannot be edited/deleted. Save emits confirmation and record reference; processing progress and retry/cancel shown. State transitions expressed in words plus color.

UX-09: Responsive web/PWA only, no native mobile app. At 360 px show collapsible nav and stacked cards; at 1024–1440 px persistent sidebar (about 240 px), content pane, no unnecessary horizontal scroll. Editor may use dedicated full-width workspace; keep controls reachable on low-resolution monitors. Print preview PDF uses actual mm and page size. Keyboard shortcuts optional, never required.

UX-10: Persistent Help / সাহায্য contains illustrated micro tutorials, short local language videos, optional sound guidance from recorded clips (no paid AI required), support phone/contact configured by admin. No autoplay audio. A tested keyboard alternative to drag/drop is required.

### Suggested operator microcopy

| Situation | বাংলা | English |
|---|---|---|
| Add | নতুন কাজ | New job |
| Choose a photo | ছবি বাছুন | Choose photo |
| Empty list | এখনো কোনো কাজ নেই। নতুন কাজ শুরু করুন। | No jobs yet. Start a new job. |
| Invalid size | ছবিটি বেশি বড়। ছোট ছবি দিন। | This file is too large. Choose a smaller image. |
| Success | কাজ সেভ হয়েছে। | Job saved. |
| Processing | ছবি ঠিক করা হচ্ছে। একটু অপেক্ষা করুন। | Preparing your image. Please wait. |
| Retry | আবার চেষ্টা করুন | Try again |
| Archive | তালিকা থেকে সরাবেন? পরে ফিরিয়ে আনা যাবে। | Archive this item? You can restore it later. |
| Payment | কত টাকা পেয়েছেন? | How much did you receive? |
| Privacy | কাজ শেষ হলে ফাইল মুছে যাবে। রাখতে চাইলে অনুমতি দিন। | Files expire after the job. Allow storage only if needed. |

## 2. Four entry points, one application

Public marketing and free tools: /bn or /en; shop storefront: /bn/shop/{slug} or /en/shop/{slug}; customer account: /client; shop workspace: /app; platform administration: /admin. Authentication uses one users table, membership verification, scoped customer linkage and server-side authorization. The three authenticated layouts have separate nav and access policies. Designer/reseller accounts use role-specific workspace views; super admin is not a normal shop user. A platform support action requiring access to a tenant must be time-bound, authorized and audited (no silent impersonation).

### 2.1 Public menu and submenu

| বাংলা | English | Submenu / destination | Feature mapping |
|---|---|---|---|
| প্রথম পাতা | Home | কীভাবে কাজ করে / How it works; benefits | M01,M36 |
| ফ্রি টুলস | Free tools | ছবি ও সই / Photo and signature; PDF; বাংলা / Bangla; QR/Barcode; CV; background; NID copy layout | M03–M08,M10,M18–M21,M36 |
| দাম ও প্যাকেজ | Pricing | তুলনা / Compare; trial; FAQ | M01 |
| দোকান খুঁজুন | Find a shop | Optional opted-in public shop directory; search area | M22,M02 |
| সাহায্য | Help | ব্যবহার শিখুন / Tutorials; FAQ; যোগাযোগ / Contact; privacy | M01,M36 |
| লগইন / শুরু করুন | Sign in / Get started | Shop registration; customer sign in; language | M01,M22 |

Homepage first viewport: service search, 4–6 popular tools (Passport photo, signature, PDF, scan, Bangla typing, find shops), simple Start free button and language selector. No dashboard statistics shown to public. Public free tools never expose Voter Slip or private customer files.

### 2.2 Customer portal menu and submenu

| বাংলা | English | Submenu / screens | Modules |
|---|---|---|---|
| আমার পাতা | My home | Active orders; new order | M22 |
| নতুন অর্ডার | New order | ছবি / Photo; প্রিন্ট / Print; CV; document; online assistance; event booking | M22,M17,M26 |
| আমার কাজ | My orders | চলমান / In progress; তৈরি / Ready; আগের কাজ / Past; order details | M12,M22,M27,M32 |
| ফাইল | My files | Upload; approved downloads; request deletion | M11,M15,M33 |
| বিল ও টাকা | Bills & payments | Pay; invoices; receipts; due | M13,M22,M34 |
| আমার তথ্য | My profile | Name, contact, address, language, consent | M22,M31 |
| সাহায্য | Help | Contact shop, FAQ, report issue | M01,M22 |

Guest purchase: choose shop and service → upload only required file → see price and turnaround → confirm phone OTP if enabled → order reference → tracking (unguessable token or verification). Customer sees only own orders, proofs and invoices; no search across all shops or customers. Tracking without login must require scoped signed token, expiry and rate limiting. Do not expose sensitive details in SMS.

### 2.3 Shop admin / operator navigation (maximum two levels)

| বাংলা | English | Submenus (simple labels, English equivalents) | Modules |
|---|---|---|---|
| প্রথম পাতা | Home | আজকের কাজ / Today; দ্রুত কাজ / Quick tools | M02,M12,M16 |
| ছবি ও সই | Photo & signature | পাসপোর্ট ছবি / Passport photo; ছবি ছোট / Resize; সই ছোট / Signature; ছবি ঠিক / Photo lab; ছবি সাজানো / Photo sheet | M03,M18,M19,M24 |
| কাগজ ও PDF | Documents & PDF | আইডি কপি / ID copy; স্ক্যান / Scan; PDF টুলস / PDF tools; ফর্ম পূরণ / Fill a form; লেখা নিন / OCR | M04,M05,M06 |
| লিখুন ও ডিজাইন | Writing & design | CV; আবেদন / Application; বাংলা টুলস / Bangla; ডিজাইন / Design; নমুনা / Templates; একসাথে কার্ড / Bulk cards; বয়স হিসাব / Age | M07,M08,M10,M20,M21,M25 |
| প্রেসের কাজ | Press work | কার্ড সাজানো / Cards on a sheet; বই ও N-up / Booklet; পোস্টার ভাগ / Poster tiles; মেমো বই / Memo book | M08,M24 |
| কাজ ও প্রিন্ট | Jobs & print | নতুন কাজ / New job; কাজের তালিকা / Jobs; ফাইল নিন / QR upload; প্রিন্ট / Print; দাম হিসাব / Print cost; উৎপাদন / Production; সিরিয়াল / Queue | M11,M12,M14,M23,M24,M27,M28 |
| ভোটার স্লিপ (সীমিত) | Voter slips (restricted) | ভোটার তালিকা / Voter lists; ভোট কেন্দ্র / Polling centres; প্রার্থী / Candidates; স্লিপ তৈরি / Make slips; ব্যাকআপ / Backup | M09 |
| অনলাইন সেবা | Online services | চাকরি / Job; পাসপোর্ট / Passport; ভর্তি / Admission; সব আবেদন / All applications | M17 |
| গ্রাহক ও অর্ডার | Customers & orders | গ্রাহক / Customers; অনলাইন অর্ডার / Online orders; ফাইল ভল্ট / Vault; ডেলিভারি / Delivery; অফিস গ্রাহক / B2B; ফটো বুকিং / Photography | M12,M22,M26,M32,M33,M34 |
| টাকা-পয়সা | Money | নতুন বিল / POS; বিল / Invoices; টাকা নিন / Receive; বাকি / Due; খরচ / Expenses; স্টক / Stock; ক্রয় / Purchases; দিনের হিসাব / Closing | M13 |
| রিপোর্ট | Reports | বিক্রি / Sales; আয়-ব্যয় / Income & expense; স্টক / Stock; কর্মী / Staff; প্রিন্ট / Print; বাকি / Due | M16,M13 |
| দোকানের সেটিং | Shop settings | দোকান / Profile; কর্মী / Staff; শাখা / Branch; সেবার দাম / Prices; যন্ত্র / Equipment; ব্যাকআপ / Backup; অটোমেশন / Automation; অফার / Loyalty; প্যাকেজ / Subscription; ভাষা / Language | M01,M02,M15,M29,M30,M31 |

Basic mode groups the above into six pinned cards: পাসপোর্ট ছবি, আইডি কপি, ছবি ছোট, PDF, নতুন কাজ, বিল করুন. Left sidebar can be collapsed; category menu does not expand every section simultaneously. Cashier sees Money + Jobs; operator sees Photo, Documents and Jobs; owner sees all entitled menus. Advanced services shown only when role, plan and release flag allow. M09 is off by default and only visible to individually authorized operators after legal approval; no public search.

### 2.4 Platform super admin navigation

| বাংলা | English | Submenus | Modules |
|---|---|---|---|
| সারাংশ | Overview | Tenant counts, revenue, queue health, incidents | M01,M16 |
| দোকান ও ব্যবহারকারী | Shops & users | Tenants, verification, branches, accounts, platform staff | M01,M02 |
| প্যাকেজ ও টাকা | Plans & billing | Plans, module entitlements, subscriptions, coupons, payment events, quotas | M01 |
| সেবা ও নমুনা | Services & templates | Global presets, approved services/links, template versions, marketplace moderation, legal gated module enablement | M03,M08,M17,M18,M25,M09 |
| এজেন্ট | Resellers | Agents, territories, commissions, withdrawals | M35 |
| ওয়েবসাইট | Website | Pages, SEO, free tools, translation completeness, tutorials | M01,M36 |
| সহায়তা | Support | Tickets, status, authorized tenant support | M01 |
| সিস্টেম | System | Feature flags, queue/failed jobs, backup, audit, retention, optional AI budget, integrations, permissions | M01,M15,M16,M29 |

Designer workspace: My templates, submissions, sales, earnings, profile. Reseller workspace: referrals, subscribed shops, commission statement, withdrawal requests, marketing resources; no general customer data. Tenant and platform menus are separate configuration manifests in code, not hundreds of DB rows; IDs, route, icon, i18n key, module code, permission and feature flag generated from source-controlled definitions. Backend route policy is mandatory even if menu is hidden.

### Basic shop dashboard wireframe

The following is layout guidance, not a finished visual design. Use the chosen locale for all six cards, with English equivalents in the translation catalog.

| Header | Shop name · বাংলা / English · সাহায্য / Help · Account |
|---|---|
| Left navigation | Home, Photo, Documents, Jobs, Money, More; permission-filtered |
| Main row | আজকের বিক্রি / Today's sales; অপেক্ষমাণ কাজ / Waiting jobs; বাকি টাকা / Due |
| Quick row 1 | 📷 পাসপোর্ট ছবি / Passport photo; ID কপি / ID copy; ছবি ছোট / Resize photo |
| Quick row 2 | PDF টুলস / PDF tools; নতুন কাজ / New job; বিল করুন / New bill |
| Below | Recent jobs with name, task, plain-language state and one next action |

On smaller screens each row becomes a two-column grid or a stack. Do not show both languages together in actual production labels (except language selector); the paired labels here define translations.

## 3. Screen and interaction acceptance tests

| Screen | Main action | Required test |
|---|---|---|
| Public free photo tool | Choose photo | Works without account; no upload network request for local operation; mobile browser view |
| Shop dashboard | New job | New operator finds one of six common tasks in 2 clicks |
| Photo workspace | Print | A4/4R actual-size test; manual adjustment and reset; no paid AI |
| Customer order | Confirm | Price visible before confirmation; guest/order ownership enforced |
| Customer CRUD | Save | Search Bangla/Latin digits, required phone format; pagination; duplicate warning not false identity merge |
| POS | Receive payment | Server computes money, repeated submit cannot double post |
| Platform subscription | Activate | Cannot activate outside assigned scope or bypass payment approval |
| Language switch | বাংলা / English | Same screen/draft preserved; both locales render; PDF glyphs correct |

Pilot: recruit at least 10 operators including people who self-report schooling below class 10 and low computer confidence; use fictional sample files; measure unassisted tasks and ask for consent. Proposed go/no-go: at least 8/10 complete photo resize, ID layout and new bill without coaching after a short tutorial, no critical privacy errors, 90% locale strings correct and 100% critical workflow strings translated before release. Record where people hesitate and revise UX before expanding. These are acceptance targets, not measured outcomes.

## 4. CRUD development policy

**Recommended production method:** a project-owned schema-first generator, not a runtime dependency on a third-party admin builder. Use normal Laravel resource controllers, Form Requests, policies, Eloquent, Inertia React pages, and shared Tailwind components. Keep all code in one repository.

Ibex (ibex/crud-generator) is a candidate dev-only accelerator; published README offers Blade/Tailwind, Livewire and API scaffolds. It does not advertise native React/Inertia generation. Try it in a disposable branch, check Composer compatibility with selected Laravel/PHP and package license, inspect output for unsafe unscoped queries/mass assignment. Do not let it auto-install/replace the chosen auth starter kit. Example commands below are documented by Ibex; verify on pinned version before running.

```bash
composer require ibex/crud-generator --dev
php artisan make:crud service_categories api
# Alternative in sandbox only; produces Blade, not React:
php artisan make:crud service_categories tailwind
# Baseline Laravel native generators:
php artisan make:model ServiceCategory -m
php artisan make:controller ServiceCategoryController --resource --model=ServiceCategory
php artisan make:request StoreServiceCategoryRequest
php artisan make:policy ServiceCategoryPolicy --model=ServiceCategory
```

**Project-owned generator (proposed, must be implemented first):**

```bash
php artisan app:crud ServiceCategory --module=Catalog --tenant --dry-run
php artisan app:crud ServiceCategory --module=Catalog --tenant
```

This is a planned custom command, not an existing Laravel command. Build it with Artisan and versioned stubs. Read an approved YAML/JSON entity manifest containing table, primary key, allowed fields, validation, translation keys, FK lookups, search/sort whitelist, tenant/branch scope, authorization, archive setting and indexes. Never infer permissions or destructive actions from DB columns. Generate migration only when explicitly requested and reviewed; never overwrite existing files without explicit force and diff. Dry-run lists files. Scaffold Model, FormRequest store/update, Policy, Controller, typed Resource/DTO, routes, Index/Create/Edit/Show React pages (or shared form), translation entries, factory and Pest tests. Use explicit table/model names; no dynamic eval or arbitrary table access. No new generic database table just for CRUD metadata.

Shared components: AppLayout, PageHeader, SmartDataTable, SearchBox, Pagination, FormField, SelectField, ConfirmDialog, EmptyState, StatusBadge, FileUpload, ErrorSummary, Toast, PermissionGate; editor components separate. Controls use text labels, keyboard access and loading states. Use Inertia useForm for routine forms; only use React Hook Form for complex wizards if justified. Server-side validation is authoritative. Return safe specific fields only.

Eligible: service categories, services, shop/branch profile, template categories/presets, customer/supplier master, product master, equipment master, public pages (publication approval custom). Not generic: role grants, payments, refunds, invoice posting, ledger, stock movements, subscription activation, voter dataset, file sharing/revocation, workflow execution, queue and audit. Implement explicit command/actions with validation and transactions instead.

For all generated CRUD: route model binding scoped to tenant; membership + entitlement + permission checks on every action; validated DTO only (tenant_id never client-supplied); pagination and bounded sort; eager loading; audit safe fields (no document payloads). Archive master data rather than delete referenced rows. UI approvals must not replace DB constraints. Tests: valid create/edit, invalid payload, cross-tenant 404/403, unentitled module denial, list filter, archive, translation parity, N+1 query budget and unauthorized column injection rejected.

### Development references

- Ibex repository: https://github.com/awais-vteams/laravel-crud-generator ; package: https://packagist.org/packages/ibex/crud-generator
- Laravel Eloquent relationships: https://laravel.com/docs/12.x/eloquent-relationships
- Spatie team permissions: https://spatie.be/docs/laravel-permission/v8/basic-usage/teams-permissions
- WCAG 2.2 quick reference: https://www.w3.org/WAI/WCAG22/quickref/
- MySQL compound indexes: https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html

Package metadata and documentation reviewed 16 December 2026; no package installation or production compatibility test performed. Pin supported Laravel/PHP versions after a Composer/CI proof of concept.
