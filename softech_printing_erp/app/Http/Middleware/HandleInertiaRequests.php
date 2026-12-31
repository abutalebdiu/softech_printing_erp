<?php

namespace App\Http\Middleware;

use App\PlatformOptions;
use App\PublicSite;
use App\ShopMenu;
use Closure;
use Illuminate\Http\Request;
use Inertia\Middleware;
use Symfony\Component\HttpFoundation\Response;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    public function handle(Request $request, Closure $next): Response
    {
        $locale = $request->user()?->locale ?? $request->cookie('app_locale');
        app()->setLocale($locale === 'en' ? 'en' : 'bn');

        return parent::handle($request, $next);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        return [
            ...parent::share($request),
            'locale' => app()->getLocale(),
            'canReviewShops' => fn () => $request->user()?->canReviewShops() ?? false,
            'canManagePlans' => fn () => $request->user()?->canManagePlans() ?? false,
            'canReviewBilling' => fn () => $request->user()?->canReviewBilling() ?? false,
            'status' => fn () => $request->session()->get('status'),
            'shopMenu' => fn () => ShopMenu::shared($request),
            'supportWhatsApp' => fn () => PlatformOptions::whatsAppUrl(),
            // The free tools and the account pages wear the public site's header and footer.
            'site' => fn () => PublicSite::wearsChrome($request->route()?->getName()) ? PublicSite::chrome(app()->getLocale(), $request->user() !== null) : null,
            'links' => fn () => [
                'home' => route('home'),
                'help' => route('site.help', app()->getLocale()),
                'login' => route('login'),
                'register' => route('register'),
                'forgot' => route('password.request'),
                'reset' => route('password.update'),
                'language' => route('language'),
                'logout' => route('logout'),
                'password' => route('account.password.edit'),
                'resend' => route('verification.send'),
                'workspace' => route('workspace.select'),
                'dashboard' => route('dashboard'),
                'shopRegistration' => route('shops.register'),
                'platformHome' => route('admin.home'),
                'platformShops' => route('admin.shops.index'),
                'platformCustomers' => route('admin.customers.index'),
                'platformChallenge' => route('admin.two-factor.show'),
                'platformPlans' => route('admin.plans.index'),
                'platformBilling' => route('admin.billing.index'),
                'platformSupport' => route('admin.support.index'),
                'platformVoterSlips' => route('admin.voter-slips.index'),
                'platformPages' => route('admin.pages.index'),
                'platformCoupons' => route('admin.coupons.index'),
                'platformRequests' => route('admin.requests.index'),
                'platformMessaging' => route('admin.messaging.index'),
                'platformMessages' => route('admin.messaging.history'),
                'platformSettings' => route('admin.settings.index'),
                'subscription' => route('subscription.show'),
            ],
        ];
    }
}
