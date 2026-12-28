# Digital Studio & Printing SaaS

Laravel application for the Softech Bangladesh V4 project. Phase 1 includes the tenant schema, account access, email verification, authorized branch selection, and audited shop registration. See the [V4 requirements](../docs/Master_SRS_V4.md) and [audit and implementation plan](../AUDIT_REPORT.md).

## Local setup

The setup was tested on Windows with PHP 8.5, Composer 2, Node.js 24, and npm 11. In PowerShell, open `softech_printing_erp` from the project root and run the dependency and asset setup.

```powershell
composer setup
```

On a new checkout, this copies `.env.example` to `.env`. If the local `APP_KEY` is empty, create it once. Keep an existing key when reinstalling dependencies.

```powershell
php artisan key:generate
```

For the current SQLite starter, create the empty local database file if needed. Check that `.env` selects the intended local database before running migrations.

```powershell
if (!(Test-Path -LiteralPath database/database.sqlite)) {
    New-Item -ItemType File -Path database/database.sqlite | Out-Null
}
php artisan migrate
php artisan serve
```

The development server normally opens at `http://127.0.0.1:8000`. On XAMPP, Apache blocks access to the workspace tree and allows localhost access to `softech_printing_erp/public/`. Apache must allow the project's `.htaccess` directives for these rules to take effect. [Apache `.htaccess` documentation](https://httpd.apache.org/docs/current/howto/htaccess.html)

Open `/register` to create a local account and `/login` to sign in. When `MAIL_MAILER=log`, Laravel writes the verification email to the configured local log. Set `APP_URL` to the development address you open in your browser so signed links resolve on the same host and port. In deployment, use a mail transport that delivers verification messages to the inbox. The workspace lists only branches granted through an active membership.

**Forgotten password.** The sign-in page has **Forgot your password?**. Enter the account's email and a link goes to that address (`/forgot-password`, then `/reset-password/{token}`); the reply is the same whether or not an account exists, and nothing is sent to an account that cannot sign in. The link works for 60 minutes and once. The new password follows the same rules as registration (at least 12 characters, at most 72 bytes, typed twice). A reset signs the person out everywhere (their rows in the `sessions` table are deleted when `SESSION_DRIVER=database`, and the remember token changes) and does not sign them in; they sign in with the new password. Requests are limited to 6 per minute from one address. The mail is in the account's language (the Bangla lines are in `lang/bn.json`, the first Bangla text for the verification mail's footer too). With `MAIL_MAILER=log` the link is in the log, as for verification. Not done: a mail telling the person the password was changed, two-factor checks for platform reviewers on reset, and a real mail provider (the choice is the owner's).

Until the address is verified, the verification page shows it, and **Wrong address?** changes it after asking the password again; the link sent to the old address stops working.

After verifying your email, open **Shop registration** in the workspace to submit a shop and its first branch. The registration page shows its pending status until the shop is verified. An active shop's branches then appear in the workspace, and a single branch is chosen by itself. When there is nothing to do there, the workspace says why (the shop is waiting for verification, is suspended, or the person's access is stopped), and an owner whose shop has no service yet is sent to add the first one.

## Platform shop review

From a trusted server console, grant review access to an existing active account with a verified email. Replace the example address with the reviewer's account.

```powershell
php artisan platform:shop-review grant reviewer@example.test
```

Add the displayed setup key to the reviewer's authenticator. After signing in, open `/admin/shops` and enter a current code. The reviewer can inspect a pending registration and confirm its verification. The console command also supports `rotate` to replace an authenticator key and `revoke` to withdraw review access.

A reviewer can also suspend an active shop, then reactivate or archive it. Each change needs a written reason and is audited. Suspension removes workspace access and closes the shop's upload links on the next request. Subscription days keep counting while a shop is suspended. A reviewer who is a member of a shop cannot change its status.

Any platform account can open `/admin` for a dashboard. It shows shop, plan or payment figures according to the account's capabilities.

## Plans and trials

Grant plan management to an existing active, email-verified platform account using a trusted server console.

```powershell
php artisan platform:plan-management grant planner@example.test
```

After the authenticator challenge, use **Plans** at `/admin/plans` to publish a plan with its term, limits, and modules. Set the trial length to enable a free trial. Publishing a new version uses a new code. Only modules that give a shop something today can be put in a new plan (`PlanCatalog::AVAILABLE`; add a module there when it is built). An older plan that has another module shows it as *coming soon* on the public price list and on the shop's plan screens, and a plan with no file storage shows no storage line. Retiring a plan leaves existing subscriptions on their original terms. Replacing the authenticator key affects both platform capabilities when an account holds both.

**When a plan runs out**, nothing new can be recorded. People with a sales role still open the invoice list, each invoice, the dues and the sales report of the selected branch, and owners, managers and accountants can download the invoices and the dues as CSV (UTF-8, one branch, names that look like spreadsheet formulas are quoted, phone numbers only if the last plan had the customer module). There is no time limit on reading. Other shop pages answer that the plan has run out, with a renew button for the owner, and the workspace says when it ended and when a paid renewal starts.

An owner of an active shop selects its branch in the workspace and opens **Shop plans**. The owner can start one free trial for the shop or open **Buy or renew a plan**. A paid plan that has not started yet is shown under **Starts next**.

## Subscription payments

Shop owners submit a plan payment for review by entering the reference of a payment made through the agreed channel. Match the external payment record to the shop, reference, and full BDT amount before approving it. A dedicated billing reviewer uses a verified account and an authenticator. Replace the example address when granting access from a trusted server console.

```powershell
php artisan platform:billing-review grant billing@example.test
```

Sign in and open **Payment review** at `/admin/billing`. Enter the independently verified amount and approve the request to activate the plan or schedule a renewal after the current term. The console command also supports `rotate` and `revoke`. Billing reviewers use the same authenticator as their other explicitly granted platform roles.

Shops are told where to send the money from a public page whose address is `payment-instructions`. Write it under **Pages** (`/admin/pages`) and publish it; the text appears on the shop's **Buy or renew a plan** screen and is left out of the public footer and site map. Until it is published, that screen asks the shop to ask support, and **Payment review** reminds the reviewer.

The current workflow records external payments through manual review. Live gateway checkout and automatic debits are future work.

## Service catalog

Publish a plan that includes **Shop management (M02)**, then start that plan's trial for an active shop. As the shop owner, select a branch and open **Services and pricing**. Create a category first, then add services with a unit and a BDT price. Move or archive a category's services before archiving the category. Restored entries return as inactive and can be activated from the edit form.

The catalog field definitions are generated from the approved manifest. To preview the generated path, run the command below. Use `Service` to preview the service fields. Existing files are protected against overwrite.

```powershell
php artisan app:crud ServiceCategory --module=Catalog --tenant --dry-run
```

## Branches and staff

Select a branch in an active shop with **Shop management (M02)**, then open **Shop settings**. The owner can add branches up to the current plan limit. Move or remove staff assigned specifically to a branch before archiving it.

In **Staff**, invite a worker with an existing verified account. The worker opens their workspace and accepts the invitation. Choose one branch or all active branches of that shop. Managers can edit details of the branches they can access. The owner can change staff roles and branch access, suspend access temporarily, or revoke it. Pending invitations count toward the plan's staff limit.

## Shop details and look

The owner opens **Shop details** (in the *Shop settings* menu, or from the Branches and Staff pages) to set the shop name and type, phone, email and address in Bangla and English; a logo; one of six colours; opening hours for each day in Bangladesh time; which of the six large cards show on the workspace and in what order; and a one-click list of **starter service categories** for the type of shop. The starter categories have no prices and are never added twice. Choosing "Arrange for my type of shop" only suggests a card order for the type chosen in the form. Nothing changes until the owner saves.

The details live in the existing `tenants.settings` JSON column, so there is no new table or migration. The logo is re-encoded as a PNG of at most 256 pixels (JPG, PNG or WebP in, SVG refused, GD required), stored on the private `shop-assets` disk and recorded in `files` without an upload session. Only signed-in members of that shop can load it. Once something is saved, the workspace shows a coloured band with the logo, the phone number and "Open now" or "Closed now". Opening hours cover a single day (no hours that run past midnight) and a shop that saves nothing sees the workspace as before.

## Support requests

A shop owner opens **Help and support** (in the *Shop settings* menu) to write to the platform team: a subject, the details, and whether it is normal or urgent. Answers appear in the same thread, the workspace shows a notice when the team has answered, and either side can close a request. A closed request cannot be reopened; open a new one. Up to five requests can be open at a time, and messages are plain text (no HTML, no attachments).

People with shop-review access (and a confirmed authenticator code) answer from **Platform → Support**: three lists (waiting, answered, closed; urgent first, then oldest first), taking or releasing a request, changing its priority, replying and closing. The shop owner never sees the name of the person who answered, only "Support team". Audit entries record who did what, never the message text. Tables: `support_tickets` and `ticket_messages`.

## Public site pages

People with plan-management access (and a confirmed authenticator code) write pages for the public site in **Platform → Pages**: an address, Bangla and English titles and text, a short description for search engines, and a draft or published state. Published pages open at `/bn/page/{address}` and `/en/page/{address}`, are linked from the footer (up to eight) and are listed in the sitemap. English readers see the Bangla text when there is no English text.

The text is plain: a blank line starts a new paragraph, a single line that begins with `## ` is a heading, and nothing else is understood. Everything is escaped when shown, so a page can never carry HTML or script. The address cannot change after the page is created, pages are never deleted (unpublish instead), and there can be at most 30. Table: `site_pages`; the empty `tenant_id` column is kept for shop websites (M36) later.

## Coupons

People with plan-management access (and a confirmed authenticator code) create discount codes in **Platform → Coupons**: a code, a percent (up to 90%) or a fixed amount, the first and last day (Bangladesh time), an optional limit on how many times it can be used, and an on/off switch. After saving, only the last day, the limit and the switch can change, so what a shop was promised stays true.

A shop owner types a code on the billing page and presses **Apply** to see the price after the discount before sending the payment. The payment keeps its own discount, and the reviewer sees the coupon, the plan price and the amount to confirm. A coupon never makes a plan free, because every payment is checked against a receipt, and a coupon that would take off the whole price is refused for that plan. Each shop can use a coupon once. A payment that is waiting for review holds one use, a rejected payment gives it back, and an approved payment writes the redemption to `usage_logs`. The last use is taken under a lock, so two shops cannot both get it. Codes can be tried 20 times a minute.

Tables: `coupons`, and `usage_logs`, which is only ever added to. `subscription_payments` gets `coupon_id` and `discount_amount`. The empty `tenant_id` column of `coupons` is kept for shop-level coupons (M31) later.

## Passport photo

