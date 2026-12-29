<?php

namespace App;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Lang;

/**
 * The words and buttons of an error page, for both ways an error can reach a person: a plain page (Blade, no scripts
 * needed) and an Inertia visit (the React page). One place builds them so the two never say different things.
 */
class ErrorPage
{
    /** The statuses that get their own words; every other error status gets the general words. */
    public const STATUSES = [403, 404, 419, 429, 500, 503];

    /** The statuses where going back to the previous page is the natural next step. */
    private const RETRYABLE = [419, 429, 500, 503];

    /**
     * What to show, one block per language. When the request never reached the web middleware (an unknown address, a
     * site in maintenance) nobody has chosen a language yet, so both are shown, Bangla first.
     *
     * @return list<array{locale: string, code: string, title: string, text: string, actions: list<array{label: string, href: string, icon: string, primary: bool}>}>
     */
    public static function blocks(int $status, Request $request): array
    {
        $locales = $request->route() === null ? ['bn', 'en'] : [app()->getLocale()];

        return array_map(fn (string $locale): array => self::block($status, $locale, $request), $locales);
    }

    /**
     * @return array{locale: string, code: string, title: string, text: string, actions: list<array{label: string, href: string, icon: string, primary: bool}>}
     */
    public static function block(int $status, string $locale, Request $request): array
    {
        $key = Lang::has('errors.codes.'.$status, $locale, false) ? (string) $status : 'generic';
        $signedIn = rescue(fn (): bool => $request->user() !== null, false, false);
        // A shop page refused because the plan has run out says so, and gives the owner the way to renew.
        $expired = $status === 403 && $signedIn ? self::expiredShop($request) : null;
        if ($expired !== null) {
            $key = $expired['owner'] ? 'expired_owner' : 'expired_staff';
        }

        $actions = $signedIn
            ? [['label' => trans('errors.dashboard', [], $locale), 'href' => route('dashboard'), 'icon' => 'grid', 'primary' => true]]
            : [
                ['label' => trans('errors.home', [], $locale), 'href' => route('home'), 'icon' => 'home', 'primary' => true],
                ['label' => trans('errors.login', [], $locale), 'href' => route('login'), 'icon' => 'login', 'primary' => false],
            ];

        if ($expired !== null && $expired['owner']) {
            $actions[0]['primary'] = false;
            array_unshift($actions, ['label' => trans('errors.renew', [], $locale), 'href' => route('subscription.billing.show', $expired['slug']), 'icon' => 'wallet', 'primary' => true]);
        }

        $back = in_array($status, self::RETRYABLE, true) ? self::previousPage($request) : null;

        if ($back !== null) {
            array_unshift($actions, ['label' => trans('errors.back', [], $locale), 'href' => $back, 'icon' => 'back', 'primary' => false]);
        }

        return [
            'locale' => $locale,
            'code' => trans('errors.code', ['code' => $status], $locale),
            'title' => trans('errors.codes.'.$key.'.title', [], $locale),
            'text' => trans('errors.codes.'.$key.'.text', [], $locale),
            'actions' => $actions,
        ];
    }

    /** @return array{slug: string, owner: bool}|null the selected shop, when its plan has run out */
    private static function expiredShop(Request $request): ?array
    {
        return rescue(function () use ($request): ?array {
            $workspace = $request->routeIs('admin.*') ? null : WorkspaceAccess::selected($request);
            if ($workspace === null || SubscriptionAccess::lapsed($workspace->tenant_id) === null) {
                return null;
            }

            return ['slug' => $workspace->slug, 'owner' => WorkspaceAccess::ownedShops($request->user())->where('tenants.id', $workspace->tenant_id)->exists()];
        }, null, false);
    }

    /** The page the person came from, only when it is on this same site (a link to a foreign page is never offered). */
    private static function previousPage(Request $request): ?string
    {
        $previous = $request->headers->get('referer');

        if (! is_string($previous) || parse_url($previous, PHP_URL_HOST) !== $request->getHost()) {
            return null;
        }

        return $previous;
    }
}
