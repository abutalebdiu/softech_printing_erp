# Master Software Requirements Specification

Jaman Dot Com | Version 4.0 | 16 December 2026

Status: Proposed consolidated baseline for development and stakeholder approval. Bilingual user interface required; English technical specification with Bengali UI labels. Preserves every one of the 36 baseline modules and 471 child requirements.

**V4 changes:** simple Bangla-first interfaces for operators with limited schooling, explicit public, customer, shop admin and platform admin navigation, reusable schema-first Laravel/React CRUD, normalized field-level MySQL schema and mandatory N+1 tests.

## 1. Scope and architecture

One web-first multi-tenant product for digital studios, computer shops, photocopy shops and printing presses. Laravel modular monolith, React TypeScript Inertia, Tailwind CSS, Vite, MySQL 8.4 LTS. No Redis, Horizon, mobile app or mandatory Python/GPU. Desktop print agent is optional and deferred. All core workflows must operate without paid AI.

Browser engines: Canvas, Fabric.js, Cropper.js, Pica, OpenCV.js, PDF.js, pdf-lib, Web Workers, IndexedDB and Tesseract.js. Load heavy libraries on demand. Local ONNX inference is optional. PHP fallback: Intervention Image, mPDF, PHPWord, Laravel Excel. Validate exact package release and Bengali rendering. Use database sessions/cache/queues; no Redis. Menu labels and statuses are localized. Verify licenses and compatibility before adoption.

## 2. Actors and authorization

Super admin manages platform configuration; tenant owner manages own shop; manager supervises branch; operator processes jobs; accountant posts financial entries; customer accesses own orders; designer submits templates; reseller manages assigned referrals. Enforce tenant and branch scope server-side, not only in UI. Module entitlement and role permission must both pass.

## 3. Functional requirements and child modules

Every numbered child below is a functional requirement. Default acceptance: authorized actor can complete the named operation, validation errors are actionable, unauthorized access is denied, and relevant persistent changes are auditable. Optional features require a feature flag and a documented fallback.

### M01 — SaaS Administration

Priority: P0 / MVP

- FR-01-01: Tenant registration.

- FR-01-02: Shop verification.

- FR-01-03: Super admin dashboard.

- FR-01-04: Tenant lifecycle.

- FR-01-05: Branch limits.

- FR-01-06: Plans.

- FR-01-07: Module entitlements.

- FR-01-08: Trial.

- FR-01-09: Subscription renewal.

- FR-01-10: Payment gateway.

- FR-01-11: Coupons.

- FR-01-12: Usage quotas.

- FR-01-13: Support tickets.

- FR-01-14: CMS.

- FR-01-15: Feature flags.

- FR-01-16: Device licensing.

- FR-01-17: Remote configuration.

### M02 — Shop Management

Priority: P0 / MVP

- FR-02-01: Shop profile.

- FR-02-02: Branding.

- FR-02-03: Business type presets.

- FR-02-04: Branches.

- FR-02-05: Staff.

- FR-02-06: Roles.

- FR-02-07: Permissions.

- FR-02-08: Service categories.

- FR-02-09: Service pricing.

- FR-02-10: Custom dashboard.

- FR-02-11: Opening hours.

### M03 — Passport Photo Studio

Priority: P0 / MVP

- FR-03-01: Camera capture.

- FR-03-02: File upload.

- FR-03-03: QR intake.

- FR-03-04: Manual crop.

- FR-03-05: Face alignment.

- FR-03-06: Background removal.

- FR-03-07: Background colors.

- FR-03-08: Brightness contrast.

- FR-03-09: Photo sizes.

- FR-03-10: Country presets.

- FR-03-11: DPI.

- FR-03-12: Sheet layout.

- FR-03-13: Copies.

- FR-03-14: JPG PNG PDF export.

- FR-03-15: Print preview.

### M04 — NID and ID Printing

Priority: P0 / MVP

- FR-04-01: Front back upload.

- FR-04-02: Edge detection.

- FR-04-03: Perspective correction.

- FR-04-04: Deskew.

- FR-04-05: Shadow removal.

- FR-04-06: Original size layout.

- FR-04-07: A4 copies.

- FR-04-08: Grayscale.

- FR-04-09: Privacy masking.

