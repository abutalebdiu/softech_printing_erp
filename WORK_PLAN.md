# Digital Studio & Printing SaaS — কাজের পরিকল্পনা

তৈরি: ২৩ ডিসেম্বর ২০২৬। ভিত্তি: [README](softech_printing_erp/README.md), [অডিট রিপোর্ট](AUDIT_REPORT.md) ও [SRS V4](docs/Master_SRS_V4.md) (৩৬ module, ৪৭১ FR)।

**নিয়ম: একটি ধাপ শেষ না হলে পরের ধাপ শুরু নয়।** ধাপ শেষ হলে নিচের ⬜ বদলে ✅ করুন এবং "বর্তমান ধাপ" লাইনটি এগিয়ে দিন। ক্রমটি প্রস্তাবিত, বদলাতে চাইলে বদলান।

**বর্তমান ধাপ: আপনার সিদ্ধান্তের অপেক্ষা।** সিদ্ধান্ত ছাড়া যা করা যায় তার সবই শেষ (বা আংশিক শেষ, বাকিটা 🔒)। খোলা ধাপগুলো সবই আটকে আছে হয় আপনার সিদ্ধান্তে (S1.1, S1.3, S1.5, S1.12d, S1.13, S2.4, S2.6, S2.7-এর বাকি, S2.10), নতুন dependency অনুমোদনে (S1.10 OCR, S1.6-এর 03-06, S2.8-এর Excel, S2.1-এর Bijoy ও বানান), provider-এ (S1.14), আসল ডিভাইসে (S0.6), অথবা আগের ধাপে (S1.2 ← S1.1; S2.2, S2.8, S2.9 ← S1.1/S1.14/S2.6; S2.5 ← S2.4)। S2.11-এর বাকি অংশও 🔒 (OCR, Bijoy, ব্যাকগ্রাউন্ড মোছা, analytics ও ব্যবহারের সীমা, contact ও privacy পাতার তথ্য)। Stage 3 প্রতিটির আলাদা লিখিত অনুমোদন লাগবে। কোনো শাখা `main`-এ merge হয়নি।

## অবস্থা এক নজরে

| বিষয় | সংখ্যা |
|---|---|
| কাজ শুরু হওয়া module | ১৪ / ৩৬ |
| সম্পূর্ণ FR (README ও অডিট রিপোর্টের উল্লেখ থেকে গোনা, official tracker নয়) | প্রায় ১১২ / ৪৭১ (২৪%) |
| P0 / MVP module (M01–06, M11, M12, M13, M18) | ৮৬ / ১৩৫ (৬৪%) |
| টেস্ট (২৩ ডিসেম্বর, SQLite in-memory) | ২০৩ পাস, ৫,৫০০ assertion |

চিহ্ন: ✅ শেষ · 🟡 চলছে · ⬜ বাকি · 🔒 আপনার সিদ্ধান্ত বা হাতের কাজ লাগবে

## প্রতিটি ধাপ "শেষ" বলার শর্ত

`docs/CLAUDE.md`-এর module workflow অনুযায়ী। এর একটিও বাকি থাকলে ধাপ শেষ নয়।

1. কোন FR ID করা হচ্ছে তা আগে লেখা; যা করা হয়নি তা "সম্পূর্ণ" বলা হবে না।
2. নতুন table লাগলে migration ও ERD বদল, composite tenant foreign key, index, আর ডেটা থাকলে rollback থেমে যাওয়ার guard।
3. বাংলা ও English দুই ভাষার স্ক্রিন; Bangla ডিফল্ট; ভাষা বদলে খসড়া ধরে রাখা; critical বাটন ৪৪px বা তার বড়।
4. policy, action class, route test: tenant, branch, role ও plan entitlement — প্রতিটি আলাদাভাবে বাদ দিয়ে refusal পরীক্ষা।
5. payment, ledger, stock, subscription ও permission grant-এ generic CRUD নয়; idempotency key সহ explicit action।
6. N+1 নেই: query-count test, `preventLazyLoading` চালু।
7. `composer check` পাস: Pint, TypeScript, build, PHPUnit এবং translation parity test।
8. SQLite ও MySQL 8.4 দুটোতেই suite পাস; migrate → rollback → migrate।
9. ব্রাউজারে ৩৬০px ও ১২৮০px, বাংলা ও English: আড়াআড়ি scroll নেই, console error নেই।
10. README ও [অডিট রিপোর্ট](AUDIT_REPORT.md) হালনাগাদ: কী যাচাই হয়েছে আর কী বাকি। যা চালিয়ে দেখা হয়নি তা "যাচাই হয়নি" লেখা।
11. আপনার acceptance পাওয়ার পর পরের ধাপ।

