<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Content Security Policy
    |--------------------------------------------------------------------------
    |
    | `enforce` blocks what the policy does not allow, `report-only` only logs it in the browser console, `off` sends
    | no policy. A local machine defaults to report-only because developer tools put inline scripts into the page.
    | If a real page ever breaks on the live site, set CSP_MODE=report-only and look at the browser console.
    |
    */

    'csp' => env('CSP_MODE', env('APP_ENV') === 'local' ? 'report-only' : 'enforce'),

    /*
    |--------------------------------------------------------------------------
    | Strict-Transport-Security
    |--------------------------------------------------------------------------
    |
    | Sent only on HTTPS requests. Browsers remember it for this many seconds and then refuse plain HTTP for the site,
    | so only turn it on for a site that will stay on HTTPS. 0 sends nothing.
    |
    */

    'hsts_max_age' => (int) env('HSTS_MAX_AGE', 15552000),

    /*
    |--------------------------------------------------------------------------
    | Platform second factor
    |--------------------------------------------------------------------------
    |
    | With PLATFORM_2FA=on the platform team enters an authenticator code before its pages under /admin. It is off
    | unless set. Turn it on for a live site: without it the password alone opens shop approval, payments and plans.
    |
    */

    'platform_two_factor' => strtolower((string) env('PLATFORM_2FA', 'off')) === 'on',

];