- FR-04-10: Temporary deletion.

- FR-04-11: Passport and birth certificate copy layout.

Privacy: preserve original content; do not alter identity fields. Default to temporary local processing, explicit consent for storage, and restricted access.

### M05 — Document Scanner and OCR

Priority: P0 / MVP

- FR-05-01: Multi-page capture.

- FR-05-02: Auto crop.

- FR-05-03: Deskew.

- FR-05-04: Shadow cleanup.

- FR-05-05: Contrast.

- FR-05-06: Blank page removal.

- FR-05-07: Bangla OCR.

- FR-05-08: English OCR.

- FR-05-09: Manual correction.

- FR-05-10: Handwriting optional.

- FR-05-11: Table extraction.

- FR-05-12: Word Excel PDF TXT export.

Privacy: preserve original content; do not alter identity fields. Default to temporary local processing, explicit consent for storage, and restricted access.

### M06 — PDF Management

Priority: P0 / MVP

- FR-06-01: Merge.

- FR-06-02: Split.

- FR-06-03: Rotate.

- FR-06-04: Reorder.

- FR-06-05: Compress.

- FR-06-06: Image to PDF.

- FR-06-07: PDF to image.

- FR-06-08: PDF to Word best effort.

- FR-06-09: PDF to Excel best effort.

- FR-06-10: Watermark.

- FR-06-11: Page numbers.

- FR-06-12: Password protection.

- FR-06-13: Repair.

- FR-06-14: Compare.

- FR-06-15: Permanent redaction.

- FR-06-16: Fillable forms.

### M07 — CV and Resume Builder

Priority: P1 / expansion

- FR-07-01: Bangla CV.

- FR-07-02: English CV.

- FR-07-03: ATS template.

- FR-07-04: Biodata.

- FR-07-05: Marriage biodata.

- FR-07-06: Cover letter.

- FR-07-07: Job application.

- FR-07-08: Template gallery.

- FR-07-09: Version history.

- FR-07-10: Job description checklist.

- FR-07-11: Optional writing assistance.

- FR-07-12: Word PDF export.

### M08 — Document Template Library

Priority: P1 / expansion

- FR-08-01: Applications.

- FR-08-02: Letters.

- FR-08-03: Invoice.

- FR-08-04: Quotation.

- FR-08-05: Receipt.

- FR-08-06: Assignment cover.

- FR-08-07: Admit card.

- FR-08-08: Rental agreement draft.

- FR-08-09: Letterhead.

- FR-08-10: Notice.

- FR-08-11: Visiting card.

- FR-08-12: Authorized certificates.

- FR-08-13: Dynamic fields.

- FR-08-14: Template versioning.

- FR-08-15: Bulk Excel merge.

### M09 — Authorized Voter Slip Printing

Priority: P1 / expansion