## Stage 0 — চলমান কাজ বন্ধ করা

| ধাপ | কাজ | শেষ হবে যখন | অবস্থা |
|---|---|---|---|
| S0.1 | M08 (ডকুমেন্ট টেমপ্লেট) commit ও push। commit-এর আগে আপনার অনুমতি লাগবে। | working tree পরিষ্কার; GitHub CI-তে SQLite job সবুজ। `feature/m08-template-library` branch, CI পাস: ২০৩ টেস্ট | ✅ |
| S0.2 | MySQL 8.4-এ পুরো suite, এরপর migrate → rollback → migrate (M08 ও platform স্থগিত সহ) | CI-র MySQL job সবুজ: ২০১ পাস, ২ ইচ্ছাকৃত skip; migrate, rollback, migrate পাস (rollback খালি DB-তে) | ✅ |
| S0.3 | Platform দোকান স্থগিত / ফিরিয়ে আনা / আর্কাইভ ফর্মের ব্রাউজার check | ৩৬০ ও ১২৮০px, bn/en পাস। একটি সরু nav লিংক পাওয়া গিয়ে ঠিক হয়েছে | ✅ |
| S0.4 | M13 (বিল, পেমেন্ট, ক্যাশ শিফট, ক্রয়-স্টক) ও M14 পাতার ৩৬০px ব্রাউজার check | ২৬টি পাতা × bn/en, ৩৬০px: আড়াআড়ি scroll, console error, ৫xx ও ৪৪px-এর ছোট target নেই। `textLink`-এ `min-w-11` যোগ | ✅ |
| S0.5 | `bank_reconciliations` কারণসহ `Database_Table_Catalog_V4.csv` ও `Database_Design_V4.md`-এ যোগ | ক্যাটালগ ও migration মেলে। CSV ও `Database_Design_V4.md`-এ যোগ হয়েছে; `Master_SRS_V4.md`, PDF ও ERD বদলানো হয়নি (বদলাতে অনুমোদন লাগবে) | ✅ |
| S0.6 | আসল printer-এ পরীক্ষা: passport photo, ID copy, M08 template প্রিন্ট; ক্যাশবুক ও রিপোর্টের বাংলা PDF | মাপ ও বাংলা ফন্ট কাগজে ঠিক | ⬜ 🔒 |

## Stage 1 — P0 / MVP শেষ করা (Phase 1–3)

প্রায় শেষ হওয়া module আগে, বড় কাজ পরে। এই stage শেষ হলে MVP পাইলটের জন্য প্রস্তুত।

