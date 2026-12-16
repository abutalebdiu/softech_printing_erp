# Digital Studio & Printing SaaS

Laravel application for the Softech Bangladesh V4 project. The current application is the starter for the planned tenant, authentication, and shop workflows. See the [V4 requirements](../docs/Master_SRS_V4.md) and [audit and implementation plan](../AUDIT_REPORT.md).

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

## Checks

```powershell
composer validate --strict --no-check-publish
php vendor/bin/pint --test
php artisan test
npm run build
```

The [CI workflow](../.github/workflows/ci.yml) runs the starter checks on Ubuntu. The starter tests use in-memory SQLite. Phase 1 will add MySQL 8.4 coverage with the first tenant migrations.

## Deployment

Production configuration follows the V4 Nginx/PHP-FPM design. Set the site root to `softech_printing_erp/public`, use `APP_ENV=production` and `APP_DEBUG=false`, and provide the production database and app key through deployment configuration. Run migrations as a separate deployment step against the intended database. [Laravel deployment documentation](https://laravel.com/php/docs/13.x/deployment)

The Laravel framework is distributed under the [MIT license](https://opensource.org/licenses/MIT).
