import { Head, Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { shopCopy } from '../shop/copy';
import Icon from '../shop/Icon';
import { activeItem, resolveMenu, searchMenu } from '../shop/menu';
import { LanguageSwitch, type SharedProps } from './chrome';
import PageTitle from './PageTitle';

type Props = {
    title: string;
    /** False when the page draws its own heading (a card with a heading inside it, or a tool page). */
    showTitle?: boolean;
    children: ReactNode;
};

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

/**
 * Signed-in shop layout: a header, a menu of at most two levels and the page content. Every shop page uses it, so
 * the menu, the language button and sign out are always in the same place. The menu comes from the server (only the
 * pages this person may open). At widths below 1024 px the menu opens from a button. From 1024 px it stays beside the
 * content. Only one section is open at a time. Nothing but the page content is printed.
 */
export default function ShopLayout({ title, showTitle = true, children }: Props) {
    const { props: { locale, links, shopMenu }, url } = usePage<SharedProps>();
    const copy = shopCopy[locale];
    const menu = resolveMenu(shopMenu?.urls ?? {});
    const heading = shopMenu?.heading?.[locale] ?? null;
    const current = activeItem(menu, url);
    const [menuOpen, setMenuOpen] = useState(false);
    const [openSection, setOpenSection] = useState<string>(() => menu.find((section) => section.items.some((item) => item.id === current))?.id ?? menu[0]?.id ?? '');
    const [find, setFind] = useState('');
    const finding = find.trim() !== '';
    const found = searchMenu(menu, find, [shopCopy.bn, shopCopy.en]);
    const itemClass = (id: string) => 'flex min-h-11 rounded-lg px-3 hover:bg-slate-100 ' + focus + (id === current ? ' bg-blue-50 font-semibold text-blue-900' : ' text-slate-800');

    return (
        <>
            <Head title={title} />
            <a href="#main" className="sr-only print:hidden rounded-lg bg-white px-4 py-3 font-semibold text-blue-800 focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50">{copy.skip}</a>
            <header className="sticky top-0 z-30 border-b border-slate-200 bg-white print:hidden">
                <div className="mx-auto flex min-h-16 max-w-[96rem] flex-wrap items-center gap-x-2 px-3 pt-2 sm:flex-nowrap sm:gap-3 sm:px-5 sm:pt-0">
                    <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen} aria-controls="shop-menu"
                        className={'inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 font-semibold hover:bg-slate-50 lg:hidden ' + focus}>
                        <Icon name={menuOpen ? 'close' : 'menu'} />
                        <span>{menuOpen ? copy.closeMenu : copy.menu}</span>
                    </button>
                    <a href={links.dashboard} className={'hidden shrink-0 rounded-lg px-1 py-2 text-lg font-bold text-blue-900 sm:block ' + focus}>{copy.brand}</a>
                    {/* On a phone the shop and branch get a line of their own; between the buttons there is no room for them. */}
                    {heading && <p className="order-last w-full pb-2 text-sm font-medium wrap-anywhere text-slate-700 sm:order-none sm:w-auto sm:min-w-0 sm:flex-1 sm:truncate sm:pb-0 sm:text-base">{heading}</p>}
                    <a href={links.help} target="_blank" rel="noopener"
                        className={'ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-semibold text-blue-800 hover:bg-slate-50 ' + focus}>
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
                <aside id="shop-menu" className={(menuOpen ? 'block' : 'hidden') + ' border-b border-slate-200 bg-white print:hidden lg:block lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r'}>
                    <nav aria-label={copy.nav} className="space-y-1 p-3 lg:sticky lg:top-16 lg:max-h-[calc(100vh-4rem)] lg:overflow-y-auto">
                        <div className="pb-1">
                            <label htmlFor="menu-search" className="sr-only">{copy.findInMenu}</label>
                            <input id="menu-search" type="search" value={find} placeholder={copy.findInMenu} autoComplete="off" enterKeyHint="go" maxLength={60}
                                className="min-h-11 w-full rounded-control border border-field bg-white px-3 focus:border-blue-700 focus:outline-2 focus:outline-blue-700"
                                onChange={(event) => setFind(event.currentTarget.value)}
                                onKeyDown={(event) => {
                                    // Enter while a Bangla keyboard is still composing a letter must not leave the page.
                                    if (event.key === 'Enter' && !event.nativeEvent.isComposing && found[0]) router.visit(found[0].href);
                                    if (event.key === 'Escape') setFind('');
                                }} />
                        </div>
                        {/* Always in the page, so that a screen reader hears the count change. */}
                        <p role="status" className={finding ? 'px-3 text-sm text-slate-700' : 'sr-only'}>
                            {!finding ? '' : found.length === 0 ? copy.menuNothing : copy.menuFound.replace(':count', new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(found.length))}
                        </p>
                        {finding && <ul>
                            {found.map((item) => (
                                <li key={item.id}>
                                    <Link href={item.href} aria-current={item.id === current ? 'page' : undefined} className={itemClass(item.id) + ' flex-col justify-center py-1'}>
                                        {copy.items[item.id]}
                                        <span className="text-sm font-normal text-slate-600">{copy.sections[item.section]}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>}
                        {!finding && menu.map((section) => {
                            const open = openSection === section.id;
                            const panel = 'shop-menu-' + section.id;

                            return (
                                <div key={section.id}>
                                    <button type="button" onClick={() => setOpenSection(open ? '' : section.id)} aria-expanded={open} aria-controls={panel}
                                        className={'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left font-semibold text-slate-900 hover:bg-slate-100 ' + focus}>
                                        <Icon name={section.icon} className="size-5 shrink-0 text-blue-800" />
                                        <span className="flex-1">{copy.sections[section.id]}</span>
                                        <Icon name="chevron" className={'size-4 shrink-0 text-slate-500 transition-transform ' + (open ? 'rotate-180' : '')} />
                                    </button>
                                    <ul id={panel} hidden={!open} className="mb-1 ml-5 border-l border-slate-200 pl-2">
                                        {section.items.map((item) => (
                                            <li key={item.id}>
                                                <Link href={item.href} aria-current={item.id === current ? 'page' : undefined} className={itemClass(item.id) + ' items-center'}>
                                                    {copy.items[item.id]}
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            );
                        })}
                    </nav>
                </aside>
                <main id="main" className="min-w-0 flex-1 px-3 py-6 sm:px-6 sm:py-8 print:p-0">
                    {showTitle && <PageTitle className="mb-5">{title}</PageTitle>}
                    {children}
                </main>
            </div>
        </>
    );
}