| ধাপ | Module | বাকি কাজ (FR) | আগে দরকার | অবস্থা |
|---|---|---|---|---|
| S1.1 | M13 POS and Accounting | ছাড় ও কর সহ invoice (আজ এমন job refuse হয়); commission (13-11); পূর্ণ profit/loss (13-12) | 🔒 ছাড়-কর নীতি; commission কার জন্য | ⬜ |
| S1.2 | M12 Customer and Job | delivery (12-11), payment status (12-12), reprint (12-14) | S1.1 | ⬜ |
| S1.3 | M12 SMS | SMS বিজ্ঞপ্তি (12-13) | 🔒 SMS provider | ⬜ |
| S1.4 | M18 Photo and Signature Resizer | চাকরি, ভিসা, ভর্তির preset (18-03, 05, 06); batch resize (18-08); M36-এর job photo (36-11) | — | ✅ |
| S1.5 | M11 QR File Transfer | স্থায়ী দোকানের QR (11-01); LAN mode (11-09); PDF preview (11-07) | 🔒 তিনটিতেই আপনার সিদ্ধান্ত: ১১-০১ — "Shop QR" বলতে স্থায়ী QR বোঝালে PIN ছাড়া পাবলিক আপলোডের ঝুঁকি (সংরক্ষণ-খরচ, ম্যালওয়্যার), তাই কীভাবে নিয়ন্ত্রণ হবে ঠিক করতে হবে (যেমন দোকানের অনুমোদনসহ অস্থায়ী সেশন)। ১১-০৭ — PDF দেখতে হলে PDF.js (নতুন dependency, SRS-এর তালিকায় আছে) অথবা ব্রাউজারের নিজস্ব viewer (শুধু ডেস্কটপে চলে, বর্তমান sandbox শিথিল করতে হয়)। ১১-০৯ — সার্ভার ক্লাউডে থাকলে LAN মোড কী বোঝায় (দোকানের নিজস্ব সার্ভার?) তা স্পষ্ট নয়। | ⬜ |
| S1.6 | M03 Passport Photo | দেশভিত্তিক preset (03-10) ✅ (চারটি, উদাহরণ); সাদামাটা ব্যাকগ্রাউন্ডের রং বদল (03-07) ✅ আংশিক; QR থেকে ছবি (03-03) ✅; auto background removal (03-06) ⬜ | 🔒 03-06: background removal-এর dependency অনুমোদন। 🔒 দেশভিত্তিক মাপ: সৌদি, আমিরাত, কাতার, কুয়েত ও বাংলাদেশের সঠিক মাপ দোকানদারদের কাছ থেকে নিশ্চিত করা | 🟡 |
| S1.7 | M04 NID and ID Printing | edge detection (04-02); shadow removal (04-05); passport ও জন্মসনদ layout (04-11) | — | ✅ |
| S1.8 | M06 PDF — প্রথম অংশ | compress (06-05) ✅; watermark (06-10) ✅; page number (06-11) ✅; PDF→image (06-07) ⬜ | 🔒 06-07: PDF renderer লাগে (PDF.js — নতুন dependency, SRS-এর তালিকায় আছে); একই সিদ্ধান্ত M11-এর PDF preview (11-07) আর পরের ধাপের compare/redact-কেও খুলবে | 🟡 |
| S1.9 | M06 PDF — দ্বিতীয় অংশ | repair (06-13) 🟡 (`pdf-lib` পড়ে সেভ করলে xref ঠিক হয়; কাটা ফাইল উদ্ধার হয় না); password (06-12) ⬜; compare (06-14) ⬜; redact (06-15) ⬜; fillable form (06-16) ⬜; PDF→Word/Excel (06-08, 09) ⬜ | 🔒 06-12: এনক্রিপ্ট লেখার লাইব্রেরি (`pdf-lib` পারে না)। 06-14, 06-08, 06-09: PDF.js (লেখা ও অবস্থান বের করতে)। 06-15: renderer ছাড়া শুধু কালো বাক্স ভুয়া নিরাপত্তা দেয়, তাই অপেক্ষায়। 06-16: "বিদ্যমান ফর্ম ভরা" না "নতুন ফর্ম বানানো" তা স্পষ্ট নয়, আর বাংলা লেখার জন্য ফন্ট লাইব্রেরি লাগবে | 🟡 |
| S1.10 | M05 Scanner and OCR | Bangla ও English OCR (05-07, 08); table extraction (05-11); Word/Excel export (05-12); handwriting ঐচ্ছিক (05-10) | 🔒 OCR engine ও নতুন dependency অনুমোদন | ⬜ |
| S1.11 | M02 Shop Management | দোকান প্রোফাইল সম্পাদনা (02-01) ✅; branding — লোগো ও রং (02-02) ✅; business-type preset — প্রস্তাবিত কার্ডের ক্রম ও শুরুর ক্যাটাগরি (02-03) ✅; খোলার সময় (02-11) ✅; dashboard কাস্টমাইজ — কার্ড দেখানো-লুকানো ও ক্রম (02-10) ✅ | — (preset-এর ব্যাখ্যা ও ক্যাটাগরির নাম আমার অনুমান; পাইলট দোকানে যাচাই দরকার, AUDIT_REPORT-এ লেখা) | ✅ |
| S1.12a | M01 — সহায়তা অনুরোধ | support ticket (01-13) — দোকানের মালিক ও প্ল্যাটফর্ম দল, দুই দিকেই | — (উত্তর দেবেন "দোকান যাচাইয়ের অনুমতিধারী" — আলাদা ভূমিকা চাইলে সিদ্ধান্ত দিন) | ✅ |
| S1.12b | M01 — CMS | CMS (01-14) — `site_pages` টেবিল; প্ল্যাটফর্মের পাবলিক পাতা সম্পাদনা | — (সম্পাদনা করবেন "প্ল্যান পরিচালনার অনুমতিধারী"; আলাদা কনটেন্ট ভূমিকা চাইলে সিদ্ধান্ত দিন) | ✅ |
| S1.12c | M01 — কুপন | coupon (01-11) — `coupons` ও `usage_logs` টেবিল; সাবস্ক্রিপশন পেমেন্টে ছাড় | — (শতাংশ সর্বোচ্চ ৯০, দোকান-পিছু একবার, ১০০% ফ্রি নেই — আমার ধরে নেওয়া; বদলাতে চাইলে সিদ্ধান্ত দিন) | ✅ |
| S1.12d | M01 — ব্যবহারের সীমা | usage quota (01-12) — `usage_logs` টেবিল আছে (S1.12c-তে তৈরি; এখন শুধু কুপনের ব্যবহার লেখা হয়) | 🔒 SRS-এ কী মাপা হবে ও সীমা কত তা নেই। সিদ্ধান্ত লাগবে: (ক) কোন মেট্রিক — সঞ্চয়স্থান, মাসে বিল বা কাজের সংখ্যা, PDF বা OCR ব্যবহার, SMS; (খ) প্ল্যানে `storage_mb` = ০ মানে "কোনো সঞ্চয়স্থান নেই" না "সীমাহীন" (এখন প্ল্যানে সীমা দেখানো হয়, কিন্তু কোথাও প্রয়োগ হয় না; ফাইল লেখে শুধু M11 ও দোকানের লোগো); (গ) সীমা ছাড়ালে নতুন কাজ আটকাবে নাকি শুধু সতর্ক করবে; (ঘ) সাবস্ক্রিপশন ছাড়া দোকানে কী হবে; (ঙ) `plan_modules.limits`-এ কোন কী থাকবে এবং প্ল্যান ফর্মে তা সেট করার ব্যবস্থা (এখন নেই)। আমার প্রস্তাব: সঞ্চয়স্থানের সীমা M15 (S2.6)-এর সাথে একসাথে করা, যেখানে ফাইল সংরক্ষণই মূল কাজ। | ⬜ 🔒 |
| S1.13 | M01 — feature flag ও লাইসেন্স | feature flag (01-15); device licensing (01-16); remote config (01-17) | S1.12; Phase 1-এ কতটুকু থাকবে তা আগে লেখা | ⬜ 🔒 |
| S1.14 | M01 Payment gateway | live gateway checkout (01-10); গেটওয়ে পেমেন্ট ও manual review-র সম্পর্ক | 🔒 provider বাছাই | ⬜ |
| **Gate 1** | **MVP acceptance** | সব P0 FR শেষ; cross-tenant test পাস; ১০টি দোকানের পাইলটের আগে আপনার sign-off | S1.1–S1.14 | ⬜ 🔒 |

