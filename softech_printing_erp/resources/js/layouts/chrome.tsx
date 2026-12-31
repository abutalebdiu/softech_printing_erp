import { router, usePage } from '@inertiajs/react';
import { useEffect } from 'react';
import type { IconName } from '../shop/Icon';
import type { MenuUrls } from '../shop/menu';
import { askConfirm } from './confirm';
import { buttonClass, IconLabel } from './ui';

export type SiteLink = { label: string; href: string; icon: IconName };

/** The header and footer links of the public site, sent already translated for the free tool pages only. */
export type SiteChrome = {
    brand: string; home: string; navLabel: string; skip: string; menu: string; nav: SiteLink[]; account: SiteLink[];
    toolsLabel: string; tools: SiteLink[]; linksLabel: string; links: SiteLink[]; tagline: string; copyright: string;
    address: string; contacts: SiteLink[]; hours: string[];
    /** The corner button to chat with support. */
    whatsApp: { href: string; label: string } | null;
};

/** What the server sends for the shop menu: both names of the selected shop and branch, and a URL for each page the person may open. */
export type ShopMenuProps = {
    heading: { bn: string; en: string } | null;
    /** For the shop's owner: how the package stands, with the way to buy more. */
    plan: { state: 'trial' | 'active' | 'grace' | 'none'; daysLeft: number; url: string } | null;
    urls: MenuUrls;
};

export type SharedProps = {
    locale: 'bn' | 'en';
    status: string | null;
    canReviewShops: boolean;
    canManagePlans: boolean;
    canReviewBilling: boolean;
    shopMenu: ShopMenuProps | null;
    site: SiteChrome | null;
    links: Record<'home' | 'help' | 'login' | 'register' | 'forgot' | 'reset' | 'language' | 'logout' | 'password' | 'resend' | 'workspace' | 'dashboard' | 'shopRegistration' | 'platformHome' | 'platformShops' | 'platformCustomers' | 'platformChallenge' | 'platformPlans' | 'platformBilling' | 'platformSupport' | 'platformVoterSlips' | 'platformPages' | 'platformCoupons' | 'platformRequests' | 'platformMessaging' | 'platformMessages' | 'platformSettings' | 'subscription', string>;
    /** A chat with the platform's support; null when the platform owner offers none. */
    supportWhatsApp: string | null;
};

export const primaryButton = buttonClass('primary');
export const textLink = 'inline-flex min-h-11 min-w-11 items-center font-semibold text-blue-800 hover:underline';

let allowedUntil = 0;

/**
 * Warns before unsaved work is lost: when the tab closes (the browser's own warning) and when any menu or page link
 * is followed (our dialog; the visit is held back, and sent again if the person agrees). Language changes and saves
 * keep the page, so they are not asked about. The returned check is for code that has to decide for itself, and
 * resolves to true when nothing is unsaved or the person agrees to lose it.
 */
export function useDraftConfirmation(dirty: boolean, message: string): () => Promise<boolean> {
    useEffect(() => {
        if (!dirty) return;

        function warn(event: BeforeUnloadEvent) {
            event.preventDefault();
        }
        window.addEventListener('beforeunload', warn);
        const stop = router.on('before', (event) => {
            const visit = event.detail.visit;
            if (visit.method !== 'get' || visit.preserveState === true || Date.now() < allowedUntil) return;
            event.preventDefault();
            void askConfirm(message, { danger: true }).then((agreed) => {
                if (!agreed) return;
                allowedUntil = Date.now() + 1500;
                router.visit(visit.url, {
                    method: visit.method, data: visit.data, replace: visit.replace, preserveScroll: visit.preserveScroll,
                    preserveState: visit.preserveState, only: visit.only, except: visit.except, headers: visit.headers,
                });
            });
        });

        return () => {
            window.removeEventListener('beforeunload', warn);
            stop();
        };
    }, [dirty, message]);

    return () => dirty ? askConfirm(message, { danger: true }) : Promise.resolve(true);
}

export function LanguageSwitch({ action, onDark = false }: { action?: string; /** For the navy header of the public pages. */ onDark?: boolean } = {}) {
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
        <button type="button" onClick={changeLanguage} lang={locale === 'bn' ? 'en' : 'bn'}
            className={'min-h-11 border font-medium ' + (onDark ? 'min-w-11 cursor-pointer rounded-control border-white/50 px-3 hover:bg-white/10' : 'rounded-lg border-slate-300 px-4 hover:bg-slate-50')}><IconLabel icon="globe">
            {locale === 'bn' ? 'English' : 'বাংলা'}
        </IconLabel></button>
    );
}
