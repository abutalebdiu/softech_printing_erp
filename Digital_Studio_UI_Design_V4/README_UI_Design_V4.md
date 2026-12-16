# Digital Studio – V4 UI Design Reference
Date: 16 December 2026 | Softech Bangladesh (working brand)

These original static mockups are implementation references for the Master SRS V4, not a running website. Sample names, prices, and business figures are fictional; the actual product name and branding are not finalized. The desktop mockups measure 1440 × 960. The desktop layout must also adapt to narrow browser screens; no mobile app is required.

## Screen map
| Screen | Area / route | Purpose |
|---|---|---|
| 01 | Public /bn or /en | Discover and start the most popular tools; find a shop or sign in |
| 02 | /client | Customer's own orders, file uploads, bills, payments and profile |
| 03 | /app | Shop workspace: six frequent tasks, daily receipts and outstanding jobs |
| 04 | /admin | Platform owner: tenants, plans, billing, system status, support |
| 05 | /app/jobs | Shared list design: search, filter, pagination, status, export and row details |
| 06 | /app/jobs/create | Shared form design: essential fields first, inline validation, live summary |
| 07 | PDF report | A4 bilingual daily sales report, one language per page |

## Implementation notes
- Bangla default; persist user preference for English. Translate labels, validations, statuses and menus. Display only one language at a time; language switch remains visible.
- Use Noto Sans Bengali with Inter fallback, high-contrast text, a white background, blue primary action (#2563EB), light blue selected state, and plain labels with recognizable icons. Use text as well as color for status. Buttons should be at least 44 CSS pixels high in the actual UI.
- Limit submenu depth to two. Avoid technical terms in customer-facing labels. Keep one obvious primary action on each page. Collapse sidebar to a labeled menu on narrow screens.
- Use a reusable layout, sidebar, button, status chip, data table, form field and printable report template. Generated CRUD code must respect V4 tenant authorization and policies. Avoid repeated requests per table row: eager load required relations, paginate on the server and apply indexed filters.
- Form totals are recalculated and validated on the backend; do not trust browser totals. For money, use decimal arithmetic and transaction-safe posting.
- PDF sample is actual A4 portrait. Print in a user-selected language; use embedded Bangla-capable fonts, repeated column headings for long reports, a clear period/branch filter, and totals. Daily sales figures in the sample reconcile with the shop dashboard and job list. No actual printer test was performed.
- No AI is required to build these screens or the report.

## Files
Each screen 01–07 has a `_bn.png` and an `_en.png` version. The overview PDF combines the 12 desktop screens plus the two report pages. The separate daily sales PDF is a print-ready sample.