Open `/tools/passport-photo` to use the free editor. Choose a JPG, PNG, or WebP photo, or allow browser camera access on HTTPS or localhost. Adjust the crop with the pointer or sliders. The editor supports rotation, centering guides, brightness and contrast, undo and redo, standard dimensions, and custom millimetres. **More options** includes 150, 300, and 600 DPI. JPG and PNG downloads include pixel dimensions and density metadata. Photos are processed in the browser with no image upload or saved draft. [Browser camera access](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

In an active shop with **Passport photo studio (M03)**, an owner, manager, or operator can select an accessible branch and open **Passport photo** from the workspace. Choose an A4 or 4R sheet, copy count, and optional cut marks. Download the print PDF or print from the browser. Use the matching paper size and **Actual size** or **100%** on the printer. Verify the issuing authority's requirements separately when preparing a photo for an application.

The size list has a **Sizes by country** group: 35 × 45 mm (UK passport, Bangladesh visa), 2 × 2 inch (United States), 45 × 55 mm (Bangladesh passport, printed) and 35 × 50 mm (Malaysia). **They are examples.** Only the UK 35 × 45 mm figure was confirmed against an official page (GOV.UK). The United States size is the long-standing State Department standard. The Bangladesh and Malaysia figures come from commercial photo-tool sites and one embassy-linked guide, and those sources disagree with each other for Bangladesh (45 × 55, 35 × 45 and 25 × 30 mm all appear). Saudi Arabia, UAE, Qatar and Kuwait are left out because no consistent figure was found. The page tells the user to check the current rules of the embassy or office before use.

**Background colour** applies to transparent areas. Turn on **Change a plain background colour** to repaint the wall behind the person without any model or upload: the colour is read from the four corners, and the matching area connected to the photo's edge is repainted in the chosen colour with a softened edge. It works for plain, evenly lit backgrounds that differ from the person. A busy background, a background close to the hair or clothes, or an uneven shadow can leave patches, so the page warns when the corners disagree or when the change covers most of the photo. This needs no model and suits a plain wall.

**Make passport photo** appears as soon as a photo is chosen. One press removes the background (white unless another colour is picked) and sets zoom and position from the head found in the model's masks: top of hair (or cap or scarf) to the bottom of the face skin. For 35 × 45 mm it aims for a 34 mm head with 4 mm above; the figures for other sizes are proportions in `resources/js/photo/framing.ts`, not confirmed rules of any office. Changing the size recomputes the framing until it is adjusted by hand. A head that is cropped too close, too small or too near an edge is reported instead of leaving empty strips; with several faces the largest is used and the page says so. A tilted head is not straightened.

**Remove background automatically** (FR-03-06) works on busier backgrounds. It runs MediaPipe's multiclass selfie segmenter in the browser and puts the chosen colour behind the person with a soft edge; **Bring back the original background** or **Undo** restores the photo. The photo is never uploaded. Nothing is fetched until the button is pressed; then about 30 MB (the model and WebAssembly, less when the server compresses it) comes from this site under `public/segmentation`, not from a CDN. `npm run build` (or `npm run dev`) copies the WebAssembly into `public/segmentation/engine`, so build before deploying; the model and its licence notice are committed. The build also removes the library's usage reporting to Google. It is made for one person with head and shoulders filling much of the photo; other people in the picture are kept, and when no face is recognised nothing is changed. Hair edges, loose strands and clothes close in colour to the wall can come out wrong, so look at the result enlarged before printing.

In a shop that also has **QR file transfer (M11)**, the studio shows **Photos sent by QR**: the 12 most recent clean, unexpired JPG, PNG, or WebP files received in the selected branch. **Use this photo** loads one into the editor, and **Open the QR to receive photos** goes to the transfer page. PDFs are not listed.

## NID and ID copy

Open `/tools/id-copy` to lay out one copy set on A4. Add the front, back, or both as local JPG, PNG, or WebP files. Place the four handles on the edges of each card to correct its angle and perspective. Set the measured card dimensions if the standard 85.60 × 53.98 mm size differs from the source. Arrange both sides side by side or stacked. [ISO/IEC ID-1 nominal dimensions](https://www.iso.org/obp/ui?_escaped_fragment_=iso%3Astd%3Aiso-iec%3A7810%3Aed-3%3Av1%3Aen)

When a photo opens, the editor tries to find the card's four corners on its own. It reads the surface colour from the photo's border, takes the largest area that differs from it, and uses that area's extreme points as corners. No model or upload is involved. It only reports a result when the border is one even colour and the shape is card-like, and otherwise says the edges were not found and leaves the handles on the frame. **Find edges again** repeats the search, and the handles always remain adjustable. A photo of a white card on white paper, a busy table, or a card that fills the whole frame is not detected.

The size list also offers **Passport (data page)** at 125 × 88 mm, the ICAO Doc 9303 Part 4 data page size, and **Birth certificate (A4 paper)**. An A4 certificate cannot print edge to edge, so the second option scales it to the 190 mm printable width (190 × 268.71 mm, about 90%). It is a fit-to-page copy, not an actual-size one, and the page says so. Choosing either preset stacks two sides vertically, because two do not fit side by side.

**Reduce shadows and even out the light** brightens the dim side of a card by up to 1.8 times, relative to the brightest area. It follows broad changes in light across the card and keeps small dark areas such as the portrait dark. It does not remove a sharp cast shadow, such as a finger.

Turn on grayscale or use **Cover private details** before exporting. Covered areas are drawn into the copy itself. Use **Clear all images** when finished. The editable images stay in browser memory for the session. The downloaded file and printer queue are managed by the device.

In an active shop with **NID and ID printing (M04)**, the owner, manager, or operator selects an accessible branch and opens **ID copy** to repeat copy sets on one sheet. Choose A4 and **Actual size** or **100%** when printing.

## Resize a signature

Open `/tools/signature-resize`, choose a local JPG, PNG, or WebP image, and trim the empty space or draw a crop. Select a pixel preset or type the dimensions requested by the form. The editor preserves the signature's proportions inside the selected output size. Paper cleanup and a transparent PNG background are optional. DPI is stored as metadata and leaves the pixel dimensions as selected. [Browser image encoding](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob)

Enter an optional maximum file size in KB. The limit uses 1,000 bytes per KB and is checked against the finished file, including metadata. JPG quality adjusts to fit the limit while keeping the selected pixel dimensions. If the output is still over the limit, change the settings before downloading. The preview shows the actual export and its byte count.

In an active shop with **Photo and signature resizing (M18)**, an owner, manager, or operator can open **Resize signature** after selecting an accessible branch. The source and edits stay in browser memory. Use **Clear image** after finishing.

## Resize a photo

Open `/tools/photo-resize` and choose up to 20 local JPG, PNG, or WebP photos at once. Set the width, height, and an optional maximum size in KB, or pick a **form size** from the list. **Fill the size** crops the photo to the frame. **Keep the whole photo** leaves the photo whole and pads the rest with white. Each photo has its own position and zoom controls. Photos are never uploaded. They stay in browser memory until you use **Clear all photos**.

Every photo is exported as a JPG at 300 DPI. The quality is lowered until the file fits the limit, and a photo that still does not fit is marked **Over the limit** and cannot be downloaded. A form size can also set a minimum file size. A photo under that minimum is flagged. You can download one photo or all of them. The downloads run one after another with a short pause, so the browser may ask once to allow several downloads.

The form sizes (job, admission, US visa) live in `resources/js/resize/presets.ts`. **They are examples.** The numbers came from search-result summaries on 2026-12-23. The original circulars were not opened. Only the US State Department, CUET, and DU sources are official. The Teletalk figure comes from a secondary guide that quotes a 2023 circular. Each form changes its rules and no preset has been checked against a live form, so the page tells the user to confirm the size against the current notice. Nothing is hidden behind a preset: any field can be edited and the preset then becomes **Custom size**. The same sizes appear on the signature tool for the signature part of the form.

In an active shop with **Photo and signature resizing (M18)**, an owner, manager, or operator can open **Resize photo** after selecting an accessible branch.

## Document scanner

Open `/tools/document-scanner`. Add up to ten JPG, PNG, or WebP pages at a time or take photos with the device camera. Camera access works on HTTPS or localhost with browser permission. For paper photographed against a contrasting surface, try **Find paper edges**. Use the manual crop, tilt, rotation, contrast, and shadow controls to adjust the result. Review any page marked as possibly blank before removing it. [Browser camera access](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

Type or paste Bangla and English into **Page text** to correct it manually. Move pages up or down to arrange the document. **A4 PDF** downloads the page images, **Text file** exports the edited text in the same page order as UTF-8, and **Download Word (.docx)** writes the same text to a Word file, line for line, with each scanned page on its own page. Neither export keeps the look of the original paper. Page images and text stay in browser memory. Use **Clear all pages** after finishing.

In a shop with **Document scanner and OCR (M05)**, an owner, manager, or operator can select an accessible branch and open **Document scanner**. Text recognition is described below.

**Reading text (OCR).** *Read text from picture* reads the shown page, with the crop and adjustments applied, as Bangla and English (or one of them) with Tesseract in the browser; the picture is not sent anywhere. The worker, core and language data are served from `public/ocr` and fetched only on request. `npm run build` (and `npm run dev`) copies the worker and core from `node_modules` into `public/ocr/engine`; the `tessdata_fast` language data is committed in `public/ocr/lang` (sources and licence in `public/ocr/NOTICE.txt`). Results need checking: handwriting, blurry or small text, tables and mixed layouts read poorly.

## PDF tools

Open `/tools/pdf` and add PDF, JPG, PNG, or WebP files. Use the page list to change the order, rotate pages in 90° steps, and select what to include. To merge, add more than one file. To split, download one selection, then select and download the next group. Each image is fitted on one A4 page. Existing PDF pages keep their source dimensions.

The workspace accepts up to 100 pages, including up to 20 images, and 40 MB of PDF input in total. Use image files up to 20 MiB each. Input and edits stay in browser memory. Use **Remove all files** to clear the workspace. PDF editing loads `pdf-lib` on demand. Use unprotected PDFs and keep the originals when they contain signatures, fillable forms, bookmarks or internal links. A page export creates a new PDF and may omit these document features. [PDF-LIB page copying API](https://pdf-lib.js.org/docs/api/classes/pdfdocument#copypages)

Under **Before you download** the page offers three finishing options that apply to the selected pages:

- **Add a watermark**: diagonal text across every page, in light, medium, or strong tone.
- **Add page numbers**: bottom left, centre, or right, with or without the total ("1 / 5"). Digits follow the chosen language.
- **Make the file smaller**: re-encodes the JPEG images inside the PDF to at most 1,600 px (medium, quality 70%) or 1,100 px (strong, quality 50%). Only JPEG images with 8-bit RGB, grey, or ICC colour are touched. Images with transparency, masks, or other formats are left alone, an image that would not shrink by at least 10% keeps its original, and the page shows the size before and after and how many images changed. Text and vector content are not changed.

The watermark and page numbers are drawn with the page's own font and placed as pictures, so Bangla text and digits come out correctly, but they cannot be selected or searched as text in the PDF. They are positioned as the page is displayed, including rotated pages and pages whose box does not start at zero.

A damaged PDF is repaired as a side effect of reading and exporting it: `pdf-lib` rebuilds the cross-reference table when it saves. A wrong `startxref` offset, a zeroed cross-reference table, text before the `%PDF` header, stray bytes between objects and a missing `%%EOF` were each read and exported as a clean three-page file. A truncated file cannot be recovered. It is refused with a message that the file may be incomplete. This is not a salvage tool and it cannot show what a recovered page looks like.

Pages can also be drawn in the browser with PDF.js. Its standard fonts, character maps and two scanner image decoders are copied into the build from the installed package and fetched only when a PDF needs them.

- **Save pages as pictures** (FR-06-07): PNG or JPG at 96, 150 or 300 DPI, one file for one page and a ZIP for several. A canvas is limited to 16 million pixels, so very large pages come out smaller and the page says how many. The pictures of one download may total 250 MB.
- **Black out** (FR-06-15): draw boxes on a page preview (or add one and move it with the arrow keys). While any listed page has a box, the download is a new PDF in which *every* page is a 200 DPI picture with the boxes painted in, so no text, object, link, comment, form value, attachment or file detail of the source is carried over. Word and Excel are off meanwhile. Removing a sensitive page, or splitting, is not redaction: a page copy can keep hidden parts of other pages, for example those a link points to.
- **Compare two PDFs** (FR-06-14): pages are matched by number. The words removed and added are listed, and each pair of pages is shown side by side or with differing pixels marked. File details, links and comments are not compared.

In a shop with **PDF management (M06)**, an owner, manager, or operator can select an accessible branch and open **PDF tools**. Password protection and fillable forms are not built.

## QR and barcode

Open `/tools/qr-barcode` to generate and download a PNG. Use **QR code** for links or Bangla and English text up to 600 UTF-8 bytes. Use **Code 128 barcode** for up to 48 printable ASCII characters, such as an internal job or stock reference. Use **EAN-13 barcode** with an existing product number. Enter 12 Bangla or English digits to calculate the check digit, or 13 digits to verify it. [QR Code format](https://github.com/bwipp/postscriptbarcode/wiki/QR-Code) · [Code 128 format](https://github.com/bwipp/postscriptbarcode/wiki/Code-128) · [EAN-13 format](https://github.com/bwipp/postscriptbarcode/wiki/EAN-13)

Select **Generate code**, check the preview, and download the PNG. Retain the white border when placing the image on labels or print layouts. Input, previews and PNG rendering stay in browser memory. In a shop with **Graphic design (M10)**, owners, managers and operators can open the tool after selecting an accessible branch.

## Bangla tools

Open `/tools/bangla` for three tools that work in the browser; nothing typed is sent to the server or saved. **Number in words** writes a number or a taka amount in Bangla and English words with lakh and crore (up to 13 digits; the amount form adds taka, poisha and "only"). **Bangla and English dates** converts both ways using the national calendar of Bangladesh in use since 2019: the year starts on 14 April, the first six months have 31 days, Falgun has 29 days (30 in a leap year) and the other months have 30. Printed calendars from before 2019 differ by a day in some months, and the page says so. Dates run from 1900 to 2100. **Type Bangla in Roman letters** turns text such as `ami bhalO achi` into আমি ভালো আছি by a simple scheme of our own, listed on the page, and not a copy of Avro or any other keyboard. Each result has a copy button, and a warning appears before leaving the page with text still in the box.

In a shop with **Bangla language tools (M20)**, owners, managers and operators open the same page at `/app/tools/bangla` from the **Documents & PDF** menu group. The conversions are in `resources/js/bangla`, and `npm run test:js` runs their tests with Node's built-in test runner, including a check of every day from 1900 to 2100 in both directions.

Built: FR-20-10 (number to words), FR-20-11 (date conversion) and FR-20-13 (phonetic typing). Not built: Bijoy and Unicode conversion and font mapping (20-01, 20-02, 20-12, which need a verified mapping source), spell check (20-03, which needs dictionary data), the optional AI and voice tools (20-04, 20-05, 20-06, 20-08, 20-09) and OCR (20-07; the document scanner reads text from pictures, but the Bangla tools page does not). The Hijri calendar is left out.

## CV and biodata

Open `/tools/cv` to write a CV, an ATS CV, a biodata, a marriage biodata, a cover letter or a job application, in Bangla or English, and save it as an A4 PDF. The document is written and kept in the browser: the text, the photo and the kept versions are never sent to the server or stored there, and leaving or closing the page clears them. The language printed on the paper is chosen separately from the language of the page.

A **CV** has three layouts (classic, modern with a side column, compact) and takes a photo, which is cropped from the middle to 3:4 and made small in the browser. An **ATS CV** has no photo and one column so that screening software reads it in order. A **biodata** and a **marriage biodata** start with a list of rows to fill in (the person may rename, remove or add rows), and only rows with a value are printed. A **cover letter** and a **job application** have a letter form and a sample text to start from. A job advertisement can be pasted in to see which of its most repeated words appear in the document; this is a plain word count, not AI, and it does not promise a result.

**Keep the current version** stores up to ten versions while the page stays open, and **Save to a file** and **Open a file** keep a document as a `.json` file, photo included, which is refused unless it is one of ours and within the size limits. **Make a PDF** uses the browser's print window on a named A4 page with 12 mm margins: choose "Save as PDF", A4, and turn off headers and footers. **Download Word (.docx)** writes the same content as an editable file made in the browser, with Word's own heading styles, tables for the personal details and the photo beside the name; it has one column whatever the layout, so it can look different from the preview (`resources/js/cv/word.ts`). On a phone the paper is shown scaled down, with a switch to view it at full size.

In a shop with **CV and Resume Builder (M07)**, owners, managers and operators open the same page at `/app/tools/cv` from the **Documents & PDF** menu group. The model, the keyword count, the file format and its checks are in `resources/js/cv`, and `npm run test:js` tests them. This page is also the public CV maker of FR-36-09.

Built: FR-07-01 to 07-08, 07-10 and 07-12. Partly built: version history (07-09) lasts only while the page is open, because a saved CV holds personal data and the computers in a shop are shared, so a file is the way to keep one. Not built: optional writing assistance (07-11).

## Compress images

Open `/tools/image-compress` and choose up to 20 JPG, PNG or WebP photos. Nothing is uploaded; the photos stay in browser memory until you use **Remove all photos** or leave the page. Make them smaller **by picture quality** (a slider from 30 to 95, 75 to start) or **to a file size** (10 to 20,000 KB; the highest quality that fits is found, and if quality alone cannot reach the size the picture itself is made smaller by a fifth, up to five times). A **longest side** of 4000, 3000, 2000, 1600, 1200 or 800 pixels can also be set; a picture is never enlarged. Each photo shows its size before and now, the percentage saved, its dimensions and the quality used, and says so plainly when the result is not smaller than the original or is still over the limit, in which case it cannot be downloaded.

Every photo is saved as a JPG and transparent parts turn white. Because each photo is drawn again and encoded by the browser, camera and location details (EXIF) are not kept; the page says so. The size search and the naming are in `resources/js/compress/plan.ts` and tested with `npm run test:js`. Built: FR-36-03. No shop module owns this tool, so there is a public page and no studio page; shops use the same page.

## Voter slips (restricted module M09)

A shop that holds a written authorization to give voters a slip can print plain information slips from an authorized list. The module is **restricted**: it is not a plan module and cannot be put in a plan (`PlanCatalog` does not list it, and publishing a plan with `M09` is refused), it is not on the public free tools, and nothing about it is visible to a shop until a platform reviewer has recorded an authorization for that shop.

**The admin list.** **Voter slips** in the platform side menu (`/admin/voter-slips`, shop reviewers only) lists every active shop, or every shop that ever had an authorization, with its state, last day and slips printed, and links to that shop's authorization page. It holds no voter data.

**The authorization.** A platform shop reviewer (second factor required) opens a shop from that list, or **Voter slip authorization** from a shop's review page (`/admin/shops/{shop}/voter-slips`), and records the reference of the written document, who issued it, the election, the area or scope, the first and last day, and the most days a list may be kept (1 to 365). The reviewer must tick that they checked the document, cannot do it for a shop they work in, and can only do it for an active shop. It is saved as an append-only audit event (`voter_slip.authorization_recorded`); the newest event decides, so a new record replaces the current one, and **End authorization** (with a reason) adds `voter_slip.authorization_revoked`. No new table: state, dates and history live in `audit_logs`, and the aggregate print count lives in `usage_logs` (metric `voter_slip_printed`, module `M09`).

**The shop.** Once an authorization is on record, the shop's owner and managers (not operators, cashiers or accountants) see **Voter slips** in the Documents & PDF menu and open `/app/voter-slips`. Loading a list and printing need the authorization to be running (first day reached, last day not passed, not ended) and a running plan term. Otherwise the page still opens, shows why, and deletes any list kept on that computer.

**Where the list lives.** The list is read, checked, kept and printed in the browser of one computer. The server receives only: a count and a random batch id when a PDF is made, and a row count and a last day when a list is kept, or a row count and a reason when it is deleted. No name, voter number or centre is ever sent (the browser check records every request and finds none). The list is encrypted with AES-GCM; the key comes from a passphrase (PBKDF2-SHA256, 600,000 rounds) that is stored nowhere, so a lost passphrase means the list must be deleted and loaded again. Only the last day, the row count and the time of loading are readable without the passphrase, so an old list can be deleted without it. The page deletes a list that is past its last day, or whose authorization is not running, as soon as it is opened, checks that it is gone, and tells the server; it locks the list after 10 minutes without use. A list that is never opened again on that computer is not deleted, because there is no cloud sync and no remote way in by design.

**What it can do.** Load a CSV or text file, or a PDF list whose text can be selected (see below), with the columns serial (optional), name, voter number, polling centre and area (optional); headings in Bangla or English are matched, and a person confirms each column. A column the file does not have (usually the polling centre, when the PDF names it in a heading line) can be typed once as "same for every row". Every row is checked (FR-09-06) and a repeated voter number is kept once (FR-09-07); rows that fail are left out, counted by reason and never repaired. Only those five fields are kept. Find one voter at a time (a name needs 3 letters, a voter number 6 digits, a shorter number is a serial inside a chosen centre; at most ten answers; no way to show the list on screen or save it as a file), add up to 500 to a batch, and make an A4 PDF with four, six or eight neutral slips per sheet (chosen by the person; the writing is bigger on the bigger slips) in Bangla or English: serial, name, voter number, polling centre, area and an optional date, and the line "for information only, not a voter card". No symbol, candidate, party, photograph or request for a vote. The slips are drawn as pictures so Bangla prints the same everywhere. The model, the checks, the lookup, the slip layout and the encrypted store are in `resources/js/voterslip`, tested with `npm run test:js` using only invented people.

**Many lists, one area at a time.** Several Commission PDFs (at most 40, all of them Commission lists) can be chosen together: each is read in turn, the rows are joined, and a voter number that comes twice is kept once. A Commission list has no polling centre, so the page asks for the centre of each area (the area is the voter area, ward and union from the page headings) and refuses to keep the list until every area has one; everyone in an area gets that centre. After the list is kept, **All the slips of one area** lists each area and centre with its number of people. Choosing one makes the slips of everyone there, in serial order, as PDFs of at most 500 slips each (a larger place is split into parts, one button each), with the language, date and slips per sheet set in the batch box. Each PDF is counted on the server like any batch (a count and a random id, nothing else). This changes one earlier rule: the list still cannot be shown on screen or saved as a data file, but the slips of a whole place can now be written out, so the reviewer's authorization should cover that. Gender is not a field (only the five fields are kept): a men's and a women's list of the same ward join into one area. Not built: father's name on the slip (it would mean reading and keeping another field).

**Reading a PDF list.** PDF.js (`pdfjs-dist`, pinned to one version, the legacy build for older browsers) is fetched only when a PDF is chosen, and runs in a worker made for that one file. The file is read from memory: no request carries it, and the reader runs no script and fetches nothing. Only the text is read. Text pieces are put into lines by their position, a line is split into cells where the gap is wide, a line that names the name and voter-number columns is taken as the heading (and the same heading on later pages is dropped), and the lines with the usual number of cells are the rows. Every other line is **listed on the page with a count**, and lines that look like rows but have another number of cells (an empty cell is the usual cause) are reported as a problem, because those voters are not in the list. The first rows are always shown so a person can check the text. A PDF is refused, with its own message, when it has no text (a picture or a scan; no OCR is done), is password-protected, is damaged, is over 25 MB, or has text that came out broken. **Known limit:** a PDF stores drawn glyphs, not text, and some makers (a browser's "save as PDF" is one) leave out the mapping back to Bangla letters: the reading then has missing characters and vowel signs in the wrong place. The page detects the common signs of that (missing-character marks, a vowel sign at the start of a word or after another vowel sign, many leftover font codes) and refuses the file or leaves out that row, but a sign that sits one consonant too early cannot be detected, which is why the first rows are shown. The generic reader refuses the Commission's own lists for exactly this reason; they are read by the layout reader below.

**The Commission's own list layout.** One real Commission list (iText 7.1.8, 25 pages, 408 male voters, no photos; used only on the one computer, never copied into the repository, the tests or the docs) showed that its single embedded font maps only about 69 basic letters back to Unicode. Every other glyph (the vowel signs ে and ৈ, the reph, joined letters, ু signs) comes out as a character whose code is the glyph number, and the signs that go before a letter are in drawing order, ahead of it. So `resources/js/voterslip/ecFont.ts` holds a table from that font's glyph numbers to Bangla (`GLYPHS`), moves each sign after its letter, and turns anything it does not know into a missing-character mark, which makes the row fail the broken-text check and be left out (nothing is guessed). The decoder runs only when the text is in drawing order (more `িপতা:` than `পিতা:` labels), so a correctly encoded PDF is never scrambled. `ecList.ts` then reads the layout: a cover page, a heading per page, and three columns of blocks, each with `<serial>. নাম: …`, `ভোটার নং: <12 digits>`, father, mother, occupation with date of birth, and address. Only the serial, the name, the voter number and the area (voter area, ward and union from the headings, carried across pages) are taken; father, mother, occupation, date of birth and address are never read into a row, and the tests check that. The list does not name a polling centre, so the person types it once in "same for every row". A block without a voter number is counted and reported, not guessed. On the real file: 408 blocks, 0 unread, serials 1 to 408 in order, every voter number 12 digits, one area text for all, 407 rows kept after a centre is typed and 1 left out because its name has a glyph that is not in the table; read in under a second. In Chrome the same file was loaded at 1280 and 360 px in Bangla and English (64 checks, counts only, no screenshot), kept as 407 encrypted voters, and the only request that was not a page fetch carried `rows: 407` and a date.

**Never.** No tracking of who voted, who came, anyone's leaning, or any contact list; no export of the list as data (the slips are the only output); no cloud copy; no real voter data in development or tests (every name and number in the tests and the sample file is made up).

Built: FR-09-01, 09-06 to 09-11 and 09-13 to 09-15. Partly built: election setup (09-02) is the election name on the authorization and an optional date on the slips; the area and centre catalogs (09-03, 09-04) are read from the loaded list, with no catalog to edit; the authorized file import (09-05) takes CSV, text and text-PDF files, one file at a time; usage billing (09-12) records counts but nothing is charged. Not verified: lists from other areas, women's lists and lists with photos (the glyph table comes from one list; a letter that is not in it leaves that row out and is counted), a Bangla speaker's check of the glyph table (glyphs 145, 148, 162, 221, 306 and 307 are left unmapped on purpose, and 209 ক্ক, 140 ন্ and 246 জ্র are only moderately certain) and of a sample of decoded names against the PDF before printing, a scanned list (no OCR), lists past 3,000 rows in a browser (the limit is 50,000), many PDFs from really different areas (tried only with the one list and two copies of it whose ward digit was changed), and a full 500-slip PDF at eight to a sheet (four to a sheet took 12.5 s and 62 MB).

## Receive files by QR

After selecting an accessible branch with **QR file transfer (M11)**, an owner, manager or operator can open **Receive files by QR**. Create a link, share its QR or URL, and give the customer the six-digit PIN separately. The link is valid for 30 minutes. Reopen the studio page from the shop URL that the customer's phone can reach before generating the QR. The initial screen displays the link and PIN together once.

Customers can send up to five PDF, JPG, PNG or WebP files per link, with up to 20 MB per file. The inbox updates automatically. Staff can preview images and PDFs and download files in the receiving branch. A PDF is drawn page by page in the browser with PDF.js (first 20 pages; no script, form or link from the file is run or kept), so it also works on phones; letters or pictures can look a little different from the downloaded file. Closing a link stops new uploads. Received files remain available for 24 hours from receipt. While scanning is on and the scanner does not answer, no new link can be made: the button is off, the page says why and the server refuses; files already received can still be downloaded. The page refreshes often, so it remembers the scanner's answer for 30 seconds and may show the button for that long after the scanner stops; making a link always asks the scanner again. Where the plan and role also allow jobs, **Open a job for this file** starts the new-job form with the file's name in the note, which can be changed before saving. The file is not attached to the job and is still removed after 24 hours.

Run a local ClamAV daemon with updated definitions and bind it to `127.0.0.1`. The app uses `M11_CLAMAV_PORT=3310` by default. Set ClamAV's `StreamMaxLength` to at least 20 MiB (for example `25M`; a larger file cannot be checked and is refused) and enable `AlertEncryptedDoc` and `AlertExceedsMax` so the daemon flags files it cannot inspect fully. While scanning is on, uploads are accepted only after a clean verdict. For five 20 MB files in one send, set PHP `upload_max_filesize` to at least `20M` and `post_max_size` to at least `110M`, and let the web server accept a request that large. With lower PHP limits the upload page tells the customer before sending: at most `upload_max_filesize` a file, and about 1 MiB less than `post_max_size` a send. Exclude `/receive/` capability URLs (temporary links and `/receive/counter/`) from access logs. [ClamAV daemon protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html) · [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)

**Without ClamAV.** Where the host has no ClamAV, set `M11_SCAN=off` in `.env` (where configuration is cached, run `php artisan config:cache` again). Files are then taken without a virus scan. Only the word `off` (in any letter case) does this: with any other value, or none, a scan is required, and a daemon that stops does not switch it off. While it is off, the studio page says that files are not checked for viruses, each file taken in that time is marked **Not checked for viruses**, and links can be made without a daemon. The type, size and image checks stay the same. Nothing on the server then looks for malware, so keep antivirus switched on on every shop computer that opens received files. The SRS requirement to scan server uploads is not met in this mode. When scanning is switched on again, files taken while it was off are no longer listed, previewed or downloadable.

**Counter QR (FR-11-01).** Each counter of a branch can have its own permanent QR, printed once and kept there, up to 10 a branch (the switched-off ones included). An owner or manager presses **Make the counter QR** for the first and **Add counter** for the next. Each counter has a name of up to 40 characters that no other counter of the branch has, and renaming it does not change its QR. Owners, managers and operators see every counter's QR and **Today's PIN** on the studio page. A customer scans a counter's QR and gives their name (required), a mobile number (optional; Bangladeshi, or international with its country code), the files and that counter's PIN of the day (Bangla or English digits). The same checks apply as for a temporary link: up to five PDF, JPG, PNG or WebP files of up to 20 MB each at a time, image dimensions, the ClamAV verdict (no verdict means refused, unless scanning is switched off as above) and removal after 24 hours. Staff see each file marked with its counter's name, with the sender's name and number beside it, and can show one counter's files at a time when there is more than one. These files are not listed among the links, and a customer is never shown anyone's files or names.

The PIN has six digits, is each counter's own, is new each day by the Dhaka date and is never printed. **New PIN** (owner, manager or operator) changes it at once. It is worked out from `APP_KEY`, so it is not stored and needs no scheduled job. Only owners and managers can add or rename a counter, **Make a new QR** (that counter's old printout stops working), **Switch off** a QR or switch it on again. Counter QRs need M11 and stop while the plan, shop or branch is not active. Making, renaming, replacing, switching and PIN changes are audited. **Print poster** gives an A4 sheet with the shop's and the counter's name, the QR and instructions in Bangla and English.

Limits (constants in `app/TransferCounter.php`; the request limits are in `AppServiceProvider`). One sender (an IP address, or the /64 of an IPv6 address): 12 submissions a minute and 60 an hour across all counters; at one counter, 8 wrong PINs in 15 minutes, 20 in a day and 60 files a day. One counter: 150 files a day (up to 3 GB, each file removed after 24 hours); 40 wrong PINs in 15 minutes and 150 in a day from all senders together, after which that PIN takes no tries (pressing **New PIN** opens it again). The limits use the client's address, so behind a reverse proxy or CDN configure Laravel's trusted proxies, or every customer counts as one sender.

The QR holds the address the staff are using when they print it. On `localhost` or `127.0.0.1` phones cannot open it, and the page says so: open the studio with the address phones can reach, then print. Changing that address or the domain means printing the posters again. Phones on a plain-http network address work only in local development (`APP_ENV=local`, where `app/Http/Middleware/EncryptHistory.php` leaves history encryption off); a real deployment needs HTTPS. Changing `APP_KEY` leaves a printed QR working, but it can no longer be reprinted (make a new one) and today's PINs change. Run the migrations before using the transfer page: `create_upload_counters_table` adds `upload_counters` and `upload_sessions.counter_date`, and `allow_several_counter_qrs_per_branch` adds counter names and `upload_sessions.upload_counter_id` (a QR printed before it keeps working, under the name কাউন্টার ১). The second can be rolled back only while no branch has more than one counter; rolling back the first stops every printed counter QR.

Run Laravel's scheduler so `transfers:prune` removes expired files and unusable links every five minutes. For a local run, start `php artisan schedule:work` or invoke `php artisan transfers:prune` for an immediate cleanup. Serve the application with `public` as its document root. The transfer directory also denies direct Apache access for XAMPP development. Back up the database and disk before rolling back a migration that drops transfer metadata. [Laravel scheduler](https://laravel.com/php/docs/13.x/scheduling#running-the-scheduler)

## Print orders

**Print orders (FR-28-01, FR-28-04, FR-14-06 to FR-14-09).** A shop whose plan has both **QR file transfer (M11)** and **Printer management (M14)** can set any counter QR to take print orders: on **Receive files by QR** an owner or manager chooses **Orders prints** for that counter. A counter only takes files until this is chosen, and its printed QR stays the same either way. Temporary links never make orders.

A customer at such a counter chooses black and white or colour and the number of copies (1 to 99) for each file, sends them, and is then shown a token number. A picture starts as colour and a PDF as black and white. Numbers run through the branch, all its counters together, and start again at 001 each Dhaka day. The number is shown once, so the page asks the customer to keep a screenshot.

**Print orders** in the menu (owner, manager and operator) lists today's and yesterday's orders, newest first, and refreshes every few seconds, with a short sound for a new one. A browser gives no sound until the page has been clicked. Opening an order shows its files with a preview, with colour and copies already set as the customer asked. Staff can change them for each file and, for a PDF, give the pages (for example `1-2,4`); for the print they choose A4, A3, Legal or 4x6 paper and one or both sides. Black and white and colour are printed separately, so that each can go to its own printer.

Printing is done by the browser: every page is first drawn as a picture, the browser's print window opens, and staff choose the printer there (for both sides, Two-sided must be on there too). The browser cannot report what the printer did, so the page asks whether it came out properly and records only what staff confirm. The order is **Ready** when every file has been confirmed, and staff then press **Handed over**. At most 200 pages go to one print. A PDF that cannot be drawn is downloaded and printed by hand, then marked with **I printed the download**. While virus scanning is on, ClamAV refuses password-protected files at upload (`AlertEncryptedDoc`).

Files are still removed after 24 hours. The token, the customer's name and number, the print settings and who confirmed them are kept (names of files are not), for the bill (see [Billing a print order](#billing-a-print-order)). Opening, printing and handing over need the branch's own access; printing confirmations and handovers are audited. The migration `create_print_order_tables` adds `upload_counters.mode`, `queue_tokens` and `print_jobs`; it cannot be rolled back once an order exists. To stop taking orders, set the counter back to **Gives files**.

### Auto print

**Auto print (FR-14-10, FR-14-13).** A counter can be set to **Auto print** instead of **Orders prints**. A shop PC running the **Print Agent** then prints its orders with nothing pressed, **before any money is taken**, so a customer who does not come costs the shop the paper and ink.

**Connecting a PC.** Build the program once with `print-agent\build.cmd` (it uses the compiler and libraries that come with Windows 10 and 11; nothing is installed) and copy `print-agent\bin\PrintAgent.exe` to the shop PC. On **Print orders** an owner or manager gives the PC a name and presses **Connect a PC**, then types the address and the eight-character code shown there into the program. The code works once, for 15 minutes. On the PC, choose the black and white printer and, only if the shop really has one, the colour printer: Windows drivers report colour for printers that have none, so the program does not guess. While PCs are connected and none has a colour printer chosen, a customer at an Auto print counter is not offered colour and everything is printed black and white. **Start with Windows** is off until ticked. Closing the window leaves the program working by the clock. The address must be `https`; `http` is accepted only for the PC itself or a private network address, for trying it out.

**What it prints.** Only orders of counters set to Auto print, of its own branch, oldest first, one whole order at a time, with the colour, copies, sides, paper and pages kept with the order. A file is held for a person, with the reason shown on **Print orders**, when the order has more pages (copies counted) than the counter's limit (20 unless changed, up to 500), a colour file has no colour printer chosen, the file cannot be read, Windows Defender finds a threat (or cannot check a file the server did not scan), or the printer refuses it. Staff then **send it to the PC again** (which also allows an order over the page limit) or press **I will print it** and print from the browser as usual.

**Nothing is printed twice by itself.** Before a file goes to the printer the program writes down that it may be on paper. After a power or network cut such a file shows **Not known whether it printed**; a person looks at the printer tray and decides. Files the PC had not yet sent to the printer go back to waiting. While a PC is printing an order, staff cannot print it from the browser; one not heard from for a minute counts as off.

**Stop all printing** (anyone who can open Print orders) stops every PC of the branch before its next file. **New code** and **Remove** (owner or manager) cut a PC off at once. A PC is known by its own token, of which the server keeps only the hash; on the PC it is locked to the Windows user. The calls the program makes are in `routes/agent.php` under `/agent`; they use no session or cookie. The migration `create_print_agents_table` adds `print_agents`, `upload_counters.auto_max_pages`, `queue_tokens.auto` and `print_jobs.print_agent_id`, `claimed_at` and `problem`; it cannot be rolled back once a PC has printed. To stop auto printing, set the counter back to another mode.

### Billing a print order

**Money for print orders (M13 with M14).** A shop whose plan also has **Sales and accounting (M13)** bills an order from the order itself. **Everyone who works in the shop** (owner, manager, operator, cashier and accountant) may make the bill and take the money, and nothing has to be set up first: no service list, price list or customer record.

**The bill.** Once something is confirmed printed, the opened order shows **Bill and money**: one line for each paper size in black and white or colour, with pages × copies as they were printed. A file printed from a download has no known page count, so the quantity is typed. The rate comes from the shop's price list, which an owner or manager may set under **Set print prices** below the order list; with no price saved it is typed on the bill, and any rate can be changed there. Services from the catalog or a typed line can be added, up to 20 lines.

**Money.** Cash, bKash, Nagad or bank (with the transaction number), in full or in part. **Bill only, money later** takes none. With **Customer profiles (M12)** the name and mobile of an order with money still due can be kept as a customer. The bill is an ordinary invoice with ordinary receipts, so the ledger, the cash day and shift rules, the reports, and voiding and refunds (owner, manager or accountant) work as for any other. The bill can be printed from the order.

**Money due.** Handing over prints that are not fully paid for asks first, and the audit record keeps what was owed. The **Money due** tab lists every printed order of the branch, of any day, that is not fully paid for. A cashier or accountant, who does not open print orders, finds the same list under **Print money** in the menu, with no files shown. **Customer did not come** closes an order with no bill; **Open again** takes that back.

Sending one bill twice makes one invoice and one receipt. An order whose invoice was voided is billed again. Because anyone may change a rate on a bill, compare the invoices with the price list if that matters to the shop; the invoice keeps the rate charged and the audit record keeps who billed. The migration `add_invoice_to_queue_tokens_table` adds `queue_tokens.invoice_id`; it cannot be rolled back once an order has a bill.

Not yet done: a trial on a real printer and phone, a price estimate on the phone, paper size and sides chosen on the phone, printer profiles in the print window, an installer and self-update for the Print Agent, and a signed program (Windows may warn when an unsigned `PrintAgent.exe` is first run). See the [plan](../docs/Auto_Print_Plan.md).

## Customer profiles and consent

Select an accessible branch in a shop with **Customers and jobs (M12)**, then open **Customers**. Owners, managers and operators use the shop's customer directory from their assigned branches. Add a name and optional phone number, email or address. Enter a Bangladeshi mobile number or an international number with its country code. Bangla and English digits are accepted. When another profile already has the number, saving says whose it is and offers to open it; the person can still save a separate profile, since a family may share a number.

Search by any part of a name, the whole phone number, or its last four digits or more. Where the number is shown masked (counter sales), only the four digits that are shown can be searched. The search is submitted in the request body. Open a profile to edit it, archive it, or record the customer's decision about using their contact details for job updates. Each change of decision adds a history entry. Archived profiles stay in **Archive** and can be restored. Refusal or withdrawal can still be recorded there. [Inertia standalone requests](https://laravel.com/inertia/docs/http-requests)

## Service jobs

Select a branch with **Customers and jobs (M12)** and open **Jobs**. In **New job**, look up an existing customer or record a walk-in, add active catalog services and enter their quantities. Set a priority, an optional deadline in Dhaka time and job notes. Saving keeps the catalog names, units and prices with the job. Pages, sheets, items and jobs take whole quantities only; a service sold by the hour may take a part, such as 1.5. Each service line is rounded to two decimal places before the subtotal is calculated. [Brick Math decimal arithmetic](https://github.com/brick/math#bigdecimal)

Each new job gets a short number, `JOB-1001`, `JOB-1002` and so on, counted separately for each shop (a shop's branches share one count), so it can be said on the phone or written on a token. Saving the same form twice returns the same job and uses no number. Jobs saved before this change keep their old long numbers. The number's look (the `JOB-` prefix and the first number 1001) is set in one place, `ServiceJobs::NUMBER_PREFIX` and `FIRST_NUMBER`; the next number is kept in a small table, `service_job_sequences`, which is not in the approved table catalogue (the migration says why: it is the only way that locks nothing else and reads nothing from the job list). Not done: finding a job by its number on the job list (that comes with the search work), and a number per branch or a shop-chosen prefix.

Move the job through **Received**, **Processing**, **Ready** and **Delivered**. Owners and managers can also cancel an unfinished job, and must write why. Each change adds a history entry. Open **Customer jobs** from a customer profile to see that customer's jobs in the selected branch.

**Edit the job** changes an unfinished job that has no live invoice: quantities, services, customer, priority, deadline and notes. Anyone who can create jobs can do it. A service already on the job keeps the price agreed for it; one added now takes today's price. The history says who changed what. A job with an invoice is changed after the invoice is voided. If the job was edited while someone was looking at the bill preview and the total differs, the invoice is not issued until they look again.

A deadline in the past is asked about before saving. Late work is marked **Overdue** on the job page, the list and the board, and the board lists open work by deadline, jobs without one last.

Owners and managers can use **Assign worker** on an unfinished job. Search by name or choose an active, verified owner, manager or operator who can work in the job's branch. Clearing or changing an assignment records an audit event. If the worker loses access, the saved assignment is marked unavailable so it can be changed. The assigned worker is visible in the job list and on the board.

In a shop whose plan has **Sales and accounting (M13)**, each job says whether it is **Not billed**, **Due** (with the amount) or **Paid**, on its page, on the board and in the list. Handing over work that is not billed or not fully paid asks first; the server refuses the change without that answer, and the audit record keeps what was owed. **Delivered, not billed** in the job list shows the work that left without a bill.

Open **Job board** from **Jobs**. Move a card by dragging it to the next stage or selecting its **Move to** button. Both actions use the normal status history and branch permissions. Each column is paginated. [Laravel pagination](https://laravel.com/php/docs/13.x/pagination#multiple-paginator-instances-per-page)

## Invoices and counter sales

Select a branch in a shop with **Sales and accounting (M13)**. **Everyone who works in the shop** (owner, manager, operator, cashier and accountant) may make a bill and receive its money, so they all see **Invoices** and **New sale**. **Cash shifts** and **Cashbook** are for owners, managers, cashiers and accountants, and voids, refunds and the accounts pages keep their own roles; an operator gets none of these. An operator therefore cannot open a cash shift: in a shop that uses shifts, their cash receipt is refused until someone who can has opened one. Open **Invoices**, choose a job and issue its invoice. **Jobs to bill** shows each job's stage and total, with delivered and ready work first. The invoice copies the job's saved service lines, and issuing it again returns the same invoice. Jobs with a discount or tax rate are refused until a pricing workflow exists.

In **New sale**, look up catalog services and enter quantities, or press **Type it in** and write what is being sold with its quantity and rate, or both on one bill; choose a customer if there is one. A shop with no service list bills by typing alone. A typed line is sold by the piece in whole numbers, and a bill has up to 20 lines. The server recalculates a catalog line from the current catalog price and unit. If either changed after the lookup, remove the line and add it again. A typed line's rate is whatever was typed, by anyone who works in the shop, so compare the invoices with the price list if that matters to the shop; the invoice keeps the rate charged and the audit record keeps who billed. Submitting the same sale twice returns the same invoice, and a changed resubmission is refused. Invoices use the number `INV-` and eight digits, are in BDT with two decimal places, and cannot be edited or deleted.

Owners, managers and accountants can **Download all invoices (CSV)** from the invoice list and the dues from the dues report. Each download is written to the audit log.

The same people can also download Excel (.xlsx) files: all invoices, the dues, the sales report and the income and expense report of the shown period, and one day of the cashbook with every entry. Amounts and quantities are numeric cells (an amount with more than 15 digits stays text so Excel cannot round it), typed text is never a formula, and branch scope and phone masking are the same as for CSV. After a plan has run out, the invoices, dues and sales report files can still be downloaded; the income and expense report and the cashbook cannot, as their pages cannot be opened. The files are written by `app/Xlsx.php` with PHP's `zip` extension, which the server must have.

### Voiding a wrong invoice

Owners, managers and accountants open an invoice, choose **Void invoice** and give a reason. Money received on it has to be refunded first. The invoice stays in the list marked **Void**, its sale is reversed in the ledger on the day it is voided, and it can no longer take payments or be printed. A job whose invoice was voided can be billed again (the new invoice gets the next number) or cancelled; while a job has a live invoice it cannot be cancelled, and its page says so. A voided invoice cannot be brought back.

### Printing a bill or a receipt

A posted invoice has a **Print invoice** button, and every line of its payment list has **Print receipt** (a refund prints as a refund receipt). Ctrl+P on the invoice prints the bill too. The printed page holds only the document: the shop's name, branch, address and phone from **Shop details** (and its logo, when one is set), the invoice number and date, the customer, each service with quantity, price and line total, the total, the net amount received and what is still due. A receipt shows its number, the invoice number, date, payment method and reference, the amount, and what is still due on the invoice at the time of printing. Black on white, no fixed page size: the layout fills whatever paper the print dialog chooses, so the same page works on an 80 mm roll, A5 and A4. It prints in the language the person is using. It is not a tax invoice: there is no VAT or discount line, because the shop's tax policy has not been decided.

Not done: job tokens, a QR code or barcode on the bill, the branch's own address (only the shop's saved address is used), and a fixed paper size. Not verified: a real printer, a thermal roll's own margins, and a Bangla speaker's review of the printed wording.

## Payments and refunds

On an invoice, record a receipt by **cash**, **bKash**, **Nagad** or **bank**. Partial payments are allowed, and the amount cannot exceed what is due. A digital method needs the payment's reference, which is uppercase letters, digits, and `.`, `_`, `/` or `-`. A shop can use each provider and reference once, and a repeat names the bill that already has it; other shops are not affected, since each has its own wallet and bank account. When a payment or refund is refused, the reason is shown beside the form. A cash receipt has no reference. Repeating a submission with the same key returns the same receipt, and changing its details is refused. Receipts are numbered `RCT-` and refunds `RFD-`.

Owners, managers and accountants can refund part or all of a receipt. A refund cannot exceed the receipt's remaining refundable amount. A cash refund has no reference, and a digital refund needs one. Receipts and refunds post to the shop's ledger and cannot be edited.

## Expenses and cashbook

Owners, managers and accountants open **Shop expenses** and **Record expense**. Choose a category (supplies, rent, utilities, transport, repairs or other), the date, a description, the amount and how it was paid: **Cash from the drawer**, **Owner’s own money**, bKash, Nagad or bank. The date cannot be in the future. An expense paid with the owner’s own money counts in the income and expense report but not in the cashbook or a shift; the ledger records it against an equity account (3000, Owner’s money). A cash expense bigger than what the open shift’s drawer should hold is not saved until the person confirms it, with the expected amount shown; there is no check when no shift is open on that date. Expenses cannot be edited or deleted after posting. A wrong one is cancelled: **Cancel** on the expense list asks for a reason, keeps the expense in the list marked **Cancelled**, and posts a reversing entry dated today, so a cash expense shows as money coming back in today's cashbook. A cash expense cannot be cancelled once today's cash day is finalized. **Cashbook** shows the cash received and spent on a chosen day, with the opening and closing balance in Dhaka time. Digital payments appear in the ledger and income report, not in the cashbook.

## Cash shifts

Open a shift with the opening cash amount. A branch can have one open shift. Cash receipts, cash refunds and cash expenses attach to the open shift of their date. A cash entry is refused when that date's cash day is finalized, when an earlier day's shift is still open, or when the date already has shifts and none is open. A date with no shifts accepts cash entries without one. A cashier can close their own shift. Owners, managers and accountants can close any shift. Enter the counted cash after reviewing the expected amount. If cash moved while counting, the page asks for a new count.

After the day's last shift is closed, an owner, manager or accountant finalizes the cash day. A finalized day locks further cash entries for that date.

## Bank reconciliation

Owners, managers and accountants open **Bank reconciliation** to match recorded bank-transfer receipts and refunds with the bank statement. Enter the statement's reference, amount, direction and date. The reference, amount and direction must equal the recorded transfer. A transfer can be matched once, and repeating the same match changes nothing.

## Purchases and stock

Owners, managers and accountants open **Stock**. Add suppliers and products first. A product has a code, Bangla and optional English name, a stock unit and a low-stock threshold. Its unit is fixed after the first movement. Archive a supplier or restore it from the supplier list. Record a received purchase by choosing the supplier, arrival date, optional reference, and each product's quantity and unit cost. Receiving a purchase increases the branch's stock. It writes nothing to the ledger, the income and expense report or the cashbook, and the purchase form says so: what the shop pays a supplier has to be recorded under **Shop expenses**. There are no supplier balances yet. Repeating a submission returns the same receipt.

Use a product's stock page to record an **issue** or a **count**. An issue cannot exceed the stock on hand. A count sets the balance to the counted quantity and saves the difference with an optional reason. If stock changed after the page opened, check the balance and count again. A branch's stock is the sum of its movement history.

## Sales and dues reports

Owners, managers, cashiers and accountants (not operators) open **Sales report** and **Dues report** under **Reports**. They show the selected branch only, in taka, and a shortcut on the dashboard's sales and due tiles opens them.

**Sales report** shows one period (today by default; **Today**, **This month**, or any start and end date, at most 366 days, not in the future). Dates are Asia/Dhaka days and the stored times are UTC. *Sales* is the total of the invoices issued in the period, less the invoices voided in it: a voided invoice counts on the day it was issued and is taken off on the day it was voided, so a day that has passed does not change. *Received* is the money taken in the period, which can include payments on older invoices, and *Net received* is received minus refunds. The page also shows what is still unpaid on those invoices, the received, refunded and net amounts by payment method (cash, bKash, Nagad, bank) and by day, and sales by service: the quantity and amount on the invoice lines issued in the period less those voided in it, so the services add up to total sales. Amounts are added as exact decimals in PHP rather than by the database, because SQLite can turn decimal text into floats.

**Dues report** lists every posted invoice with a balance, grouped by customer, the biggest balance first, with each unpaid invoice, its date and its balance. Counter sales with no customer are grouped as one *Counter customer*. A customer's phone number and a link to the customer's page are shown only to people who can open **Customers** (module M12 and a document role), so a cashier or accountant without that access sees the name and the amounts only. The list shows 200 customers a page, with links to the next and previous page; the totals at the top always count everyone, and printing prints the page on screen.

Both pages have **Print report**, which hides the menu and buttons and prints the figures. The dues can be downloaded as CSV, and both reports as Excel. Not included: a monthly view, a CSV of the sales report, and aging buckets (30/60/90 days). Not verified: a real printer, and a Bangla speaker's review of the new wording.

## Income and expense report

Owners, managers and accountants open **Income and expenses**, choose a start and end date, and see income and expense totals by account with the net result for the selected branch. Dates use Asia/Dhaka and the stored times are UTC. Goods received from suppliers are not part of these totals; when the period has any, the page shows their sum beside them and says so.

## Printer profiles

In a shop with **Printer management (M14)**, an owner, manager or operator can view **Printer profiles** for a selected branch. An owner, or a user allowed to edit branches, can add, edit, archive and restore profiles. A profile has a code, a name, a type, paper sizes, a default paper size, default copies from 1 to 99 and a colour mode. Document printers support A4, A3 and A5, photo printers support 4R, A4, A3 and A5, and thermal printers support 58 mm and 80 mm in grayscale. A profile edit that started before another change is refused so the newer settings are not overwritten.

Profiles only store printer settings. The print queue, retries, cost calculation, health checks and the optional desktop print agent are future work.

## Print cost

Shops with **Print cost calculator (M23)** price a print job under **Jobs & print**. Owners, managers, operators and cashiers open **Print cost**, choose the paper size, GSM, colour, one or both sides, lamination and binding, enter the pages in one copy and the number of copies, and mark the job urgent if it is. Pages and copies may be typed in Bangla or English digits. The server prices it from the shop's prices and shows every line, so the page never holds its own copy of the sums. **Save quote** keeps the job, the price version and the whole breakdown as they were; a later price change never alters a saved quote. A quote may carry a short note (up to 120 characters), so do not write phone numbers or addresses in it. Saved quotes are listed per branch under **Saved quotes**. **Open and print** shows one quote with the shop's name, address and phone, ready to print. Where the plan and role allow jobs, **Open a job from this quote** starts the new-job form with the quote's number, total and size in the note; the services and prices are still chosen on the job.

Owners and managers set the prices under **Print prices**: for each size the price per page in black and white and in colour, the price per sheet of each paper weight, and the price per sheet of matt and gloss lamination; up to eight bindings with a price per copy; up to six quantity discount steps; a minimum charge; and an urgent charge. Saving makes a new version and never changes an old one. Someone else's change in the meantime is refused, so two people cannot overwrite each other.

How a price is worked out, in this order: printing is the pages times the copies times the price per page; paper is the sheets times the price of the weight; lamination is the sheets times its price; binding is the copies times its price. A page is one side, and when printing on both sides two pages share a sheet (an odd last page still takes one). The discount step is the highest one that the total pages reach, and its percent is taken off the subtotal and rounded down to the poisha. The charge is then raised to the minimum if it is lower. An urgent job adds a percent of that charge, rounded half up, plus the flat amount. All amounts are exact decimals with two places; there are no floating-point sums. A quote can be saved only when the prices and total are the ones that were shown, and sending the same request twice saves one quote.

Limits: sizes A5, A4, A3, Legal and Letter; up to 12 paper weights per size; at most 10,000 pages and 10,000 copies; prices up to 999,999.99. Tables: `print_rate_cards`, which is only ever added to, and the catalogued `quotes` table with a `totals_snapshot`. `quotes` has no `service_job_id` yet because the calculator quotes before a job exists, and no `quote_items` because the lines are a frozen breakdown; M27 adds the job link and editable quote rows. Not built: a quote whose price carries onto a job or an invoice, customer and approval on a quote, sending a quote, a validity date, and per-branch prices.

## Document templates

In a shop with **Document templates (M08)**, an owner, manager or operator opens **Document templates**, fills in the fields of a template and prints it from the browser as an A4 page, an A5 page or a visiting card sheet (ten cards on one A4 sheet). The shop starts with an empty library. **Add starter templates** copies sixteen ready-made templates, in Bangla and English: general and leave applications, a general letter, a notice, a letterhead, an assignment cover page, an admit card and a visiting card. Running it again adds nothing that is already there.

An owner, or a user allowed to edit branches, can also write their own templates. A template has a name in Bangla and optionally English, a category, a type, a document language, up to 30 fields to fill in (short text, long text, date or number; required or optional), a page size and the document text, where `{{field_code}}` marks where a field goes. Every field must appear in the heading or text before a template can be published. A required field left empty prints as a blank line to fill by hand; an empty optional field prints nothing.

A published version is never edited. Saving a change to a published template creates a new draft version, and the shop keeps using the last published version until the draft is published. Saving or archiving from a page that was opened before another change is refused. Templates belong to the whole shop, not to one branch.

Documents are printed through a hidden browser frame, so there is no server-side PDF. What a person types into a template is not saved anywhere. Rental agreements, authorized certificates, bulk Excel merge, and invoice, quotation and receipt templates are not part of this version.

## Shop dashboard

After a branch is chosen, **/app** shows today's sales, the money received today (receipts less refunds, on old invoices too), jobs waiting and money due, six quick tasks, and the five most recent jobs. Sales today are the invoices issued today (Asia/Dhaka) for the selected branch, less the ones voided today. Money due is posted invoice totals minus receipts net of refunds. Waiting jobs are received, processing or ready. An invitation to join a shop names the role that is offered. Each figure and task appears only when the viewer's role and the shop's plan allow it, and nothing from another shop or branch is counted. The left menu is a source-controlled two-level manifest in `resources/js/shop/menu.ts`; an item with no address for the viewer is hidden, and so is a section left empty.

## Shop frame and menu

Every signed-in shop page (the dashboard, the tools, lists, forms and settings) uses one frame: a header with the shop and branch name, Help, the language button and an Account menu (shop details, subscription, support, sign out), and the menu as a sidebar from 1024 px. The sidebar can be narrowed to a column of icons with their words, and that computer remembers the choice. Below 1024 px a bar at the bottom holds up to four everyday tasks the person may open and a Menu button, which opens the whole menu over the page. The server builds the menu in `App\ShopMenu` and shares it as the `shopMenu` prop on signed-in pages only, so the dashboard and every other page agree. It holds both names of the shop and branch and one address for each page the person's role, the shop's plan and the page's own rules allow; the routes still check access on their own. Public pages (home, pricing, the free tools at `/tools/...`), sign in, registration, e-mail verification and the platform's own pages do not get the shop menu. `resources/js/layouts/ShopLayout.tsx` draws the frame; `AccountLayout` (forms and lists) and `ToolFrame` (tool pages) use it, and `ToolFrame` falls back to the plain public header outside a shop. The menu sections follow the table in the UI specification (home, photo and signature, documents and PDF, writing and design, jobs and print, online services, customers and orders, money, reports, shop settings; the platform section appears only for platform staff). A page that is not built is not listed. The header, menu, bottom bar and skip link are hidden when a page is printed. A page does not repeat the shop or branch name on screen when the header already says it, but prints it, so a printed report still names them.

Leaving a page with unsaved work (a tool with a loaded photo, a filled form) by a menu or page link asks once. Changing the language or saving does not ask. The "back to the workspace" links that used to sit on each page were removed because the menu does that now.

**Finding a page in the menu.** The box at the top of the menu finds pages by their Bangla name, English name, section or another word people use for them (`menuWords` in `resources/js/shop/menu.ts`: NID, passport, stock and so on), whichever language the screen is in. Every word typed must be found. Enter opens the first match and Escape clears the box. It searches only the pages this person already has in the menu, in the browser; nothing is sent to the server. The platform pages' own menu has no search.

**Three steps on the file tools.** The passport photo, resize, signature, ID copy, scanner, PDF and image compression pages show *Choose a file, Adjust, Print or download* under the title (`layouts/ToolSteps.tsx`) as three joined stages, with the first marked until a file is chosen and the second after; a passed stage shows a check. It is a guide only: every control stays on the page. QR and barcode, Bangla tools, the CV builder and voter slips do not show it.

**Icons, titles, help and width.** Every shop page, tool page and platform page draws its heading with one component (`layouts/PageTitle.tsx`): the icon of the menu section the page belongs to, then the title, at the same size everywhere. The icon set (`shop/Icon.tsx`) has eleven new pictures (plus, printer, download, search, help, check, alert, info, board, list), and the main buttons carry one with `IconLabel`: new job, search, show report, print (reports and the CV builder) and download (PDF tools, QR codes, image tools). A status badge shows a check, a warning or an info mark for its tone; the words still carry the meaning and the icons are hidden from screen readers. A **Help** link (icon and word) is always in the header of the shop and platform frames; it opens the public help page in a new tab, in the person's language (`links.help`). On a phone the shop header keeps it inside the Account menu. The platform screens now use the same kind of frame as the shop: a header (help, language, sign out) and a side menu with an icon and a word for each place the person may open, behind a Menu button below 1024 px. The frame grows to 1536 px instead of 1280 px, a wide list or report is no longer held to 1024 px, and its card has less padding. The *Fields marked * are required* line now takes a row of its own in forms laid out as a grid.

**Fonts.** The app serves its own fonts from `resources/fonts`, each with its licence file beside it: **SolaimanLipi** for all Bangla and **Roboto** for English body text, buttons, forms and tables (both SIL OFL). Headings ask for **Times New Roman** from the person's computer and fall back to the self-hosted **Tinos**, which has the same letter widths; no Times New Roman file is kept or served. SolaimanLipi is drawn at 106% of the others (on top of the 17 px Bangla root size) because it looks small, and Bangla lines get more room on screen; printed pages keep the line height they had. There is no SolaimanLipi bold, so the browser makes bold Bangla itself. The fonts are also named where the page's own stylesheet does not reach: the print frame of document templates (`layouts/templates.tsx`, which waits for them before printing), the voter slip drawing (`voterslip/slip.ts` and `pdf.ts`) and the error page (which uses them only if the device has them).

**Colours and shared parts.** The look is a studio's delivery slip: navy, marigold for the one main action of a screen, ruled and perforated cards and stamp-like status badges. The colours, radii and shadow are tokens in `resources/css/app.css`; Tailwind's `blue` is remapped to the brand navy. The shared parts are in `layouts/ui.tsx` (`Button`, `buttonClass`, `Card`, `Field`, `Select`, `StatusBadge`, `Notice`, `EmptyState`, `StatCard`, `Dialog`), `layouts/PageTitle.tsx` (`PageHeader`) and `layouts/DataTable.tsx`. The website, sign-in, registration, password and error pages, the header and footer of the free tools, the shop panel and the platform panel are laid out to it. The platform's side menu is navy, so it is not taken for a shop's, and its dashboard opens with today's work (payments to review, shops waiting for verification, support requests waiting, subscriptions ending within 7 days) above ruled tables of the other figures. In the shop, a list is a table with its header kept in view on wide screens and one slip per row on a phone, the job board is a column for each stage, and forms stand in two columns from 1024 px (`.form-columns` in `app.css`).

Not done: icons on every button (only the main ones), notifications and an account menu, the platform chart and system status, and a page-by-page help. Not verified: screen readers, keyboard-only use, a real phone, other browsers than Chrome, widths other than 360, 1280 and 1920 px, how a Bangla reader finds 17 px, and a Bangla speaker's review of the two new section names.

## Forms

Every form gets the same help without each page asking for it (`resources/js/layouts/installFormAids.ts`, started once from `app.tsx`):

- **Required fields.** A red star follows the label of every field that has the HTML `required` attribute (before the text when the label wraps its field), and a line above the form says *Fields marked * are required*. The marks are read from the page, so they cannot disagree with the attribute. Fields that are required only by the server, with no `required` attribute, are not starred. Search boxes are skipped.
- **Browser messages in the page's language.** The bubbles such as "Fill in this field" follow the browser's language, not the page's, so they are replaced by Bangla or English text for each kind of problem (empty, wrong email, too short, date too late and so on; `layouts/formAids.ts`). Forms marked `noValidate` keep showing their own messages.
- **The cursor goes to the problem.** After the server refuses a form, the first field named in the errors (or the first field marked invalid) gets the cursor, unless a page has already moved it there.
- **Confirmations are a dialog, not the browser's box.** `askConfirm('…')` (`layouts/confirm.ts`, drawn by `ConfirmHost`) resolves to yes or no. It is a native `<dialog>`: the page behind is locked, Escape or a click outside means no, the buttons are in the page's language and focus goes back to where it was. A question about something that is hard to undo (archive, suspend, close, delete, leaving unsaved work) is red and starts on *No*. `ConfirmPost` is the button for "ask, then send a POST". A test fails if any page uses `window.confirm` again. Leaving a changed form is asked by one page-wide check (`useDraftConfirmation`): the visit is held back and sent again if the person agrees.
- **File fields.** The browser's "Choose file / No file chosen" is in the browser's language, so the shop logo, PDF tools, receive-files and voter-list pages use `FilePicker`, with the button and "no file chosen" in the page's language (the real field stays for keyboards and screen readers).
- **The new job form shows each line's amount and the total**, worked out in whole poisha the way the server does (`layouts/lineTotal.ts`, shared with the counter sale). Job item quantities are shown without trailing zeros (2 pages, not 2.000 pages).

Not done: dates still look like `mm/dd/yyyy` in an English browser. Not verified: screen readers, Firefox and Safari (the star's empty text alternative, the native dialog and the timing of the browser bubble were seen only in Chrome), real phones, and the voter-list and receive-files pages in a browser.

## Lists: search, sort and count

The lists share one table (`resources/js/layouts/DataTable.tsx`) and one server helper (`App\ListQuery`). On a wide screen a list is a real table; on a phone each row is a card with a label for every value. A list that can grow long has a search box, the number found (*4 in total*, *1 found*) and a sort chosen by clicking a column heading (on a phone, where headings are hidden, by a *Sort by* menu).

| With search, sort and count | Table only (short or already limited to one day or one product) |
|---|---|
| Jobs, invoices (and those with a balance), jobs waiting for a bill, expenses, stock, suppliers, purchase receipts, customers, saved quotes, services and categories, templates, printer profiles, bank reconciliation, staff, support requests; on the platform: shops, coupons, public pages, support requests | Cash book, closed cash shifts, stock movements, received files, branches |

The platform payment review keeps one card per payment, because each carries its own form, and can be searched by reference or shop.

**Jobs** and **invoices** can also be limited to chosen days (*From date*, *To date*): the day a job was made or a bill was issued, counted in Bangladesh time. Text that is not a real day is ignored.

- Search words are cut to one line and 60 characters. `%` and `_` are searched as themselves, and only the columns named in the code are searched (jobs: job number and customer name; invoices: invoice number and customer name; expenses: description and category; stock: code and product names; suppliers: name and phone; purchases: receipt number and supplier name; quotes: number and note; services and categories: names and code; templates: titles and code; printers: name and code; bank: reference and invoice number; staff: name and email; support: subject, and on the platform also the shop; coupons: code; public pages: title and address; payments: reference and shop). The customer list sends its search in the request body, not the address, so names and phone numbers are not left in server logs; its matches are listed without re-sorting.
- A sort comes only from the list the page allows (anything else falls back to the default), and page links, the status filters and the search keep each other.
- Money is sorted by whole poisha (`InvoicePayments::minorUnits`). SQLite keeps money as text, and sorting the text would put 9.00 after 120.00.
- Status badges always carry the meaning in words, never in colour alone: a job's status, *Urgent* and *Overdue* (a deadline in the past on a job that is not delivered or cancelled), *Paid* or *Balance ৳…* on an invoice, and *Active*, *Inactive* and *Low stock* on a product.
- Lists with a count run a second (count) query. A test fixes the customer list at two queries however long it grows.

Not done: date filters on other lists, filtering dues by customer or age, and exporting anything beyond the CSV and Excel report files. Not verified: screen readers, keyboard-only use, real phones, browsers other than Chrome, MySQL ordering locally (the tests run on SQLite), and lists with thousands of rows.

## Public site

`/bn` and `/en` hold the landing page, with pricing at `/bn/pricing` and `/en/pricing` and help at `/bn/help` and `/en/help`. `/` shows the landing page in the visitor's saved language and points search engines at the language address. The pages are server-rendered Blade views in `resources/views/site`, so crawlers get complete HTML, and the copy lives in `lang/bn/site.php` and `lang/en/site.php`. Every page has a title, description, canonical address, `hreflang` links and Open Graph tags. The landing and help pages add FAQ structured data built from the questions they show. Pricing lists active plans from the same catalogue shops subscribe from, and says so when none is published. `/sitemap.xml` lists each page with its twin and the free tools, and `/robots.txt` keeps crawlers out of `/app`, `/admin`, `/login` and one-time `/receive/` links.

**Home page.** The first screen holds the headline, one marigold button and a list of tools with a search box. The search (`resources/js/site.ts`, the only script of the website) matches a tool's Bangla or English name; without JavaScript the box is hidden and the first six tools are listed. Under it is a picture of the real shop dashboard with sample data, in the visitor's language and in a phone size (`public/images/site/dashboard-{bn,en}[-phone].webp`, taken from a throwaway database at 1280×860 and 360×740). Take the pictures again when the dashboard changes, and change the sample job slip beside it (`site.home.sample`) to match. A new script entry means `npm run build` is needed once after pulling.

Not built yet: analytics (FR-36-18), free-tool usage limits (FR-36-19), a contact page, a privacy page and a share image. The pages link the ten free tools that exist today; the other tools listed under M36 were not part of this work.

## Free tool pages, error pages and security headers

**Free tool pages.** The ten `/tools/*` pages are React pages, so a crawler used to get an empty `<div>`. The `PublicToolPage` middleware now gives the first HTML of each one its own title, description, canonical address, Open Graph tags and `WebApplication` structured data (`PublicSite::toolMeta`, copy in `site.tools.*`), and a `<noscript>` block with the tool name, its description, a line saying it needs scripts, and links to the home page, every tool, pricing and help. The tool pages use one address for both languages (the visitor's language is remembered), so there are no `hreflang` links. Outside a shop these pages also get the public site's header (brand, menu, log in or shop workspace, language) and footer; the links are built once in `PublicSite::chrome` and sent as the `site` prop on those routes only, so they match the Blade pages. Inside a shop the same tool keeps the shop frame.

**Error pages.** 403, 404, 419, 429, 500 and 503 (and a general page for any other 4xx or 5xx) have their own words in Bangla and English (`lang/*/errors.php`) and say nothing about what went wrong inside. They come two ways, both built by `App\ErrorPage` so they never differ:

- A plain Blade page (`resources/views/errors`), with its own small style and no scripts or build files, so it still works when the app is broken (and it uses the Bangla font of the device, not the app's). If the request never reached the web middleware (an unknown address, a site in maintenance) nobody has chosen a language, so the page shows Bangla and then English.
- A visit made from inside the app (a link or a form) gets the React `Error` page in the shop frame, with the real status code. In debug mode a 500 keeps the developer's page. The Inertia middleware is ordered before the throttle (`bootstrap/app.php`), so a 429 also has the person's language and the shared data; without that the page came out blank.

A signed-in person is offered "my work page", a signed-out one "first page" and "log in". "Go back" is offered for 419, 429, 500 and 503, and only to a page on this same site.

**Security headers** (`App\Http\Middleware\SecurityHeaders`, on every response, never replacing a header a page set itself): `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera only on this site; microphone, location, payment and USB off), `Strict-Transport-Security` (only over HTTPS) and a `Content-Security-Policy`. The policy lets scripts, styles, images, fonts, workers and connections come only from this site (plus `blob:` and `data:` because photos, PDFs and downloads are made in the browser, and `wasm-unsafe-eval` for the WebAssembly decoders), allows no plug-ins, no `<base>`, no form sent to another site and no framing by another site, and adds `upgrade-insecure-requests` on HTTPS. There is no `unsafe-eval` and no inline script; styles may be inline because pages set a few `style` attributes.

| Setting (`.env`) | Default | Meaning |
|---|---|---|
| `CSP_MODE` | `enforce` (`report-only` when `APP_ENV=local`) | `enforce`, `report-only` (the browser only logs), or `off` |
| `HSTS_MAX_AGE` | `15552000` (180 days) | seconds; `0` sends no HSTS header. A browser that has seen the header keeps using HTTPS only for that long, so set it only when the whole site is on HTTPS |

The policy is left off while the Vite dev server runs (`public/hot`), and the Laravel Boost browser logger, which injects an inline script in the local environment, is why local runs default to report-only. Turn it off with `BOOST_BROWSER_LOGS_WATCHER=false` to try the enforced policy locally.

Not verified: Firefox and Safari, real phones, screen readers on the new header and footer, the headers behind a real HTTPS host (the tests only fake an HTTPS request), and Bangla wording of the error pages by a Bangla speaker. Checked in Chrome with the policy enforced: all ten tool pages in both languages at 1280 and 360 px (no violation, one title, header and footer present), the six public pages, reading and writing a PDF, image tools, QR codes, the voter-list PDF reader (with an invented PDF), the main shop pages, and the error pages.

## Checks

Run the project checks locally from `softech_printing_erp` after setup.

```powershell
composer check
```

This validates Composer, runs Pint and TypeScript checks, runs the browser-side logic tests (`npm run test:js`), builds the frontend, and runs PHPUnit against in-memory SQLite. The suite includes a translation parity test: the Bangla and English language files and the frontend copy must have the same keys and placeholders, Bangla text must be Bangla, and every key used in PHP or Blade must exist in both languages. For MySQL-specific verification, use a disposable local MySQL 8.4 database. The integration tests rebuild their test schema.

## Deployment

Production configuration follows the V4 Nginx/PHP-FPM design. Set the site root to `softech_printing_erp/public`, use `APP_ENV=production` and `APP_DEBUG=false`, and provide the production database and app key through deployment configuration. Run migrations as a separate deployment step against the intended database. Compress text responses (gzip or brotli) and let browsers keep `/build/assets/` for a year, because those file names change with their content. On Apache `public/.htaccess` does both when `mod_deflate` or `mod_brotli`, `mod_filter` and `mod_headers` are enabled; on Nginx set it in the server block, since Nginx does not read `.htaccess`. [Laravel deployment documentation](https://laravel.com/php/docs/13.x/deployment)

The Laravel framework is distributed under the [MIT license](https://opensource.org/licenses/MIT).