## Stage 2 — P1 / Expansion (Phase 3 বাকি + Phase 4)

| ধাপ | Module | কাজ (FR) | আগে দরকার | অবস্থা |
|---|---|---|---|---|
| S2.1 | M20 Bangla Language Tools | সংখ্যা কথায় (20-10), তারিখ রূপান্তর (20-11), রোমান থেকে বাংলা (20-13) — ✅ বাকি: Bijoy↔Unicode (20-01, 02), ফন্ট ম্যাপিং (20-12), বানান পরীক্ষা (20-03), ঐচ্ছিক AI/ভয়েস (20-04, 05, 06, 08, 09), OCR (20-07) | 🔒 বাকি অংশের জন্য: যাচাই করা Bijoy ম্যাপিংয়ের উৎস ও লাইসেন্স, বানান অভিধানের ডেটা, Avro-সামঞ্জস্যপূর্ণ নিয়ম চাই কি না; **এখনই দরকার:** বাংলা সংখ্যাশব্দ ২২–৯৯ বাংলা ভাষাভাষী কাউকে দিয়ে পড়ে দেখানো (ওয়েবে ১–২১ ও গোল দশক মিলেছে, বাকি আমার জানা থেকে) | 🟡 আংশিক |
| S2.2 | M16 Reports and Analytics | দৈনিক ও মাসিক বিক্রি, service-wise আয়, খরচ, লাভ-ক্ষতি, বাকি, কর্মী performance, শাখা তুলনা, Excel/PDF export (16-01…14) | S1.1; বাংলা PDF ফন্ট যাচাই (S0.6) | ⬜ |
| S2.3 | M23 Print Cost Calculator | পৃষ্ঠা, কপি, কাগজ, GSM, duplex, lamination, binding, discount, quote snapshot (23-01…12) | — (SRS-এ শুধু শিরোনাম, সূত্র নেই: দোকানের দামের তালিকা, ছাড়ের ধাপ, সর্বনিম্ন ও জরুরি চার্জের নিয়ম আমার ধরে নেওয়া; বদলাতে চাইলে সিদ্ধান্ত দিন) | ✅ |
| S2.4 | M14 Printer Management — বাকি | preview, copies, grayscale, queue, retry, cost, health (14-06…12); Bluetooth ও desktop agent ঐচ্ছিক, feature flag-এর পেছনে | S2.3 (✅ শেষ); 🔒 SRS-এ শুধু শিরোনাম, আর ব্রাউজারে ছাপার কাজের সীমা থেকে কয়েকটি সিদ্ধান্ত দরকার: (ক) **queue ও retry:** আজ সব ছাপা ব্রাউজারের `window.print()` দিয়ে, আর ফাইল সার্ভারে রাখা হয় না (M15 নেই), তাই সার্ভারের queue শুধু "কে, কোন প্রিন্টারে, কত কপি, কী অবস্থা" লিখে রাখতে পারে; retry কেবল ট্যাব খোলা থাকা অবস্থায় সম্ভব। বিকল্প: ১) শুধু লগ ও কর্মীর নিশ্চিত করা অবস্থা (আমার প্রস্তাব), ২) S2.6 (ফাইল সংরক্ষণ)-এর পরে করা যাতে queue-র কাজের ফাইল থাকে ও retry সবসময় চলে, ৩) desktop agent (14-13) যা আসল নীরব ছাপা ও অবস্থা জানাতে পারে। (খ) **health:** ব্রাউজার প্রিন্টারের অবস্থা (কাগজ, কালি, অফলাইন) জানতে পারে না; বিকল্প: লগ থেকে হিসাব (ব্যর্থ কাজ, শেষ সফল কাজ) অথবা agent-এর অপেক্ষা। (গ) **cost (14-11):** গ্রাহকের কাছ থেকে নেওয়া দাম (M23-এ আছে) নাকি দোকানের নিজের খরচ (কালি ও কাগজ প্রতি পাতায়, লাভ হিসাবের জন্য, যার জন্য প্রিন্টার-পিছু খরচের ঘর লাগবে)? (ঘ) **grayscale (14-08):** ব্রাউজার থেকে ড্রাইভারের রং-মোড জোর করে বদলানো যায় না; CSS ফিল্টার শুধু পাতায় যা আঁকা হয় তা সাদাকালো করে। প্রিন্টার প্রোফাইলে ডিফল্ট কপি ও রং-মোড আগে থেকেই আছে। (ঙ) Bluetooth (14-05) ও agent (14-13): আসল ডিভাইসে পরীক্ষা ছাড়া শেষ বলা যাবে না। | ⬜ 🔒 |
| S2.5 | M24 Advanced Printing Engine | booklet, n-up, card imposition, poster tiling, crop mark, preflight (24-01…12) | S2.4 | ⬜ |
| S2.6 | M15 Storage and Backup | private file, customer folder, quota, backup/restore, expiry, recycle bin (15-01…13) | restore আসলে পরীক্ষা; 🔒 SRS-এ শুধু শিরোনাম। আজ দোকানের কোনো গ্রাহক-ফাইল সার্ভারে থাকে না (শুধু M11-এর সাময়িক QR ফাইল, `transfer` disk-এ), তাই এটি পুরো একটি নতুন ব্যবস্থা এবং নিচের সিদ্ধান্ত ছাড়া শুরু করা ঠিক নয়: (ক) **কোথায় রাখা হবে:** সার্ভারের ডিস্ক নাকি S3-সামঞ্জস্যপূর্ণ বাইরের স্টোরেজ (hosting-এর সিদ্ধান্ত)। (খ) **এনক্রিপশন (15-07):** ফাইল ডিস্কে এনক্রিপ্ট করে রাখা হবে কি না, চাবি কোথায় থাকবে ও কে ঘোরাবে। NID, ছবি ও সিভির মতো সংবেদনশীল ফাইল এনক্রিপশন ছাড়া রাখা পণ্যের "কিছু সার্ভারে যায় না" প্রতিশ্রুতির সরাসরি উল্টো, তাই এটি আমি অনুমানে ঠিক করব না। (গ) **কোন ফাইল রাখা যাবে:** শুধু গ্রাহক চাইলে ও সম্মতিসহ কি না (M12-এর সম্মতি), আর কোন ধরন (NID কপি রাখা যাবে কি না — আইনি ঝুঁকি)। (ঘ) **মেয়াদ ও মুছে ফেলা (15-08, 09, 10, 12):** কত দিন পর ফাইল মেয়াদোত্তীর্ণ, রিসাইকেল বিনে কত দিন, স্থায়ীভাবে মোছার পর ব্যাকআপ থেকেও কবে যাবে (retention মেয়াদের সিদ্ধান্ত)। (ঙ) **কোটা (15-04):** S1.12d-এর সিদ্ধান্তের উপর নির্ভর (কোন মেট্রিক, সীমা ছাড়ালে আটকানো না সতর্ক করা)। (চ) **ব্যাকআপ ও restore (15-05, 06):** ব্যাকআপ কোথায় যাবে ও কত ঘন ঘন, কে restore চালাবে; restore কাজ করে কি না আসল ব্যাকআপ থেকে ফিরিয়ে পরীক্ষা করা ছাড়া "শেষ" বলা যাবে না, আর সেজন্য আসল hosting দরকার। (ছ) **Google Drive (15-13)** ঐচ্ছিক — OAuth ও ডেটা বাইরে যাওয়ার সিদ্ধান্ত, আলাদা। | ⬜ 🔒 |
| S2.7 | M07 CV and Resume Builder | বাংলা ও English CV, ATS, biodata, marriage biodata, cover letter, job application, তিনটি সাজানো, বিজ্ঞপ্তির তালিকা (07-01…08, 10) — ✅ আংশিক: সংস্করণ ইতিহাস (07-09) শুধু পাতা খোলা থাকা পর্যন্ত + ফাইল; PDF (07-12) প্রিন্ট উইন্ডো দিয়ে। বাকি: Word ফাইল (07-12), লেখার সহায়তা (07-11) | M08-এর template engine ব্যবহার হয়নি (সবকিছু ব্রাউজারে, নিজস্ব সাজানো); 🔒 (ক) Word ফাইল: সত্যিকারের `.docx`-এর জন্য নতুন dependency অনুমোদন, নয়তো HTML-এর `.doc` (খ) সংস্করণ স্থায়ীভাবে রাখা হবে কি না (ব্যক্তিগত তথ্য ও ভাগ করা কম্পিউটারের ঝুঁকি) (গ) ঐচ্ছিক AI সহায়তা (ঘ) নমুনা চিঠি, লেবেল ও বিবাহের বায়োডাটার সারির তালিকা বাংলা ভাষাভাষী কাউকে দিয়ে পড়ানো | 🟡 আংশিক |
| S2.8 | M08 Templates — বাকি | invoice, quotation, receipt (08-03…05); bulk Excel merge (08-15) | 🔒 S1.1, M27; Excel-র নতুন dependency অনুমোদন | ⬜ |
| S2.9 | M22 Customer Portal | storefront, guest order, OTP login, file upload, price estimate, online payment, tracking, reorder (22-01…12) | S1.14, S2.3, S2.6; 🔒 OTP provider | ⬜ |
| S2.10 | M17 Bangladesh Online Services | গাইড, checklist, fee, application tracking (17-01…17) | 🔒 অফিসিয়াল লিংক ও ফির তথ্য যাচাই | ⬜ |
| S2.11 | M36 Public Tools — বাকি | Bangla OCR, Bijoy, background removal, analytics, usage limit, contact ও privacy পাতা (36-06, 07, 10, 13, 18, 19); CV maker (36-09) S2.7-এর ফ্রি পাতা `/tools/cv` দিয়ে ✅; image compression (36-03) `/tools/image-compress` দিয়ে ✅ | S1.10, S2.1, S2.7; 🔒 contact ও privacy-র তথ্য | 🟡 আংশিক |
| **Gate 2** | **১০টি দোকানে পাইলট** | customer ownership, report-এর মোট, বাংলা PDF; ১০টি দোকানের acceptance | S2.1–S2.11 | ⬜ 🔒 |