- FR-09-01: Authorization review: the platform owner talks to the shop on the phone and approves it for a number of days. No written permission letter is asked for (owner's decision, 30 December 2026).

- FR-09-02: Election setup.

- FR-09-03: Area catalog.

- FR-09-04: Polling center catalog.

- FR-09-05: Authorized file import.

- FR-09-06: Schema validation.

- FR-09-07: Duplicate checks.

- FR-09-08: Authorized lookup.

- FR-09-09: Slip templates: a neutral slip, and a candidate slip (the candidate's photo, symbol and name with the voter's details). The shop enters only candidates who come to it and is not asked to tick an approval; the first print for a candidate is written to the audit log with the name. No party name and no leader's photo; no slip bigger than 5 × 3 inches.

- FR-09-10: Batch PDF.

- FR-09-11: Print history.

- FR-09-12: Usage billing.

- FR-09-13: Data expiry.

- FR-09-14: Secure storage: each shop's lists on the server, personal fields and the original file encrypted, deleted after the authorized days.

- FR-09-15: Authorization audit.

Gate: the platform owner's approval, and legal review before real data use. Synthetic fixtures only during development. No political profiling, targeting, turnout tracking or campaign contact lists. Restrict exports, isolate datasets, expire and delete records; no default cloud sync.

### M10 — Graphics Designer

Priority: P2 / advanced

- FR-10-01: Canvas editor.

- FR-10-02: Text.

- FR-10-03: Shapes.

- FR-10-04: Images.

- FR-10-05: Layers.

- FR-10-06: Undo redo.

- FR-10-07: Alignment.

- FR-10-08: Visiting cards.

- FR-10-09: Posters.

- FR-10-10: Banners.

- FR-10-11: Leaflets.

- FR-10-12: Invitations.

- FR-10-13: Employee cards.

- FR-10-14: Labels.

- FR-10-15: QR.

- FR-10-16: Barcode.

- FR-10-17: Custom dimensions.

- FR-10-18: Font library.

- FR-10-19: Brand kit.

- FR-10-20: Dynamic fields.

- FR-10-21: Print export.

### M11 — QR File Transfer

Priority: P0 / MVP

- FR-11-01: Shop QR.

- FR-11-02: Temporary QR.

- FR-11-03: Expiring link.

- FR-11-04: Upload PIN.

- FR-11-05: Multiple files.

- FR-11-06: File validation.

- FR-11-07: Preview.

- FR-11-08: Polling notification.

- FR-11-09: Local network optional.

- FR-11-10: Session revocation.

- FR-11-11: Cleanup.

### M12 — Customer and Job Management

Priority: P0 / MVP

- FR-12-01: Customer profile.

- FR-12-02: Consent.

- FR-12-03: History.

- FR-12-04: Job creation.

- FR-12-05: Service line items.

- FR-12-06: Staff assignment.

- FR-12-07: Priority.

- FR-12-08: Kanban.

- FR-12-09: Deadlines.

- FR-12-10: Status history.

- FR-12-11: Delivery.

- FR-12-12: Payment status.

- FR-12-13: SMS.

- FR-12-14: Reprint.

### M13 — POS and Accounting

Priority: P0 / MVP

- FR-13-01: POS.

- FR-13-02: Invoice.

- FR-13-03: Cash and digital payments.

- FR-13-04: Partial payment.

- FR-13-05: Due collection.

- FR-13-06: Expense.

- FR-13-07: Cashbook.

- FR-13-08: Purchases.

- FR-13-09: Stock.

- FR-13-10: Suppliers.

- FR-13-11: Commission.

- FR-13-12: Profit loss.

- FR-13-13: Daily closing.

- FR-13-14: Cash shifts.

- FR-13-15: Refunds.

- FR-13-16: Bank reconciliation.

Financial posting must be transactional; immutable posted entries, reversal for corrections, decimal money, idempotent payment callbacks and daily reconciliation.

### M14 — Printer Management

Priority: P1 / expansion

- FR-14-01: Printer profiles.

- FR-14-02: A4 A3 A5.

- FR-14-03: Photo printer.

- FR-14-04: Thermal printer.

- FR-14-05: Bluetooth optional.

- FR-14-06: Preview.

- FR-14-07: Copies.

- FR-14-08: Grayscale.

- FR-14-09: Print queue.

- FR-14-10: Retry.

- FR-14-11: Cost calculation.

- FR-14-12: Health.

- FR-14-13: Local print agent optional.

### M15 — Storage and Backup

Priority: P1 / expansion

- FR-15-01: Private files.

- FR-15-02: Customer folders.

- FR-15-03: Temporary storage.

- FR-15-04: Quotas.

- FR-15-05: Backup.

- FR-15-06: Restore.

- FR-15-07: Encryption.

- FR-15-08: Expiry.

- FR-15-09: Recycle bin.

- FR-15-10: Permanent deletion.

- FR-15-11: Deduplication.

- FR-15-12: Lifecycle.

- FR-15-13: Optional Drive integration.

### M16 — Reports and Analytics

Priority: P1 / expansion

- FR-16-01: Daily sales.

- FR-16-02: Monthly revenue.

- FR-16-03: Service revenue.

- FR-16-04: Expenses.

- FR-16-05: Profit loss.

- FR-16-06: Staff performance.

- FR-16-07: Dues.

- FR-16-08: Printing.

- FR-16-09: AI usage.

- FR-16-10: Subscription.

- FR-16-11: Branch comparison.

- FR-16-12: Custom reports.

- FR-16-13: Scheduled reports.

- FR-16-14: Excel PDF export.

### M17 — Bangladesh Online Services

Priority: P1 / expansion

- FR-17-01: Job application.

- FR-17-02: Passport assistance.

- FR-17-03: Birth registration assistance.

- FR-17-04: NID correction assistance.

- FR-17-05: Admission.

- FR-17-06: Land service.

- FR-17-07: Tax assistance.

- FR-17-08: Police clearance.

- FR-17-09: Visa checklist.

- FR-17-10: Utility records.

- FR-17-11: Travel assistance.

- FR-17-12: Driving license.

- FR-17-13: Trade license.

- FR-17-14: Official links.

- FR-17-15: Application tracking.

- FR-17-16: Fees.

- FR-17-17: Document checklist.

Official links and manual tracking by default. No scraping, credential storage, CAPTCHA bypass or unapproved government API integration.

### M18 — Photo and Signature Resizer

Priority: P0 / MVP

- FR-18-01: Pixel resize.

- FR-18-02: Target KB.

- FR-18-03: Job presets.

- FR-18-04: Signature presets.

- FR-18-05: Visa presets.

- FR-18-06: Admission presets.

- FR-18-07: Custom dimensions.

- FR-18-08: Batch resize.

- FR-18-09: DPI conversion.

- FR-18-10: Format conversion.

- FR-18-11: Quality validation.

- FR-18-12: Signature cleanup.

### M19 — Advanced Photo Lab

Priority: P2 / advanced

- FR-19-01: Manual retouch.

- FR-19-02: Denoise.

- FR-19-03: Sharpen.

- FR-19-04: Color correction.

- FR-19-05: Collage.

- FR-19-06: Product photo layout.

- FR-19-07: Batch processing.

- FR-19-08: Optional restoration.

- FR-19-09: Optional colorization.

- FR-19-10: Optional upscale.

- FR-19-11: Optional object removal.

- FR-19-12: Optional background generation.

- FR-19-13: Optional image generation.

### M20 — Bangla Language Tools

Priority: P1 / expansion

- FR-20-01: Bijoy Unicode conversion.

- FR-20-02: Unicode Bijoy conversion.

- FR-20-03: Dictionary spell check.

- FR-20-04: Grammar assistance optional.

- FR-20-05: Bangla voice typing optional.

- FR-20-06: English voice typing optional.

- FR-20-07: Bangla OCR.

- FR-20-08: Handwriting optional.

- FR-20-09: Translation optional.

- FR-20-10: Number to words.

- FR-20-11: Date conversion.

- FR-20-12: Font mapping.

- FR-20-13: Phonetic typing.

### M21 — Office Writing Assistant

Priority: P2 / advanced

- FR-21-01: Application templates.

- FR-21-02: Formal letters.

- FR-21-03: CV drafts.

- FR-21-04: Cover letters.

- FR-21-05: Proposals.

- FR-21-06: Quotation descriptions.

- FR-21-07: Email.

- FR-21-08: Notices.

- FR-21-09: Agreement drafts.

- FR-21-10: Meeting minutes.

- FR-21-11: Reports.

- FR-21-12: Optional summarization.

- FR-21-13: Optional translation.

- FR-21-14: Optional transcription.

- FR-21-15: Optional chat.

### M22 — Customer Online Portal

Priority: P1 / expansion

- FR-22-01: Shop storefront.

- FR-22-02: Service catalog.

- FR-22-03: Guest order.

- FR-22-04: Customer login.

- FR-22-05: OTP.

- FR-22-06: File upload.

- FR-22-07: Price estimate.

- FR-22-08: Online payment.

- FR-22-09: Order tracking.

- FR-22-10: Invoice download.

- FR-22-11: Reorder.

- FR-22-12: Reviews.

### M23 — Print Cost Calculator

Priority: P1 / expansion

- FR-23-01: Page count.

- FR-23-02: Copies.

- FR-23-03: Paper size.

- FR-23-04: GSM.

- FR-23-05: Color mode.

- FR-23-06: Duplex.

- FR-23-07: Lamination.

- FR-23-08: Binding.

- FR-23-09: Quantity discounts.

- FR-23-10: Minimum charge.

- FR-23-11: Urgent charge.

- FR-23-12: Quote snapshot.

### M24 — Advanced Printing Engine

Priority: P1 / expansion

- FR-24-01: Booklet.

- FR-24-02: Duplex.

- FR-24-03: N-up.

- FR-24-04: Card imposition.

- FR-24-05: Photo sheet.

- FR-24-06: Poster tiling.

- FR-24-07: Bleed crop marks.

- FR-24-08: Labels.

- FR-24-09: Batch printing.

- FR-24-10: Preflight.

- FR-24-11: Paper optimization.

- FR-24-12: Preview.

### M25 — Template Marketplace

Priority: P2 / advanced

- FR-25-01: Designer account.

- FR-25-02: Template upload.

- FR-25-03: Categories.

- FR-25-04: Free premium templates.

- FR-25-05: Purchase.

- FR-25-06: Commission.

- FR-25-07: Ratings.

- FR-25-08: Moderation.

- FR-25-09: License terms.

- FR-25-10: Version updates.

### M26 — Photography Management

Priority: P2 / advanced

- FR-26-01: Event booking.

- FR-26-02: Packages.

- FR-26-03: Calendar.

- FR-26-04: Photographer assignment.

- FR-26-05: Equipment booking.

- FR-26-06: Private gallery.

- FR-26-07: Favorite selection.

- FR-26-08: Album layout.

- FR-26-09: Advance.

- FR-26-10: Digital delivery.

- FR-26-11: Watermark preview.

- FR-26-12: Contract.

### M27 — Quotation and Production

Priority: P2 / advanced

- FR-27-01: Requirements.

- FR-27-02: Cost estimate.

- FR-27-03: Quote versions.

- FR-27-04: Customer approval.

- FR-27-05: Design revisions.

- FR-27-06: Proof approval.

- FR-27-07: Production schedule.

- FR-27-08: Machine assignment.

- FR-27-09: Quality check.

- FR-27-10: Delivery challan.

- FR-27-11: Order profit.

### M28 — Queue and Token Management

Priority: P2 / advanced

- FR-28-01: Token issue.

- FR-28-02: QR token.

- FR-28-03: Waiting list.

- FR-28-04: Counter assignment.

- FR-28-05: Display screen.

- FR-28-06: Bangla announcement.

- FR-28-07: Wait estimate.

- FR-28-08: Priority rules.

- FR-28-09: Operator metrics.

### M29 — Workflow Automation

Priority: P2 / advanced

- FR-29-01: Triggers.

- FR-29-02: Conditions.

- FR-29-03: Actions.

- FR-29-04: Workflow templates.

- FR-29-05: Scheduled runs.

- FR-29-06: Approval steps.

- FR-29-07: Batch jobs.

- FR-29-08: Retry.

- FR-29-09: Run history.

- FR-29-10: Versioning.

### M30 — Equipment Management

Priority: P2 / advanced

- FR-30-01: Printer meter.

- FR-30-02: Photocopier meter.

- FR-30-03: Computer assets.

- FR-30-04: Scanner assets.

- FR-30-05: Camera assets.

- FR-30-06: UPS.

- FR-30-07: Lamination machine.

- FR-30-08: Warranty.

- FR-30-09: AMC.

- FR-30-10: Repair cost.

- FR-30-11: Maintenance reminder.

- FR-30-12: Downtime.

- FR-30-13: Machine revenue.

### M31 — Marketing and Loyalty

Priority: P2 / advanced

- FR-31-01: Loyalty points.

- FR-31-02: Membership.

- FR-31-03: Coupons.

- FR-31-04: Referrals.

- FR-31-05: Birthday messages.

- FR-31-06: SMS campaign.

- FR-31-07: Optional WhatsApp integration.

- FR-31-08: Feedback.

- FR-31-09: Offers.

- FR-31-10: Commercial customer segments.

- FR-31-11: Repeat customer report.

- FR-31-12: Consent.

- FR-31-13: Unsubscribe.

### M32 — Delivery Management

Priority: P2 / advanced

- FR-32-01: Pickup.

- FR-32-02: Delivery order.

- FR-32-03: Area charge.

- FR-32-04: Staff assignment.

- FR-32-05: Collection OTP.

- FR-32-06: Optional courier API.

- FR-32-07: Tracking.

- FR-32-08: COD.

- FR-32-09: Delivery proof.

### M33 — Document Vault

Priority: P2 / advanced

- FR-33-01: Customer folders.

- FR-33-02: OCR search.

- FR-33-03: Tags.

- FR-33-04: Versions.

- FR-33-05: Duplicate detection.

- FR-33-06: Expiry reminders.

- FR-33-07: Encryption.

- FR-33-08: Protected sharing.

- FR-33-09: Download audit.

- FR-33-10: Customer deletion.

- FR-33-11: Retention policy.

Privacy: preserve original content; do not alter identity fields. Default to temporary local processing, explicit consent for storage, and restricted access.

### M34 — Corporate B2B Management

Priority: P2 / advanced

- FR-34-01: Corporate profile.

- FR-34-02: Contract pricing.

- FR-34-03: Bulk order.

- FR-34-04: Credit limit.

- FR-34-05: Monthly invoice.

- FR-34-06: Purchase order.

- FR-34-07: Approval.

- FR-34-08: Statement.

- FR-34-09: Dedicated portal.

### M35 — Reseller and Agent Management

Priority: P2 / advanced

- FR-35-01: Territory.

- FR-35-02: Registration.

- FR-35-03: Commission rules.

- FR-35-04: Referral code.

- FR-35-05: Subscription sales.

- FR-35-06: Renewal commission.

- FR-35-07: Dashboard.

- FR-35-08: Withdrawal.

- FR-35-09: Targets.

- FR-35-10: Demo account.

- FR-35-11: Marketing materials.

- FR-35-12: Performance.

### M36 — Public Free Tools and SEO

Priority: P1 / expansion

- FR-36-01: Passport photo.

- FR-36-02: Signature resize.

- FR-36-03: Image compression.

- FR-36-04: PDF merge split.

- FR-36-05: Image to PDF.

- FR-36-06: Bangla OCR.

- FR-36-07: Bijoy converter.

- FR-36-08: QR generator.

- FR-36-09: CV maker.

- FR-36-10: Background removal.

- FR-36-11: Job photo resize.

- FR-36-12: NID layout.

- FR-36-13: Optional voice typing.

- FR-36-14: Bilingual landing pages.

- FR-36-15: Metadata.

- FR-36-16: FAQ schema.

- FR-36-17: Sitemap.

- FR-36-18: Analytics.

- FR-36-19: Usage limits.

- FR-36-20: Registration CTA.

## 4. Data model and ERD (revised V4)

The V4 field-level catalog, relationship diagram, normalization rules, tenant-safe composite foreign keys, query budgets, migration examples and phased table budget are incorporated in Appendix B. Appendix A defines the UI/UX, all navigation areas and CRUD generator. These appendices supersede conflicting V3 assumptions. The business order table is service_jobs; jobs is the Laravel framework queue. Actual migrations must be produced and tested against approved schema before scaffolding.

## 5. API and workflow contracts

- GET /api/v1/modules — authorized entitlements

- POST /api/v1/service-jobs — customer_id, items, branch_id; returns job ID and status

- PATCH /api/v1/service-jobs/{id}/status — validate allowed transition and version

- POST /api/v1/upload-sessions — returns expiring scoped upload token

- POST /api/v1/invoices — validated line items; server recalculates totals

- POST /api/v1/payments/webhook — signature verification, idempotency and reconciliation

- POST /api/v1/processing-jobs — file reference and allowed operation; returns 202 and task ID

- GET /api/v1/processing-jobs/{id} — polling status and authorized result

- POST /api/v1/print-jobs — layout and copies; browser print confirmation is not proof of physical output

- GET /api/v1/reports/sales — date range, branch, pagination

Use JSON validation errors (422), 401 unauthenticated, 403 unauthorized, 404 inaccessible resource, 409 conflict, 429 rate limit. CSRF for web sessions; Sanctum only where API tokens are needed.

Order flow: Received -> Processing -> Ready -> Delivered; cancellation and refund require permissions. Subscription flow: Trial -> Active -> Grace -> Expired; expired accounts retain controlled export access. Processing flow: local browser first -> optional server queue -> review -> export/print -> cleanup.

## 6. Infrastructure and non-functional requirements

CACHE_STORE=database; QUEUE_CONNECTION=database; SESSION_DRIVER=database. Use Supervisor for queue workers, cron for scheduler, HTTP polling with backoff. Monitor queue latency and MySQL contention. Set retry_after above worker timeout; make retries idempotent. Nginx/PHP-FPM on Ubuntu, private file storage, HTTPS, daily offsite backups and tested restores.

Security: CSRF, XSS protection, MIME and size validation, malware scanning for server uploads, signed URLs, 2FA for admins, least privilege, tenant isolation tests, encryption, secret management, audit trail, retention and deletion. Do not send sensitive files to external AI by default.

Targets subject to pilot validation: common dashboard p95 under 2 seconds, basic resize under 3 seconds on reference hardware, 99.9% availability, initial 10,000 registered shops (not concurrent). Test low-memory PCs and large PDFs. Browser printing requires user interaction; silent printing requires optional local agent.

## 7. Development phases and acceptance gates

- Phase 0: interview 30 shops; prototype image crop, Bangla PDF, OCR and printer output; approve SRS.

- Phase 1: tenant core, auth, plans, roles, shop and audit; pass cross-tenant tests.

- Phase 2: photo, NID, signature, scanner and PDF tools; verify dimensions and local processing.

- Phase 3: QR, customers, jobs, POS, templates and Bangla tools; reconcile sample transactions.

- Phase 4: portal, online service tracking, print engine and reports; pilot 10 shops.

- Phase 5: authorized voter printing only after legal gate; synthetic tests and deletion verification.

- Phase 6: graphics, production, photography, equipment and B2B.

- Phase 7: marketplace, reseller, SEO, automation and optional AI/desktop after cost and demand review.

## 8. Testing and release

Pest feature/unit tests, TypeScript checks, Playwright end-to-end tests, browser engine fixtures, PDF visual and physical print checks, tenant isolation, payment replay, queue retry, upload abuse, backup restore, accessibility and Bangla rendering. Each module requires acceptance sign-off, migration rollback strategy, documentation and feature flag. No production personal data in development.

## 9. Open decisions and limitations

Confirm brand, pricing, hosting, payment/SMS providers, retention durations, supported printers, AI budget, package licenses, actual concurrency and election authorization. No external integration or performance target is represented as verified. Appendix B provides field-level schema and migration patterns; executable migrations and exhaustive endpoint contracts remain engineering deliverables. Pilot literacy/usability, exact retention, integration permissions, print compatibility and performance remain unverified.

---

# Appendix A - Bilingual UI, navigation and CRUD


**Version 4.0 | Jaman Dot Com | 16 December 2026**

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
| ছবি ও সই | Photo & signature | পাসপোর্ট ছবি / Passport photo; ছবি ছোট / Resize; সই ছোট / Signature; ছবি ঠিক / Photo lab | M03,M18,M19 |
| কাগজ ও PDF | Documents & PDF | আইডি কপি / ID copy; স্ক্যান / Scan; PDF টুলস / PDF tools; লেখা নিন / OCR | M04,M05,M06 |
| লিখুন ও ডিজাইন | Writing & design | CV; আবেদন / Application; বাংলা টুলস / Bangla; ডিজাইন / Design; নমুনা / Templates | M07,M08,M10,M20,M21,M25 |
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


---

# Appendix B - Field-level database specification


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
| job_status_logs | T, service_job_id FK(service_jobs), from_status v24?, to_status v24, actor_user_id FK(users)?, note v255?, created_at d | IX T/service_job_id/created_at; append-only | M12,M22 |
| upload_sessions | T, branch_id FK(branches), service_job_id FK(service_jobs)?, token_hash hash, pin_hash v255?, expires_at d, max_files int, state v24 | UQ token_hash; IX T/state/expires_at; token scoped/revocable | M11 |
| files | T, customer_id FK(customers)?, service_job_id FK(service_jobs)?, upload_session_id FK(upload_sessions)?, parent_file_id FK(files)?, storage_key v255, original_name v255, mime v100, size_bytes bigint unsigned, sha256 hash?, scan_status v24, sensitivity v24, expires_at d?, deleted_at d?, metadata json? | UQ storage_key; IX T/service_job_id; IX T/customer_id; IX T/expires_at; no public file path | M11,M15,M33 |
| projects | T, branch_id FK(branches), service_job_id FK(service_jobs)?, customer_id FK(customers)?, type v24, title v160, template_version_id FK(template_versions)?, output_file_id FK(files)?, state v24, editor_payload json?, version int | IX T/type/updated_at; typed enum photo, document, CV, design, PDF, album; no sensitive originals in payload | M03–08,M10,M18–21,M26 |
| template_categories | T, code v32, name_bn v100, name_en v100?, active bool | UQ T/code; tenant library; platform template publisher uses dedicated publisher tenant | M07–08,M10,M25 |
| templates | T, category_id FK(template_categories), code v40, type v24, title_bn v150, title_en v150?, status v24, visibility v24, price money | UQ T/code; IX T/category_id/status; platform publication separate reviewed action | M07–08,M10,M25 |
| template_versions | T, template_id FK(templates), version int, file_id FK(files)?, field_schema json, layout_payload json?, locale v5, published_at d? | UQ T/template_id/version; immutable published version | M07–08,M10,M25 |
| tool_presets | T, tool_code v32, code v32, name_bn v120, name_en v120?, parameters json, source_url v255?, verified_at d?, active bool | UQ T/tool_code/code; platform presets published from designated tenant, clone into tenant if customized | M03–06,M17–20,M23–24 |
| invoices | T, branch_id FK(branches), customer_id FK(customers)?, service_job_id FK(service_jobs)?, invoice_no v32, issued_at d, state v24, subtotal money, discount money, tax money, total money, currency char(3), version int, job_slot int?, voided_at d?, voided_by FK(users)?, void_reason v255? | UQ T/invoice_no; UQ T/service_job_id/job_slot (one live invoice for a job; a voided one has no slot); IX T/branch_id/issued_at; IX T/customer_id/state; immutable posted amounts; a wrong invoice is voided, never edited | M13,M22,M34 |
| invoice_items | T, invoice_id FK(invoices), job_item_id FK(job_items)?, service_id FK(services)?, label_snapshot v200, quantity qty, unit_price money, discount money, tax money, line_total money | IX T/invoice_id; historical snapshots; no update after post | M13 |
| payments | T, branch_id FK(branches), invoice_id FK(invoices), method v24, provider v32?, external_ref v120?, idempotency_key v80, amount money, direction v16, status v24, paid_at d?, reversal_of_id FK(payments)? | UQ T/idempotency_key; UQ T/provider/external_ref where non-null; IX T/invoice_id/status; payment and refund action only | M13,M22 |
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

Table budget: 37 core application tables + 13 baseline framework/package tables = 50 total at full core rollout. The first tenant/auth/catalog milestone needs only the relevant subset (tenants, users, branches, memberships, plans, plan_modules, subscriptions, subscription_payments, usage_logs, service_categories, services, audit_logs); add remaining core migrations as relevant flows ship. Advanced scope adds 30 proposed tables, and optional Sanctum adds one, so the indicative full central schema is 80–81 tables. This is a much smaller design than one table per child requirement. Do not create all tables on day one. Use package-provided migrations, not hand-written replicas. Install 13 baseline framework/permission tables, plus optional Sanctum table when necessary; package migrations may vary with selected releases. Spatie teams context set AFTER authenticated tenant membership and before authorization; clear cached relation state on switch and job context reset. Do not use global Role filtering that corrupts permission cache. Membership identifies actor scope; package roles decide permissions. Platform admin has a separate explicit platform capability, checked by middleware, not a null-tenant bypass. Branch scope checked separately. Use DB/file cache only.

### Restricted election module M09 (not central application tables)

During development use synthetic records only. Store authorization review state, tenant entitlement, expiry and aggregate permitted print usage in existing subscription/usage/audit data. Decided by the product owner on 2026-12-29 (it replaces the earlier rule of local-only data): each authorized shop saves its voter lists, polling centres and candidates on the server, in the shop's own rows, with personal fields and original files encrypted and lists deleted after the authorized days. **A written legal review of this storage, with access-control and retention approval, is still required before it goes live.** No registry shared between shops, no platform access to voter rows, no political profiling/targeting, no turnout tracking, no national ID numbers or occupations. Print only: neutral informational slips, or a candidate's slips, the candidate's name kept in the audit log. No real voter file is read before the shop's authorization is recorded.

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
