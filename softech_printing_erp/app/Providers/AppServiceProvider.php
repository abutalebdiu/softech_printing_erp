<?php

namespace App\Providers;

use App\Messaging;
use App\TransferCounter;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // The mail server saved on screen is read only when something is about to be sent.
        $this->app->resolving('mail.manager', fn () => Messaging::applyMail());
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Model::preventLazyLoading(! $this->app->environment('production'));

        RateLimiter::for('login', function (Request $request): array {
            $input = $request->input('email');
            $email = is_string($input) ? Str::lower(trim($input)) : '';

            return [
                Limit::perMinute(30)->by('ip:'.$request->ip()),
                Limit::perMinute(5)->by('email:'.hash('sha256', $email.'|'.$request->ip())),
            ];
        });

        RateLimiter::for('transfer-upload', function (Request $request): array {
            return [
                Limit::perMinute(12)->by('ip:'.$request->ip()),
                Limit::perMinutes(30, 18)->by('link:'.hash('sha256', (string) $request->route('token'))),
            ];
        });

        // Each connected PC on its own: it asks every few seconds and reports each file.
        RateLimiter::for('print-agent', function (Request $request): Limit {
            return Limit::perMinute(120)->by(hash('sha256', (string) $request->bearerToken()));
        });

        // The counter QR is printed for anyone to scan, so these count by sender only: a limit on the address itself
        // would let one stranger shut the shop's counter. Wrong codes have their own limits (TransferCounter).
        RateLimiter::for('transfer-counter', function (Request $request): array {
            $sender = TransferCounter::address($request);

            return [
                Limit::perMinute(12)->by('minute:'.$sender),
                Limit::perHour(60)->by('hour:'.$sender),
            ];
        });
    }
}