## Stage 3 — P2 / Advanced (Phase 5–7)

প্রতিটির জন্য আলাদা লিখিত অনুমোদন লাগবে। cost ও চাহিদা দেখে ক্রম ঠিক হবে।

| ধাপ | Phase | Module | শর্ত | অবস্থা |
|---|---|---|---|---|
| S3.1 | Phase 5 | M09 Authorized Voter Slip | 🔒 আইনি অনুমোদন (legal gate) আগে। synthetic data ছাড়া test নয়, মুছে ফেলার যাচাই লাগবে। voter targeting বা profiling নয়। | ⬜ 🔒 |
| S3.2 | Phase 6 | M10 Graphics Designer (বাকি ১৯টি FR) | — | ⬜ |
| S3.3 | Phase 6 | M27 Quotation and Production | S2.3 | ⬜ |
| S3.4 | Phase 6 | M30 Equipment Management (`equipment` table আগে থেকেই আছে) | — | ⬜ |
| S3.5 | Phase 6 | M34 Corporate B2B | S3.3 | ⬜ |
| S3.6 | Phase 6 | M26 Photography Management | S3.4 | ⬜ |
| S3.7 | Phase 6 | M19 Advanced Photo Lab (AI অংশ ঐচ্ছিক) | 🔒 AI budget | ⬜ |
| S3.8 | Phase 7 | M28 Queue and Token, M32 Delivery | — | ⬜ |
| S3.9 | Phase 7 | M31 Marketing and Loyalty, M33 Document Vault | 🔒 SMS provider, retention মেয়াদ | ⬜ |
| S3.10 | Phase 7 | M29 Workflow Automation | — | ⬜ |
| S3.11 | Phase 7 | M25 Template Marketplace, M35 Reseller and Agent | S1.14 | ⬜ |
| S3.12 | Phase 7 | M21 Office Writing Assistant (AI ঐচ্ছিক, deterministic fallback সহ) | 🔒 AI budget | ⬜ |

