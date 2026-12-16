# Digital Studio & Printing SaaS — ফোল্ডার অডিট

১৬ ডিসেম্বর ২০২৬। পরিধি ছিল `docs`, `Digital_Studio_UI_Design_V4`, `softech_printing_erp` এবং প্রকল্পটিতে প্রযোজ্য লোকাল Apache কনফিগারেশন।

**সিদ্ধান্ত।** V4-এর প্রয়োজনীয়তা, ডেটাবেস ডিজাইন ও UI নমুনা আছে। চালু কোড এখন Laravel starter পর্যায়ে। Phase 1-এর tenant, login, branch, role ও entitlement বাস্তবায়ন বাকি। বর্তমান XAMPP কনফিগারেশনে প্রকল্পটি public বা shared network-এ প্রকাশের আগে web root ঠিক করা জরুরি।

## অগ্রাধিকারভিত্তিক ফল

| গুরুত্ব | পর্যবেক্ষণ | করণীয় |
| --- | --- | --- |
| জরুরি | লোকাল Apache-এর HTTP ও HTTPS `DocumentRoot` পুরো `F:/xampp/htdocs`। ওই ডিরেক্টরিতে `Indexes` ও `Require all granted` আছে। প্রকল্পের parent path-এ পৃথক deny rule পাওয়া যায়নি। ফলে সার্ভারে পৌঁছাতে পারলে অ্যাপের `public`-এর বাইরের `.env`, SQLite ও ডিজাইন নথি ওয়েবে পরিবেশিত হওয়ার ঝুঁকি আছে। `.env`-এ `APP_KEY` সেট আছে। এই ফল Apache কনফিগ থেকে, কোনো গোপন ফাইল HTTP দিয়ে খোলা হয়নি এবং বাইরের নেটওয়ার্ক থেকে অ্যাক্সেস যাচাই করা হয়নি। [Apache কনফিগ](F:/xampp/apache/conf/httpd.conf#L252), [HTTPS কনফিগ](F:/xampp/apache/conf/extra/httpd-ssl.conf#L124), [Laravel deployment guide](https://laravel.com/php/docs/13.x/deployment), [Apache URL mapping](https://httpd.apache.org/docs/2.4/urlmapping.html) | অ্যাপের `public/` সার্ভ করুন এবং পুরনো `htdocs` URL দিয়েও যেন project tree-তে পৌঁছানো না যায় তা নিশ্চিত করুন। কোনো shared বা public exposure হয়ে থাকলে access log পর্যালোচনা করে key rotation-এর প্রয়োজন নির্ধারণ করুন। |
| উচ্চ | একমাত্র নিজস্ব web route `/`, যা Laravel welcome দেখায়। public, client, shop এবং platform UI, login, tenant policies, API, CRUD generator ও বাংলা অনুবাদ অ্যাপটিতে পাওয়া যায়নি। React, TypeScript ও Inertia-ও যোগ করা হয়নি। [Web routes](softech_printing_erp/routes/web.php#L5), [Vite config](softech_printing_erp/vite.config.js#L6), [V4 phases](docs/Master_SRS_V4.md#L1159) | অনুমোদিত Phase 1 দিয়ে শুরু করুন। tenant ও branch isolation test পাসের পর ব্যবসায়িক কাজ যোগ করুন। |
| উচ্চ | অ্যাপ ও tests SQLite ব্যবহার করে। লোকাল SQLite-এ তিনটি starter migration প্রয়োগ হয়েছে। V4-এর tenant schema ও MySQL 8.4 migrations নেই। XAMPP-এর `mysqld` binary MariaDB 10.11.16। [DB config](softech_printing_erp/config/database.php#L20), [Test config](softech_printing_erp/phpunit.xml#L26), [DB design](docs/Database_Design_V4.md#L1) | MySQL 8.4-এ প্রথম milestone-এর migrations, rollback ও composite foreign key পরীক্ষা করুন। |
| উচ্চ | `composer setup` বিদ্যমান `.env` রেখেও `key:generate` চালায় এবং কনফিগে নির্ধারিত DB-তে `migrate --force` চালায়। বর্তমান `local` mode-এ পুনরায় চালালে বিদ্যমান app key বদলে যেতে পারে। [Setup script](softech_printing_erp/composer.json#L35) | প্রথমবারের setup ও পরের deploy আলাদা রাখুন। key অনুপস্থিত থাকলে তৈরি করুন এবং migration কোথায় চলবে তা স্পষ্ট রাখুন। |
| মাঝারি | মূল কপিতে npm lockfile ও dependencies নেই। Vite Instrument Sans ডাউনলোডের জন্য build-এর সময় Bunny Fonts-এর ওপর নির্ভর করে। SQLite test-এ welcome page build manifest ছাড়াও inline CSS দিয়ে `200` দেয়। ফলে starter test পাস থেকে asset build-এর অবস্থা বোঝা যায় না। [Frontend dependencies](softech_printing_erp/package.json#L5), [Font config](softech_printing_erp/vite.config.js#L8), [Welcome template](softech_printing_erp/resources/views/welcome.blade.php#L12) | lockfile যোগ করে CI-তে `npm ci` ও build চালান। CI-র network policy অনুযায়ী font assets নির্ধারণ করুন। |
| মাঝারি | workspace root বা Laravel app-এ Git metadata বা CI workflow দেখা যায়নি। App README-তে Laravel-এর সাধারণ পরিচিতি আছে। প্রকল্প-নির্দিষ্ট setup, MySQL, frontend build, test ও deployment-এর নির্দেশনা সেখানে নেই। `.env.example`-এ `local`, `APP_DEBUG=true`, locale `en` ও SQLite আছে। [README](softech_printing_erp/README.md#L10), [Env example](softech_printing_erp/.env.example#L1) | V4-এর এক-repository পরিকল্পনা অনুযায়ী Git root, ignore rules, setup নির্দেশিকা ও CI ঠিক করুন। production-এ `APP_DEBUG=false` রাখুন। [Laravel deployment guide](https://laravel.com/php/docs/13.x/deployment) |

## SRS, ডেটাবেস ও UI ডিজাইন

- **নথির মিল।** ৩৬টি module ও ৪৭১টি স্বতন্ত্র `FR` ID আছে। Module-ভিত্তিক ID ক্রমে ফাঁক পাওয়া যায়নি। ৩১-পৃষ্ঠার SRS PDF-এ একই `FR` ID আছে। Markdown-এর UI ও DB appendices-এর মূল অংশ বিশেষায়িত নথির সঙ্গে মেলে। তুলনার জন্য V3 কপি এই ফোল্ডারে পাওয়া যায়নি। [SRS](docs/Master_SRS_V4.md), [Docs index](docs/README.md)
- **Schema catalog।** Markdown ও CSV-তে একই ৮১টি table entry আছে। এর মধ্যে ৩৭টি core, ৩০টি extension ও ১৪টি framework/package entry, যার একটি optional Sanctum। Core ও extension-এর fields, constraints ও module mapping মেলে। Mermaid ERD-এর source এবং Markdown-এর Mermaid block-ও মেলে। [Database design](docs/Database_Design_V4.md), [Table catalog](docs/Database_Table_Catalog_V4.csv), [ERD source](docs/Core_ERD_V4.mmd)
- **Phase 1-এর schema সিদ্ধান্ত।** `memberships`-এ একজন user-এর tenant-পিছু একটি নির্দিষ্ট branch অথবা সব branch আছে। সব branch না দিয়ে একাধিক নির্দিষ্ট branch দরকার হলে সেই access model migration-এর আগে ঠিক করতে হবে। `FR-01-15` থেকে `FR-01-17`-এর feature flags, device licensing ও remote configuration-এর জন্য Phase 1-এ কী থাকবে এবং persisted state ও audit record কোথায় থাকবে, তা নির্দিষ্ট করা দরকার। [Membership](docs/Database_Design_V4.md#L26), [M01 requirements](docs/Master_SRS_V4.md#L55), [First milestone](docs/Database_Design_V4.md#L119)
- **Job entry workflow।** Mockup-এ `Save job` ফর্মেই `Amount received` ও `Payment method` বাধ্যতামূলক। DB design job, invoice এবং payment-এর আলাদা ধাপ ধরে এবং counter sale-এ customer ফাঁকা রাখার সুযোগ দেয়। অথচ mockup-এ customer name-ও বাধ্যতামূলক। অগ্রিম ছাড়া কাজ, counter guest এবং এক স্ক্রিনে payment নিলে আলাদা permission ও একই payment দুবার ঠেকানোর আচরণ নির্দিষ্ট করুন। [Job mockup](Digital_Studio_UI_Design_V4/designs/06_Entry_Form_en.png), [Guest job](docs/Database_Design_V4.md#L61), [Payment rules](docs/Database_Design_V4.md#L163)
- **ডিজাইন assets।** ১৪টি বাংলা/ইংরেজি mockup PNG ও ERD PNG খোলা গেছে। Desktop mockup ১৪৪০ × ৯৬০। UI preview PDF-এ ১২টি desktop ও ২টি A4 report page আছে। Daily sales PDF-এ বাংলা ফন্ট embedded এবং দুই পৃষ্ঠার সংখ্যা মেলে। আটটি row যোগ করলে বিক্রি ৳৩,২৫০, জমা ৳২,৪০০ ও বাকি ৳৮৫০। Dashboard, job list ও report sample-এ একই হিসাব দেখা যায়। Static design থেকে keyboard navigation, ছোট viewport, ভাষা বদলে draft ধরে রাখা ও বাস্তব printer output যাচাই করা যায়নি। [Design reference](Digital_Studio_UI_Design_V4/README_UI_Design_V4.md), [Daily sales PDF](Digital_Studio_UI_Design_V4/reports/Daily_Sales_Report_Sample.pdf)

## চালিয়ে যাচাই করা ফল

| যাচাই | ফল |
| --- | --- |
| PHP runtime ও Composer | PHP 8.5.12, Composer 2.11.3 এবং Laravel 13.48.0। Composer manifest ও platform checks পাস। ইনস্টল করা PHP package versions `composer.lock`-এর সঙ্গে মেলে। |
| PHP lint, Pint ও PHPUnit | ২৬টি PHP source ফাইলে syntax error নেই। Pint পাস। ২টি starter test ও ২টি assertion পাস। |
| Route inventory | নিজস্ব `/` route, Laravel `/up`, এবং signed URL ব্যবহারের framework storage routes নিবন্ধিত। |
| SQLite | `quick_check` পাস, `foreign_key_check`-এ কোনো violation নেই। ৯টি table-এর মধ্যে `migrations`-এ ৩টি entry এবং অন্যগুলো খালি। In-memory fresh migration ও rollback পাস। |
| Composer advisories | `composer audit --locked` কোনো advisory ফেরত দেয়নি। |
| npm advisories | মূল কপিতে lockfile না থাকায় audit চালানো যায়নি। একই manifest থেকে অস্থায়ী কপিতে resolve করা dependency set-এর `npm audit` ০ vulnerability দেখিয়েছে। |
| Frontend build | মূল কপিতে Vite অনুপস্থিত। অস্থায়ী কপিতে restricted network-এ Bunny Fonts download ব্যর্থ হয়েছে। network access দিয়ে একই Vite 8.4.4 build সফল হয়েছে এবং asset manifests তৈরি হয়েছে। Plugin optional `fontaine` অনুপস্থিত থাকার warning দিয়েছে। |

প্রাথমিক অডিটে npm dependency install ও SQLite migration/rollback পরীক্ষার জন্য আলাদা অস্থায়ী কপি বা in-memory database ব্যবহৃত হয়েছিল। উপরের টেবিলগুলো পরিবর্তনের আগের অবস্থা দেখায়।

## অডিটের ভিত্তিতে করা পরিবর্তন

| কাজ | বর্তমান অবস্থা |
| --- | --- |
| XAMPP access | Workspace-এর root-এ Apache deny rule এবং Laravel `public/`-এ localhost exception যোগ করা হয়েছে। Production-এ Laravel `public/`-কে web root করার কাজ deployment ধাপে থাকবে। [Workspace rule](.htaccess), [Public rule](softech_printing_erp/public/.htaccess) |
| নিরাপদ পুনরায় setup | `composer setup` dependency install, প্রয়োজনে `.env` copy এবং asset build করে। নতুন local database initialize ও app key তৈরির ধাপ README-তে আলাদা আছে। নতুন `.env` template-এ debug বন্ধ। [Composer scripts](softech_printing_erp/composer.json#L35), [App README](softech_printing_erp/README.md) |
| পুনরুৎপাদনযোগ্য frontend build | npm lockfile যোগ হয়েছে। Welcome page-এর build থেকে Bunny Fonts download সরানো হয়েছে। Vite scripts সরাসরি Node দিয়ে চালানোয় ফোল্ডারের নামে `&` থাকা Windows path-এ build চলে। এই starter page সিস্টেমের fallback fonts ব্যবহার করে। [Lockfile](softech_printing_erp/package-lock.json), [npm scripts](softech_printing_erp/package.json#L5), [Vite config](softech_printing_erp/vite.config.js) |
| Repository ও CI | পুরো workspace-এ `main` branch-এর জন্য local Git repository initialize হয়েছে। GitHub Actions-এ Composer, Pint, npm build ও PHPUnit checks সংজ্ঞায়িত আছে। Remote run-এর ফল প্রকাশের পরে পাওয়া যাবে। [Workflow](.github/workflows/ci.yml) |

**পরিবর্তনের পর যাচাই।** Apache syntax check পাস। Localhost থেকে workspace, app root ও docs `403` দিয়েছে এবং Laravel home ও health route `200` দিয়েছে। বিদ্যমান npm cache থেকে offline `composer setup` পাস, Vite manifest তৈরি হয়েছে, এবং setup-এর আগে ও পরে `.env` ও SQLite ফাইলের hash সমান ছিল। Composer validation, Pint ও ২টি PHPUnit test পাস। নতুন Composer এবং npm lockfile-এর audit কোনো advisory দেখায়নি। Git `.env`, SQLite, dependencies ও build output ignore করছে। Workflow YAML parse হয়েছে। GitHub-এ remote CI run এখনো হয়নি।

## ধাপে ধাপে কাজের পরিকল্পনা

| ধাপ | কাজ | ধাপ শেষ করার শর্ত |
| --- | --- | --- |
| ১. Development baseline | Apache rules, setup, dependency lock ও local checks যাচাই। প্রথম Git commit ও GitHub remote যুক্ত হলে hosted CI চালানো। | লোকালে `composer setup`, build, Pint ও PHPUnit পাস। remote-এ একই workflow সবুজ। |
| ২. Phase 0 ও প্রথম schema অনুমোদন | SRS অনুযায়ী shop interview, ছবি crop, বাংলা PDF/OCR ও actual-size print prototype। একই সময়ে Phase 1-এর tenant, user, branch access, role ও entitlement নিয়ে schema draft। প্রথম milestone-এ feature flags, device licensing ও remote config কতটুকু থাকবে তা লিখুন। | V4 baseline ও প্রথম schema sign-off। ERD, FK/index, rollback এবং প্রযোজ্য `FR` ID চিহ্নিত। [SRS Phase 0](docs/Master_SRS_V4.md#L1159), [প্রথম schema-এর পরিধি](docs/Database_Design_V4.md#L119) |
| ৩. MySQL 8.4 ও Phase 1 backend | Development ও CI-তে MySQL 8.4। অনুমোদিত migrations, auth, tenant/branch scoping, roles, entitlement, service catalog ও safe audit trail। | Clean migrate, rollback, composite FK এবং cross-tenant ও cross-branch deny tests পাস। |
| ৪. Phase 1 বাংলা UI ও CRUD | Inertia, React ও TypeScript foundation। বাংলা default, English switch, role অনুযায়ী চারটি entry layout। Service category দিয়ে schema-first CRUD-এর প্রথম workflow। | Locale parity ও browser checks পাস। Query count নির্ধারিত সীমায়। Phase 1 acceptance। |
| ৫. Phase 2 browser tools | Passport photo, ID copy, signature resize, scanner/OCR ও PDF tools। | Synthetic data-তে local processing, নির্ভুল output dimensions ও actual-size print পরীক্ষা। |
| ৬. Phase 3 shop operations | Customer, jobs, QR transfer, POS, templates ও বাংলা tools। Job save, invoice posting এবং payment-এর permission ও retry rules আগে চূড়ান্ত করুন। | Paid, partial, unpaid ও refund হিসাব মেলে। retry-তে duplicate payment হয় না। |
| ৭. Phase 4 portal ও pilot | Customer portal, online service tracking, printing engine ও reports। | Customer ownership, report totals ও Bangla PDF যাচাই। ১০টি দোকানে pilot acceptance। |
| ৮. Phase 5–7 | SRS অনুযায়ী Phase 5-এর আলাদা written approval gate। এরপর graphics/production/B2B, marketplace/reseller/automation এবং অনুমোদিত optional integrations। | প্রতিটি release-এর নিজস্ব acceptance, feature flags ও rollback যাচাই। |

**Phase 1 শুরু হয়েছে।** একটি branch অথবা নিজের tenant-এর সব branch দেওয়ার V4 মডেল অনুমোদিত। প্রথম তিনটি migration ও database constraint tests যোগ হয়েছে। [Phase 1 schema ও acceptance criteria](docs/Phase_1_Tenant_Foundation.md)
