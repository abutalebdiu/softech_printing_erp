import { Head, Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import Icon, { type IconName } from '../shop/Icon';
import { pathOf } from '../shop/menu';
import { LanguageSwitch, type SharedProps } from './AccountLayout';
import PageTitle from './PageTitle';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

const platformCopy = {
    bn: {
        brand: 'প্ল্যাটফর্ম পরিচালনা', nav: 'প্ল্যাটফর্ম পরিচালনা', menu: 'মেনু', closeMenu: 'মেনু বন্ধ করুন', skip: 'মূল অংশে যান', help: 'সাহায্য', newTab: '(নতুন ট্যাবে খুলবে)', signOut: 'লগআউট',
        dashboard: 'ড্যাশবোর্ড', plans: 'প্ল্যান', coupons: 'কুপন', pages: 'পাতা', shops: 'দোকান', support: 'সহায়তা', billing: 'পেমেন্ট যাচাই', workspace: 'কাজের পাতা',
    },
    en: {
        brand: 'Platform administration', nav: 'Platform administration', menu: 'Menu', closeMenu: 'Close menu', skip: 'Skip to main content', help: 'Help', newTab: '(opens in a new tab)', signOut: 'Sign out',
        dashboard: 'Dashboard', plans: 'Plans', coupons: 'Coupons', pages: 'Pages', shops: 'Shops', support: 'Support', billing: 'Payment review', workspace: 'Workspace',
    },
} as const;

type Entry = { id: keyof typeof platformCopy.bn; icon: IconName; href: string; exact?: boolean; leavesPlatform?: boolean };

/** The current entry: the longest address that the page is at or under (the dashboard only matches itself). */
function currentEntry(entries: Entry[], url: string): Entry | null {
    const current = pathOf(url);
    let best: Entry | null = null;
    for (const entry of entries) {
        const path = pathOf(entry.href);
        const matches = current === path || (!entry.exact && current.startsWith(path + '/'));
        if (matches && (best === null || path.length > pathOf(best.href).length)) best = entry;
    }

    return best;
}

/**
 * The frame of every platform screen: the same header and side menu as the shop frame (a menu button below 1024 px),
 * with an icon and a word for each place. Only the places this person may open are listed.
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
            { id: 'shops', icon: 'users', href: links.platformShops } as Entry,
            { id: 'support', icon: 'help', href: links.platformSupport } as Entry,
        ] : []),
        ...(canReviewBilling ? [{ id: 'billing', icon: 'wallet', href: links.platformBilling } as Entry] : []),
        { id: 'workspace', icon: 'home', href: links.dashboard, leavesPlatform: true },
    ];
    const current = currentEntry(entries, url);

    return (
        <>
            <Head title={title} />
            <a href="#main" className="sr-only rounded-lg bg-white px-4 py-3 font-semibold text-blue-800 focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50">{copy.skip}</a>
            <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
                <div className="mx-auto flex min-h-16 max-w-[96rem] items-center gap-2 px-3 sm:gap-3 sm:px-5">
                    <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen} aria-controls="platform-menu"
                        className={'inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 font-semibold hover:bg-slate-50 lg:hidden ' + focus}>
                        <Icon name={menuOpen ? 'close' : 'menu'} />
                        <span>{menuOpen ? copy.closeMenu : copy.menu}</span>
                    </button>
                    <Link href={links.platformHome} className={'hidden min-h-11 min-w-0 flex-1 items-center rounded-lg px-1 text-lg font-bold text-blue-950 sm:inline-flex ' + focus}>{copy.brand}</Link>
                    <span className="flex-1 sm:hidden" />
                    <a href={links.help} target="_blank" rel="noopener" className={'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-semibold text-blue-800 hover:bg-slate-50 ' + focus}>
                        <Icon name="help" />
                        <span className="hidden sm:inline">{copy.help}</span>
                        <span className="sr-only sm:hidden">{copy.help}</span>
                        <span className="sr-only">{copy.newTab}</span>
                    </a>
                    <LanguageSwitch />
                    <Link href={links.logout} method="post" as="button" onBefore={() => router.clearHistory()}
                        className={'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-semibold text-blue-800 hover:bg-slate-50 ' + focus}>
                        <Icon name="logout" />
                        <span className="hidden sm:inline">{copy.signOut}</span>
                        <span className="sr-only sm:hidden">{copy.signOut}</span>
                    </Link>
                </div>
            </header>
            <div className="mx-auto flex w-full max-w-[96rem] flex-col lg:flex-row">
                <aside id="platform-menu" className={(menuOpen ? 'block' : 'hidden') + ' border-b border-slate-200 bg-white lg:block lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r'}>
                    <nav aria-label={copy.nav} className="p-3 lg:sticky lg:top-16 lg:max-h-[calc(100vh-4rem)] lg:overflow-y-auto">
                        <ul className="space-y-1">
                            {entries.map((entry) => (
                                <li key={entry.id}>
                                    <Link href={entry.href} onBefore={entry.leavesPlatform ? () => router.clearHistory() : undefined} aria-current={entry === current ? 'page' : undefined}
                                        className={'flex min-h-11 items-center gap-3 rounded-lg px-3 hover:bg-slate-100 ' + focus + (entry === current ? ' bg-blue-50 font-semibold text-blue-900' : ' text-slate-800')}>
                                        <Icon name={entry.icon} className="size-5 shrink-0 text-blue-800" />
                                        <span>{copy[entry.id]}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </nav>
                </aside>
                <main id="main" className="min-w-0 flex-1 px-3 py-6 sm:px-6 sm:py-8">
                    <PageTitle icon={current?.icon} className="mb-6">{title}</PageTitle>
                    {children}
                </main>
            </div>
        </>
    );
}
