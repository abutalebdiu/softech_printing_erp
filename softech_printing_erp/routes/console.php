<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('transfers:prune')->everyFiveMinutes()->withoutOverlapping(10);
Schedule::command('voter-slips:prune')->hourly()->withoutOverlapping(10);
// In the day only, so that no SMS arrives at night. Each plan is reminded of once, so running often is harmless.
Schedule::command('plans:remind')->hourly()->timezone('Asia/Dhaka')->between('9:00', '20:00')->withoutOverlapping(30);
// At closing time. A shop gets one for a day, so the later runs only reach those that had no sale or expense before.
Schedule::command('summary:send')->everyThirtyMinutes()->timezone('Asia/Dhaka')->between('22:00', '23:59')->withoutOverlapping(30);