## আপনার সিদ্ধান্ত যেগুলো কাজ আটকে রাখতে পারে

| সিদ্ধান্ত | কোন ধাপ আটকায় |
|---|---|
| Payment gateway provider | S1.14, S2.9, S3.11 |
| SMS provider | S1.3, S2.9, S3.9 |
| ছাড়-কর নীতি ও commission কার জন্য | S1.1 |
| OCR engine ও background removal-এর নতুন dependency অনুমোদন | S1.6, S1.10 |
| Bulk Excel merge-এর dependency (08-15) | S2.8 |
| ভাড়ার চুক্তি ও authorized certificate (08-08, 08-12) — আইনি ও জালিয়াতির ঝুঁকিতে এখনো করা হয়নি | S2.8-এর বাইরে, আলাদা সিদ্ধান্ত |
| Feature flag, device licensing ও remote config Phase 1-এ কতটুকু | S1.13 |
| Retention মেয়াদ, AI budget, hosting | S2.6, S3.7, S3.9, S3.12 |
| M15: কোথায় রাখা, এনক্রিপশন ও চাবি, কোন ফাইল রাখা যাবে, মেয়াদ ও মুছে ফেলা, ব্যাকআপ ও আসল restore পরীক্ষা, Google Drive | S2.6, S2.9 |
| M07: Word ফাইলের dependency (নাকি HTML `.doc`), সংস্করণ স্থায়ীভাবে রাখা, ঐচ্ছিক AI সহায়তা, বাংলা লেখা পড়ানো | S2.7-এর বাকি অংশ |
| আইনি অনুমোদন (voter slip) | S3.1 |

## শুরুর নির্দেশ

পরের কাজ **S0.6** আপনার হাতে (আসল printer-এ প্রিন্ট)। এটি ছাড়া এগোনো যায়, কিন্তু আসল কাগজে না দেখা পর্যন্ত মাপ ও বাংলা ফন্ট "যাচাই হয়েছে" বলা যাবে না। তারপর **S1.1**, যার জন্য ছাড়-কর নীতি ও commission কার জন্য তা আপনাকে জানাতে হবে।
