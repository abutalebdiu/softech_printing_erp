import { router, usePage } from '@inertiajs/react';
import { useEffect } from 'react';
import type { MenuUrls } from '../shop/menu';

/** What the server sends for the shop menu: both names of the selected shop and branch, and a URL for each page the person may open. */
export type ShopMenuProps = { heading: { bn: string; en: string } | null; urls: MenuUrls };

export type SharedProps = {
    locale: 'bn' | 'en';
    status: string | null;
    canReviewShops: boolean;
    canManagePlans: boolean;
    canReviewBilling: boolean;
    shopMenu: ShopMenuProps | null;
    links: Record<'home' | 'login' | 'register' | 'forgot' | 'reset' | 'language' | 'logout' | 'resend' | 'workspace' | 'dashboard' | 'shopRegistration' | 'platformHome' | 'platformShops' | 'platformChallenge' | 'platformPlans' | 'platformBilling' | 'platformSupport' | 'platformPages' | 'platformCoupons' | 'subscription', string>;
};

export const primaryButton = 'min-h-11 rounded-lg bg-blue-700 px-4 py-2.5 font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60';
export const textLink = 'inline-flex min-h-11 min-w-11 items-center font-semibold text-blue-800 hover:underline';

let confirmedAt = 0;

/** Asks once. A second ask within a moment (a link's own check and the page-wide check) reuses the answer. */
function askToLeave(message: string): boolean {
    if (Date.now() - confirmedAt < 1500) return true;
    if (!window.confirm(message)) return false;
    confirmedAt = Date.now();

    return true;
}

/**
 * Warns before unsaved work is lost: when the tab closes, when any menu or page link is followed, and for a link that
 * calls the returned check itself. Language changes and saves keep the page, so they are not asked about.
 */
export function useDraftConfirmation(dirty: boolean, message: string) {
    useEffect(() => {
        if (!dirty) return;

        function warn(event: BeforeUnloadEvent) {
            event.preventDefault();
        }
        window.addEventListener('beforeunload', warn);
        const stop = router.on('before', (event) => {
            const visit = event.detail.visit;
            if (visit.method === 'get' && visit.preserveState !== true && !askToLeave(message)) event.preventDefault();
        });

        return () => {
            window.removeEventListener('beforeunload', warn);
            stop();
        };
    }, [dirty, message]);

    return () => !dirty || askToLeave(message);
}

export function LanguageSwitch({ action }: { action?: string } = {}) {
    const { props: { locale, links }, url } = usePage<SharedProps>();

    useEffect(() => {
        document.documentElement.lang = locale;
    }, [locale]);

    function changeLanguage() {
        const preferred = locale === 'bn' ? 'en' : 'bn';
        router.put(action ?? links.language, action ? { locale: preferred } : { locale: preferred, return_to: url }, {
            preserveState: true,
            preserveScroll: true,
        });
    }

    return (
        <button type="button" onClick={changeLanguage} lang={locale === 'bn' ? 'en' : 'bn'} className="min-h-11 rounded-lg border border-slate-300 px-4 font-medium hover:bg-slate-50">
            {locale === 'bn' ? 'English' : 'বাংলা'}
        </button>
    );
}
