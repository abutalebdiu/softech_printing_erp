import { Head, Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import Icon, { type IconName } from '../shop/Icon';
import { pathOf } from '../shop/menu';
import { LanguageSwitch, type SharedProps } from './AccountLayout';
import PageTitle from './PageTitle';
import { BrandMark } from './PublicHeader';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

const platformCopy = {
    bn: {
        brand: 'প্ল্যাটফর্ম পরিচালনা', nav: 'প্ল্যাটফর্ম পরিচালনা', menu: 'মেনু', closeMenu: 'মেনু বন্ধ করুন', skip: 'মূল অংশে যান', help: 'সাহায্য', newTab: '(নতুন ট্যাবে খুলবে)', signOut: 'লগআউট',
        dashboard: 'ড্যাশবোর্ড', plans: 'প্ল্যান', coupons: 'কুপন', pages: 'পাতা', customers: 'গ্রাহক', shops: 'দোকান', voterSlips: 'ভোটার স্লিপ', support: 'সহায়তা', billing: 'পেমেন্ট যাচাই', workspace: 'কাজের পাতা',
    },
    en: {
        brand: 'Platform administration', nav: 'Platform administration', menu: 'Menu', closeMenu: 'Close menu', skip: 'Skip to main content', help: 'Help', newTab: '(opens in a new tab)', signOut: 'Sign out',
        dashboard: 'Dashboard', plans: 'Plans', coupons: 'Coupons', pages: 'Pages', customers: 'Customers', shops: 'Shops', voterSlips: 'Voter slips', support: 'Support', billing: 'Payment review', workspace: 'Workspace',
    },
} as const;

type Entry = { id: keyof typeof platformCopy.bn; icon: IconName; href: string; exact?: boolean; leavesPlatform?: boolean };

/** The current entry: the longest address that the page is at or under (the dashboard only matches itself). */
function currentEntry(entries: Entry[], url: string): Entry | null {
    const current = pathOf(url);
    // One shop's voter slip page sits under that shop's address but belongs to the voter slip entry.
    if (/\/shops\/[^/]+\/voter-slips$/.test(current)) return entries.find((entry) => entry.id === 'voterSlips') ?? null;
    let best: Entry | null = null;
    for (const entry of entries) {
        const path = pathOf(entry.href);
        const matches = current === path || (!entry.exact && current.startsWith(path + '/'));
        if (matches && (best === null || path.length > pathOf(best.href).length)) best = entry;
    }

    return best;
}

/**
 * The frame of every platform screen: a navy side menu, so it is never taken for a shop's panel, under a header with
 * help, language and sign out (a menu button below 1024 px). Only the places this person may open are listed.
 */
export default function PlatformLayout({ title, children }: { title: string; children: ReactNode }) {
    const { props: { locale, links, canReviewShops, canManagePlans, canReviewBilling }, url } = usePage<SharedProps>();
    const copy = platformCopy[locale];
    const [menuOpen, setMenuOpen] = useState(false);
    const entries: Entry[] = [
        { id: 'dashboard', icon: 'chart', href: links.platformHome, exact: true },
        ...(canManagePlans ? [
            { id: 'plans', icon: 'sliders', href: links.platformPlans } as Entry,
            { id: 'coupons', icon: 'receipt', href: links.platformCoupons } as Entry,
            { id: 'pages', icon: 'file', href: links.platformPages } as Entry,
        ] : []),
        ...(canReviewShops ? [
            { id: 'customers', icon: 'users', href: links.platformCustomers } as Entry,
            { id: 'shops', icon: 'home', href: links.platformShops } as Entry,
            { id: 'voterSlips', icon: 'printer', href: links.platformVoterSlips } as Entry,
            { id: 'support', icon: 'help', href: links.platformSupport } as Entry,
        ] : []),
        ...(canReviewBilling ? [{ id: 'billing', icon: 'wallet', href: links.platformBilling } as Entry] : []),
        { id: 'workspace', icon: 'home', href: links.dashboard, leavesPlatform: true },
    ];
    const current = currentEntry(entries, url);
    const headerButton = 'inline-flex min-h-11 items-center gap-2 rounded-control border border-line bg-white px-3 font-semibold text-ink hover:border-blue-700 ' + focus;

    return (
        <>
            <Head title={title} />
            <a href="#main" className="sr-only rounded-lg bg-white px-4 py-3 font-semibold text-blue-800 focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50">{copy.skip}</a>
            <div className="min-h-screen bg-carbon text-ink lg:pl-60">
                {/* Below 1024 px the menu is folded away, so a navy edge and (where there is room) the name say this is the admin side. */}
                <header className="sticky top-0 z-30 border-b border-line bg-white max-lg:border-t-4 max-lg:border-t-ink">
                    <div className="flex min-h-16 items-center gap-2 px-3 py-2 sm:px-6">
                        <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen} aria-controls="platform-menu"
                            className={headerButton + ' lg:hidden'}>
                            <Icon name={menuOpen ? 'close' : 'menu'} />
                            <span>{menuOpen ? copy.closeMenu : copy.menu}</span>
                        </button>
                        <span className="min-w-0 flex-1 truncate font-bold max-sm:invisible lg:invisible">{copy.brand}</span>
                        <a href={links.help} target="_blank" rel="noopener" className={headerButton}>
                            <Icon name="help" />
                            <span className="hidden sm:inline">{copy.help}</span>
                            <span className="sr-only sm:hidden">{copy.help}</span>
                            <span className="sr-only">{copy.newTab}</span>
                        </a>
                        <LanguageSwitch />
                        <Link href={links.logout} method="post" as="button" onBefore={() => router.clearHistory()} className={headerButton}>
                            <Icon name="logout" />
                            <span className="hidden sm:inline">{copy.signOut}</span>
                            <span className="sr-only sm:hidden">{copy.signOut}</span>
                        </Link>
                    </div>
                </header>
                <aside id="platform-menu" className={(menuOpen ? 'block' : 'hidden') + ' bg-ink text-white lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:block lg:w-60 lg:overflow-y-auto'}>
                    <Link href={links.platformHome} className="flex min-h-16 items-center gap-2 border-b border-white/15 px-4 py-2 font-heading text-lg font-bold leading-tight focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
                        <BrandMark className="shrink-0 rounded-lg bg-white" />
                        <span className="min-w-0">{copy.brand}</span>
                    </Link>
                    <nav aria-label={copy.nav} className="p-3">
                        <ul className="space-y-1">
                            {entries.map((entry) => (
                                <li key={entry.id}>
                                    <Link href={entry.href} onBefore={entry.leavesPlatform ? () => router.clearHistory() : undefined} aria-current={entry === current ? 'page' : undefined}
                                        className={'flex min-h-11 items-center gap-3 rounded-control px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent '
                                            + (entry === current ? 'bg-white font-bold text-ink' : 'text-white hover:bg-white/10') + (entry.leavesPlatform ? ' mt-3' : '')}>
                                        <Icon name={entry.icon} className={'size-5 shrink-0 ' + (entry === current ? 'text-blue-700' : 'text-blue-200')} />
                                        <span>{copy[entry.id]}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </nav>
                </aside>
                <main id="main" className="mx-auto w-full max-w-[90rem] min-w-0 px-3 py-6 sm:px-6 sm:py-8">
                    <PageTitle icon={current?.icon} className="mb-5">{title}</PageTitle>
                    {children}
                </main>
            </div>
        </>
    );
}
